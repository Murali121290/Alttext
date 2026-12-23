import json
import os
import re
import threading
import logging
import psycopg2
import psycopg2.errors
from psycopg2.extras import RealDictCursor
from flask import Blueprint, jsonify, request
from flask_login import current_user

# Billing & Planning API, mounted by AltText.py at /billing/api.
# Uses the same PostgreSQL database as AltText (table public.alt_text_billing).
logger = logging.getLogger(__name__)

bp = Blueprint("billing_api", __name__, url_prefix="/billing/api")

DATABASE_URL = os.environ.get(
    "BILLING_DATABASE_URL",
    os.environ.get("DATABASE_URL", "postgresql://postgres:postgres@localhost:5432/alttext"),
)


@bp.before_request
def _require_login():
    if not current_user.is_authenticated:
        return jsonify({"error": "Login required"}), 401


CLIENTS_FILE = os.environ.get(
    "CLIENTS_FILE",
    os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "clients.json"),
)
_clients_lock = threading.Lock()


def get_db():
    return psycopg2.connect(DATABASE_URL, cursor_factory=RealDictCursor)


def init_db():
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS public.alt_text_billing (
                    id TEXT PRIMARY KEY,
                    job_id TEXT NOT NULL,
                    client_id TEXT NOT NULL,
                    client_name TEXT NOT NULL,
                    received_date TEXT,
                    dispatch_date TEXT,
                    writing_nature TEXT,
                    writer TEXT,
                    qc_name TEXT,
                    simple_count INTEGER DEFAULT 0,
                    simple_price DOUBLE PRECISION DEFAULT 0,
                    medium_count INTEGER DEFAULT 0,
                    medium_price DOUBLE PRECISION DEFAULT 0,
                    complex_count INTEGER DEFAULT 0,
                    complex_price DOUBLE PRECISION DEFAULT 0,
                    extras_price DOUBLE PRECISION DEFAULT 0,
                    total_price DOUBLE PRECISION DEFAULT 0,
                    cost_spent DOUBLE PRECISION DEFAULT 0,
                    utilisation DOUBLE PRECISION DEFAULT 0,
                    symbol TEXT DEFAULT '$',
                    currency TEXT DEFAULT 'USD',
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
                """
            )
            cur.execute(
                """
                ALTER TABLE public.alt_text_billing
                    ADD COLUMN IF NOT EXISTS include_analysis BOOLEAN DEFAULT FALSE,
                    ADD COLUMN IF NOT EXISTS include_insertion BOOLEAN DEFAULT FALSE,
                    ADD COLUMN IF NOT EXISTS is_deleted BOOLEAN DEFAULT FALSE,
                    ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP,
                    ADD COLUMN IF NOT EXISTS selected_extras TEXT DEFAULT '[]',
                    ADD COLUMN IF NOT EXISTS fx_rate DOUBLE PRECISION DEFAULT 0,
                    ADD COLUMN IF NOT EXISTS fx_home TEXT DEFAULT '',
                    ADD COLUMN IF NOT EXISTS fx_date TEXT DEFAULT '',
                    ADD COLUMN IF NOT EXISTS fx_source TEXT DEFAULT '',
                    ADD COLUMN IF NOT EXISTS fx_live_rate DOUBLE PRECISION DEFAULT 0,
                    ADD COLUMN IF NOT EXISTS due_date TEXT DEFAULT '',
                    ADD COLUMN IF NOT EXISTS status TEXT,
                    ADD COLUMN IF NOT EXISTS home_total DOUBLE PRECISION DEFAULT 0,
                    ADD COLUMN IF NOT EXISTS created_by TEXT DEFAULT '',
                    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP,
                    ADD COLUMN IF NOT EXISTS updated_by TEXT DEFAULT '',
                    ADD COLUMN IF NOT EXISTS deleted_by TEXT DEFAULT '',
                    ADD COLUMN IF NOT EXISTS service TEXT DEFAULT 'alttext',
                    ADD COLUMN IF NOT EXISTS pages INTEGER DEFAULT 0,
                    ADD COLUMN IF NOT EXISTS stage TEXT DEFAULT '',
                    ADD COLUMN IF NOT EXISTS indexer TEXT DEFAULT '',
                    ADD COLUMN IF NOT EXISTS indexer_rate DOUBLE PRECISION DEFAULT 0,
                    ADD COLUMN IF NOT EXISTS work_status TEXT DEFAULT '',
                    ADD COLUMN IF NOT EXISTS pe TEXT DEFAULT ''
                """
            )
            init_index_clients(cur)
            init_alttext_clients(cur)
            init_index_jobs(cur)
        conn.commit()


FIELDS = [
    ("job_id", "jobId", None),
    ("client_id", "clientId", None),
    ("client_name", "clientName", None),
    ("received_date", "receivedDate", ""),
    ("dispatch_date", "dispatchDate", ""),
    ("writing_nature", "writingNature", "manual"),
    ("writer", "writer", ""),
    ("qc_name", "qcName", ""),
    ("simple_count", "simpleCount", 0),
    ("simple_price", "simplePrice", 0),
    ("medium_count", "mediumCount", 0),
    ("medium_price", "mediumPrice", 0),
    ("complex_count", "complexCount", 0),
    ("complex_price", "complexPrice", 0),
    ("extras_price", "extrasPrice", 0),
    ("total_price", "totalPrice", 0),
    ("cost_spent", "costSpent", 0),
    ("utilisation", "utilisation", 0),
    ("symbol", "symbol", "$"),
    ("currency", "currency", "USD"),
    ("selected_extras", "selectedExtras", []),
    # Exchange rate to the home currency at the time the job was saved
    ("fx_rate", "fxRate", 0),
    ("fx_home", "fxHome", ""),
    ("fx_date", "fxDate", ""),
    # Audit trail: 'live' or 'manual', and the live rate at that moment
    ("fx_source", "fxSource", ""),
    ("fx_live_rate", "fxLiveRate", 0),
    # Total converted to the home currency (INR) with fx_rate, stored for reports
    ("home_total", "homeTotal", 0),
    # Which billing tab the job belongs to: 'alttext' or 'index'
    ("service", "service", "alttext"),
    # Index jobs only (empty/0 for Alt Text jobs)
    ("pages", "pages", 0),
    ("stage", "stage", ""),
    ("indexer", "indexer", ""),
    ("indexer_rate", "indexerRate", 0),
    ("work_status", "workStatus", ""),
    ("pe", "pe", ""),
    ("due_date", "dueDate", ""),
    ("status", "status", ""),
]


def job_error(data):
    """Return an error message for an invalid job, or None."""
    if not str(data.get("dispatchDate") or "").strip():
        return "Dispatch Date is required"
    if data.get("receivedDate") and data["dispatchDate"] < data["receivedDate"]:
        return "Dispatch Date can't be before Received Date"
    return None


def values_from(data):
    values = []
    for _, key, default in FIELDS:
        v = data[key] if default is None else data.get(key, default)
        if key == "selectedExtras":
            v = json.dumps([str(x) for x in (v or [])])
        values.append(v)
    return values


def job_from_row(row):
    """Turn the stored JSON text into a list; map old checkbox columns too."""
    row = dict(row)
    try:
        selected = json.loads(row.pop("selectedExtras", None) or "[]")
    except ValueError:
        selected = []
    if row.pop("includeAnalysis", False) and "analysis" not in selected:
        selected.append("analysis")
    if row.pop("includeInsertion", False) and "insertion" not in selected:
        selected.append("insertion")
    row["selectedExtras"] = selected
    return row


# ---------- App settings for the browser (from .env) ----------

@bp.route("/config", methods=["GET"])
def get_config():
    key = os.environ.get("FX_API_KEY", "").strip()
    fx_url = os.environ.get("FX_API_URL", "")
    if "{key}" in fx_url:
        # Service needs a key: without one the browser shows no conversion.
        fx_url = fx_url.replace("{key}", key) if key else ""
    return jsonify(
        {
            "fxApiUrl": fx_url,
            "homeCurrency": os.environ.get("HOME_CURRENCY", "INR").upper(),
            "fxRefreshMinutes": int(os.environ.get("FX_REFRESH_MINUTES", "5")),
            "invoice": {
                "companyName": os.environ.get("INVOICE_COMPANY_NAME", ""),
                "companyAddress": os.environ.get("INVOICE_COMPANY_ADDRESS", "").replace("\\n", "\n"),
                "prefix": os.environ.get("INVOICE_PREFIX", "INV"),
                "logo": os.environ.get("INVOICE_LOGO", "/billing/app/images/s.png"),
                "paymentTerms": os.environ.get("INVOICE_PAYMENT_TERMS", ""),
                "gstEnabled": os.environ.get("GST_ENABLED", "false").strip().lower() in ("1", "true", "yes"),
                "gstin": os.environ.get("INVOICE_GSTIN", "").strip().upper(),
                "stateCode": os.environ.get("INVOICE_STATE_CODE", "").strip(),
                "gstRate": float(os.environ.get("GST_RATE", "18") or 0),
                "sac": os.environ.get("INVOICE_SAC", "").strip(),
                "lutNote": os.environ.get("INVOICE_LUT_NOTE", "").strip(),
            },
        }
    )


# ---------- Alt Text clients (stored in the database) ----------
# Table public.alttext_billing_clients. On first start, existing clients are
# copied in from billing/data/clients.json (the file is left as a backup).

CLIENT_COLS = [
    # (column, key in the client JSON, is_json)
    ("name", "name", False),
    ("currency", "currency", False),
    ("symbol", "symbol", False),
    ("model", "model", False),
    ("rates", "rates", True),
    ("extras", "extras", True),
    ("gst_type", "gstType", False),
    ("gstin", "gstin", False),
    ("state_code", "stateCode", False),
    ("address", "address", False),
    ("notes", "notes", False),
]


def init_alttext_clients(cur):
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS public.alttext_billing_clients (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            currency TEXT DEFAULT 'USD',
            symbol TEXT DEFAULT '$',
            model TEXT DEFAULT 'complexity',
            rates JSONB DEFAULT '{}'::jsonb,
            extras JSONB DEFAULT '[]'::jsonb,
            gst_type TEXT DEFAULT 'export',
            gstin TEXT DEFAULT '',
            state_code TEXT DEFAULT '',
            address TEXT DEFAULT '',
            notes TEXT DEFAULT '',
            sort_order SERIAL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            created_by TEXT DEFAULT '',
            updated_at TIMESTAMP,
            updated_by TEXT DEFAULT ''
        )
        """
    )
    cur.execute("SELECT COUNT(*) AS n FROM public.alttext_billing_clients")
    if cur.fetchone()["n"] == 0 and os.path.exists(CLIENTS_FILE):
        with open(CLIENTS_FILE, encoding="utf-8") as f:
            old = json.load(f)
        for c in old:
            _upsert_client(cur, clean_client(c, c["id"]), who="import")
        logger.info("Copied %d Alt Text clients from %s into the database", len(old), CLIENTS_FILE)


def _upsert_client(cur, client, who=""):
    cols = [c for c, _, _ in CLIENT_COLS]
    vals = [json.dumps(client.get(k)) if is_json else client.get(k, "") for _, k, is_json in CLIENT_COLS]
    sets = ", ".join(f"{c} = EXCLUDED.{c}" for c in cols)
    cur.execute(
        f"INSERT INTO public.alttext_billing_clients (id, {', '.join(cols)}, created_by) "
        f"VALUES (%s, {', '.join(['%s'] * len(cols))}, %s) "
        f"ON CONFLICT (id) DO UPDATE SET {sets}, updated_at = CURRENT_TIMESTAMP, updated_by = %s",
        [client["id"]] + vals + [who, who],
    )


def read_clients(_cur=None):
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                f"SELECT id, {', '.join(c for c, _, _ in CLIENT_COLS)} "
                "FROM public.alttext_billing_clients ORDER BY sort_order, name"
            )
            rows = cur.fetchall()
    out = []
    for r in rows:
        client = {"id": r["id"]}
        for col, key, _ in CLIENT_COLS:
            client[key] = r[col]
        out.append(client)
    return out


def _write_clients(clients):
    """Save the full client list: insert/update each one, delete the ones removed."""
    with get_db() as conn:
        with conn.cursor() as cur:
            for c in clients:
                _upsert_client(cur, c, who=_who())
            ids = [c["id"] for c in clients]
            if ids:
                cur.execute("DELETE FROM public.alttext_billing_clients WHERE NOT (id = ANY(%s))", (ids,))
            else:
                cur.execute("DELETE FROM public.alttext_billing_clients")
        conn.commit()


def _who():
    return getattr(current_user, "username", "") or ""


def _row_json(cur, table, row_id):
    cur.execute(f"SELECT to_jsonb(t) AS j FROM public.{table} t WHERE id = %s", (row_id,))
    r = cur.fetchone()
    return r["j"] if r else None


def _audit(*_args, **_kwargs):
    return


KNOWN_SYMBOLS = {"USD": "$", "GBP": "£", "EUR": "€", "INR": "₹"}


def _num(v):
    try:
        return max(0.0, round(float(v), 4))
    except (TypeError, ValueError):
        return 0.0


def clean_client(data, client_id):
    """Keep only known fields so the JSON stays tidy."""
    def rates(r):
        r = r or {}
        return {k: _num(r.get(k)) for k in ("simple", "medium", "complex")}

    currency = str(data.get("currency", "USD")).strip().upper() or "USD"
    # Known currencies always use their own symbol, so INR can never show "$".
    symbol = KNOWN_SYMBOLS.get(currency) or str(data.get("symbol", "")).strip() or currency
    client = {
        "id": client_id,
        "name": str(data.get("name", "")).strip(),
        "currency": currency,
        "symbol": symbol,
        "model": data.get("model", "complexity"),
        "rates": {
            "manual": rates(data.get("rates", {}).get("manual")),
            "ai": rates(data.get("rates", {}).get("ai")),
        },
        "notes": str(data.get("notes", "")).strip(),
    }
    client["extras"] = clean_extras(data.get("extras"))
    # GST: 'export' (0%, under LUT) or 'domestic' (GST added). Default by currency.
    gst = str(data.get("gstType", "")).strip().lower()
    client["gstType"] = gst if gst in ("export", "domestic") else ("domestic" if currency == "INR" else "export")
    client["gstin"] = str(data.get("gstin", "")).strip().upper()
    client["stateCode"] = "".join(ch for ch in str(data.get("stateCode", "")) if ch.isdigit())[:2]
    client["address"] = str(data.get("address", "")).strip()
    return client


EXTRA_UNITS = ("project", "image")


def clean_extras(extras):
    """Extras are a list of {id, name, amount, per}; per is 'project' or 'image'."""
    out, used = [], set()
    for e in extras if isinstance(extras, list) else []:
        name = str(e.get("name", "")).strip()
        if not name:
            continue
        eid = str(e.get("id") or "").strip() or slugify(name, used)
        if eid in used:
            eid = slugify(name, used)
        used.add(eid)
        per = e.get("per") if e.get("per") in EXTRA_UNITS else "project"
        out.append({"id": eid, "name": name, "amount": _num(e.get("amount")), "per": per})
    return out


def slugify(name, existing):
    base = re.sub(r"[^a-z0-9]+", "_", name.lower()).strip("_") or "client"
    slug, n = base, 2
    while slug in existing:
        slug, n = f"{base}_{n}", n + 1
    return slug


@bp.route("/clients", methods=["GET"])
def list_clients():
    return jsonify(read_clients())


@bp.route("/clients", methods=["POST"])
def create_client():
    data = request.get_json(force=True)
    if not str(data.get("name", "")).strip():
        return jsonify({"error": "Client name is required"}), 400
    with _clients_lock:
        clients = read_clients()
        if any(c["name"].lower() == data["name"].strip().lower() for c in clients):
            return jsonify({"error": "A client with this name already exists"}), 409
        client = clean_client(data, slugify(data["name"], {c["id"] for c in clients}))
        clients.append(client)
        _write_clients(clients)
    return jsonify(client), 201


@bp.route("/clients/<client_id>", methods=["PUT"])
def update_client(client_id):
    data = request.get_json(force=True)
    if not str(data.get("name", "")).strip():
        return jsonify({"error": "Client name is required"}), 400
    with _clients_lock:
        clients = read_clients()
        idx = next((i for i, c in enumerate(clients) if c["id"] == client_id), None)
        if idx is None:
            return jsonify({"error": "Client not found"}), 404
        if any(c["name"].lower() == data["name"].strip().lower() and c["id"] != client_id for c in clients):
            return jsonify({"error": "A client with this name already exists"}), 409
        client = clean_client(data, client_id)
        clients[idx] = client
        _write_clients(clients)
    return jsonify(client)


@bp.route("/clients/<client_id>", methods=["DELETE"])
def delete_client(client_id):
    with _clients_lock:
        clients = read_clients()
        new_clients = [c for c in clients if c["id"] != client_id]
        if len(new_clients) == len(clients):
            return jsonify({"error": "Client not found"}), 404
        _write_clients(new_clients)
    return jsonify({"deleted": client_id})


# ---------- Index clients and indexers (separate from Alt Text clients) ----------
# public.index_billing_clients  : publishers (BEP, Aspen, ...)          {id, name}
# public.index_billing_indexers : indexers + rate per page in INR       {id, name, rate}

DEFAULT_INDEXERS = [
    ("VetriKani", 18), ("Asrar", 21), ("Sampath", 18), ("Geetha", 18),
    ("Anupriya. C", 18), ("Keerthi", 18), ("Parimala", 22),
]
DEFAULT_INDEX_CLIENTS = [
    "BEP", "Aspen", "Class UK", "FA Davis", "Springer", "HK", "JBL", "Artech", "Archetype",
]
NAME_RATE_TABLES = {"clients": "index_billing_clients", "indexers": "index_billing_indexers"}


def _create_name_rate_table(cur, table):
    cur.execute(
        f"""
        CREATE TABLE IF NOT EXISTS public.{table} (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            rate DOUBLE PRECISION DEFAULT 0,
            sort_order SERIAL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            created_by TEXT DEFAULT '',
            updated_at TIMESTAMP,
            updated_by TEXT DEFAULT ''
        )
        """
    )
    cur.execute(f"CREATE UNIQUE INDEX IF NOT EXISTS {table}_name_uq ON public.{table} (LOWER(name))")


def _seed(cur, table, items):
    used = set()
    for name, rate in items:
        cid = slugify(name, used)
        used.add(cid)
        cur.execute(
            f"INSERT INTO public.{table} (id, name, rate) VALUES (%s, %s, %s) ON CONFLICT DO NOTHING",
            (cid, name, rate),
        )


def init_index_clients(cur):
    _create_name_rate_table(cur, "index_billing_clients")
    _create_name_rate_table(cur, "index_billing_indexers")
    cur.execute("SELECT COUNT(*) AS n FROM public.index_billing_indexers")
    if cur.fetchone()["n"] == 0:
        # The indexer names were first saved as "clients": move them across.
        default_names = [n.lower() for n, _ in DEFAULT_INDEXERS]
        cur.execute(
            "INSERT INTO public.index_billing_indexers (id, name, rate, created_at, created_by) "
            "SELECT id, name, rate, created_at, created_by FROM public.index_billing_clients "
            "WHERE LOWER(name) = ANY(%s) ON CONFLICT DO NOTHING",
            (default_names,),
        )
        cur.execute("DELETE FROM public.index_billing_clients WHERE LOWER(name) = ANY(%s)", (default_names,))
        _seed(cur, "index_billing_indexers", DEFAULT_INDEXERS)
    cur.execute("SELECT COUNT(*) AS n FROM public.index_billing_clients")
    if cur.fetchone()["n"] == 0:
        _seed(cur, "index_billing_clients", [(n, 0) for n in DEFAULT_INDEX_CLIENTS])


def _table_for(kind):
    table = NAME_RATE_TABLES.get(kind)
    if not table:
        return None
    return table


@bp.route("/index-<kind>", methods=["GET"])
def list_name_rate(kind):
    table = _table_for(kind)
    if not table:
        return jsonify({"error": "not found"}), 404
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(f"SELECT id, name, rate FROM public.{table} ORDER BY sort_order, name")
            return jsonify([dict(r) for r in cur.fetchall()])


@bp.route("/index-<kind>", methods=["POST"])
@bp.route("/index-<kind>/<item_id>", methods=["PUT"])
def save_name_rate(kind, item_id=None):
    table = _table_for(kind)
    if not table:
        return jsonify({"error": "not found"}), 404
    data = request.get_json(force=True)
    name = str(data.get("name", "")).strip()
    if not name:
        return jsonify({"error": "Name is required"}), 400
    rate = _num(data.get("rate"))
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                f"SELECT 1 FROM public.{table} WHERE LOWER(name) = LOWER(%s) AND id <> %s",
                (name, item_id or ""),
            )
            if cur.fetchone():
                return jsonify({"error": f"'{name}' already exists"}), 409
            if item_id:
                cur.execute(
                    f"UPDATE public.{table} SET name = %s, rate = %s, "
                    "updated_at = CURRENT_TIMESTAMP, updated_by = %s WHERE id = %s",
                    (name, rate, _who(), item_id),
                )
                if not cur.rowcount:
                    return jsonify({"error": "Not found"}), 404
            else:
                cur.execute(f"SELECT id FROM public.{table}")
                item_id = slugify(name, {r["id"] for r in cur.fetchall()})
                cur.execute(
                    f"INSERT INTO public.{table} (id, name, rate, created_by) VALUES (%s, %s, %s, %s)",
                    (item_id, name, rate, _who()),
                )
        conn.commit()
    return jsonify({"id": item_id, "name": name, "rate": rate}), 200 if request.method == "PUT" else 201


@bp.route("/index-<kind>/<item_id>", methods=["DELETE"])
def delete_name_rate(kind, item_id):
    table = _table_for(kind)
    if not table:
        return jsonify({"error": "not found"}), 404
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(f"DELETE FROM public.{table} WHERE id = %s", (item_id,))
            found = cur.rowcount
        conn.commit()
    if not found:
        return jsonify({"error": "Not found"}), 404
    return jsonify({"deleted": item_id})

# ---------- Index jobs (own table, separate from Alt Text jobs) ----------
# Table public.index_billing. Amount = pages x rate (INR).

INDEX_FIELDS = [
    # (column, key from the browser, default)
    ("title_code", "jobId", None),
    ("client_id", "clientId", None),
    ("client_name", "clientName", None),
    ("pages", "pages", 0),
    ("stage", "stage", ""),
    ("in_date", "receivedDate", ""),
    ("due_date", "dueDate", ""),
    ("indexer", "indexer", ""),
    ("rate", "indexerRate", 0),
    ("amount", "costSpent", 0),
    ("work_status", "workStatus", ""),
    ("dispatched_date", "dispatchDate", ""),
    ("status", "status", ""),
    ("pe", "pe", ""),
]


def init_index_jobs(cur):
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS public.index_billing (
            id TEXT PRIMARY KEY,
            title_code TEXT NOT NULL,
            client_id TEXT NOT NULL,
            client_name TEXT NOT NULL,
            pages INTEGER DEFAULT 0,
            stage TEXT DEFAULT '',
            in_date TEXT DEFAULT '',
            due_date TEXT DEFAULT '',
            indexer TEXT DEFAULT '',
            rate DOUBLE PRECISION DEFAULT 0,
            amount DOUBLE PRECISION DEFAULT 0,
            work_status TEXT DEFAULT '',
            dispatched_date TEXT DEFAULT '',
            status TEXT DEFAULT '',
            pe TEXT DEFAULT '',
            is_deleted BOOLEAN DEFAULT FALSE,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            created_by TEXT DEFAULT '',
            updated_at TIMESTAMP,
            updated_by TEXT DEFAULT '',
            deleted_at TIMESTAMP,
            deleted_by TEXT DEFAULT ''
        )
        """
    )
    # Move any Index jobs saved earlier in alt_text_billing into this table.
    cur.execute(
        """
        INSERT INTO public.index_billing
            (id, title_code, client_id, client_name, pages, stage, in_date, due_date, indexer,
             rate, amount, work_status, dispatched_date, status, pe, is_deleted,
             created_at, created_by, updated_at, updated_by, deleted_at, deleted_by)
        SELECT id, job_id, client_id, client_name, COALESCE(pages, 0), COALESCE(stage, ''),
               COALESCE(received_date, ''), COALESCE(due_date, ''), COALESCE(indexer, ''),
               COALESCE(indexer_rate, 0), COALESCE(cost_spent, 0), COALESCE(work_status, ''),
               COALESCE(dispatch_date, ''), COALESCE(status, ''), COALESCE(pe, ''),
               COALESCE(is_deleted, FALSE), created_at, COALESCE(created_by, ''), updated_at,
               COALESCE(updated_by, ''), deleted_at, COALESCE(deleted_by, '')
        FROM public.alt_text_billing WHERE service = 'index'
        ON CONFLICT (id) DO NOTHING
        """
    )
    cur.execute(
        "DELETE FROM public.alt_text_billing WHERE service = 'index' "
        "AND id IN (SELECT id FROM public.index_billing)"
    )


def index_job_error(data):
    if not str(data.get("jobId") or "").strip():
        return "Title Code is required"
    if not str(data.get("dispatchDate") or "").strip():
        return "Dispatched Date is required"
    if data.get("receivedDate") and data["dispatchDate"] < data["receivedDate"]:
        return "Dispatched Date can't be before In Date"
    return None


def index_values(data):
    vals = []
    for col, key, default in INDEX_FIELDS:
        v = data[key] if default is None else data.get(key, default)
        if col == "pages":
            v = int(_num(v))
        elif col in ("rate", "amount"):
            v = _num(v)
        vals.append(v)
    # Amount is always worked out here so it can't disagree with pages x rate.
    vals[[c for c, _, _ in INDEX_FIELDS].index("amount")] = round(
        int(_num(data.get("pages"))) * _num(data.get("indexerRate")), 2
    )
    return vals


@bp.route("/index-jobs", methods=["GET"])
def list_index_jobs():
    select = ", ".join(f'{c} AS "{k}"' for c, k, _ in INDEX_FIELDS)
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                f"SELECT id, {select} FROM public.index_billing "
                "WHERE NOT COALESCE(is_deleted, FALSE) ORDER BY created_at DESC"
            )
            rows = cur.fetchall()
    return jsonify([{**r, "service": "index", "currency": "INR", "symbol": "₹"} for r in rows])


@bp.route("/index-jobs", methods=["POST"])
def create_index_job():
    data = request.get_json(force=True)
    if index_job_error(data):
        return jsonify({"error": index_job_error(data)}), 400
    cols = ", ".join(["id"] + [c for c, _, _ in INDEX_FIELDS])
    marks = ", ".join(["%s"] * (len(INDEX_FIELDS) + 1))
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                f"INSERT INTO public.index_billing ({cols}, created_by) VALUES ({marks}, %s)",
                [data["id"]] + index_values(data) + [_who()],
            )
        conn.commit()
    return jsonify(data), 201


@bp.route("/index-jobs/<job_id>", methods=["PUT"])
def update_index_job(job_id):
    data = request.get_json(force=True)
    if index_job_error(data):
        return jsonify({"error": index_job_error(data)}), 400
    sets = ", ".join(f"{c} = %s" for c, _, _ in INDEX_FIELDS)
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                f"UPDATE public.index_billing SET {sets}, updated_at = CURRENT_TIMESTAMP, updated_by = %s "
                "WHERE id = %s",
                index_values(data) + [_who(), job_id],
            )
            found = cur.rowcount
        conn.commit()
    if not found:
        return jsonify({"error": "not found"}), 404
    return jsonify({**data, "id": job_id})


@bp.route("/index-jobs/<job_id>", methods=["DELETE"])
def delete_index_job(job_id):
    with get_db() as conn:
        with conn.cursor() as cur:
            # Soft delete, same as Alt Text jobs.
            cur.execute(
                "UPDATE public.index_billing SET is_deleted = TRUE, deleted_at = CURRENT_TIMESTAMP, "
                "deleted_by = %s WHERE id = %s AND NOT COALESCE(is_deleted, FALSE)",
                (_who(), job_id),
            )
        conn.commit()
    return jsonify({"deleted": job_id})


# ---------- Jobs ----------

@bp.route("/jobs", methods=["GET"])
def list_jobs():
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT
                    id,
                    job_id AS "jobId",
                    client_id AS "clientId",
                    client_name AS "clientName",
                    received_date AS "receivedDate",
                    dispatch_date AS "dispatchDate",
                    writing_nature AS "writingNature",
                    writer,
                    qc_name AS "qcName",
                    simple_count AS "simpleCount",
                    simple_price AS "simplePrice",
                    medium_count AS "mediumCount",
                    medium_price AS "mediumPrice",
                    complex_count AS "complexCount",
                    complex_price AS "complexPrice",
                    extras_price AS "extrasPrice",
                    total_price AS "totalPrice",
                    cost_spent AS "costSpent",
                    utilisation,
                    symbol,
                    currency,
                    selected_extras AS "selectedExtras",
                    fx_rate AS "fxRate",
                    fx_home AS "fxHome",
                    fx_date AS "fxDate",
                    fx_source AS "fxSource",
                    fx_live_rate AS "fxLiveRate",
                    home_total AS "homeTotal",
                    COALESCE(service, 'alttext') AS service,
                    COALESCE(pages, 0) AS pages,
                    COALESCE(stage, '') AS stage,
                    COALESCE(indexer, '') AS indexer,
                    COALESCE(indexer_rate, 0) AS "indexerRate",
                    COALESCE(work_status, '') AS "workStatus",
                    COALESCE(pe, '') AS pe,
                    COALESCE(due_date, '') AS "dueDate",
                    COALESCE(status, '') AS status,
                    include_analysis AS "includeAnalysis",
                    include_insertion AS "includeInsertion"
                FROM public.alt_text_billing
                WHERE NOT COALESCE(is_deleted, FALSE)
                ORDER BY created_at DESC
                """
            )
            rows = cur.fetchall()
    return jsonify([job_from_row(r) for r in rows])


@bp.route("/jobs", methods=["POST"])
def create_job():
    data = request.get_json(force=True)
    if job_error(data):
        return jsonify({"error": job_error(data)}), 400
    cols = ", ".join(["id"] + [c for c, _, _ in FIELDS])
    marks = ", ".join(["%s"] * (len(FIELDS) + 1))
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                f"INSERT INTO public.alt_text_billing ({cols}, created_by) VALUES ({marks}, %s)",
                [data["id"]] + values_from(data) + [_who()],
            )
            _audit(cur, "job", data["id"], "create", None, _row_json(cur, "alt_text_billing", data["id"]))
        conn.commit()
    return jsonify(data), 201


@bp.route("/jobs/<job_id>", methods=["PUT"])
def update_job(job_id):
    data = request.get_json(force=True)
    if job_error(data):
        return jsonify({"error": job_error(data)}), 400
    sets = ", ".join(f"{c} = %s" for c, _, _ in FIELDS)
    with get_db() as conn:
        with conn.cursor() as cur:
            old = _row_json(cur, "alt_text_billing", job_id)
            cur.execute(
                f"UPDATE public.alt_text_billing SET {sets}, updated_at = CURRENT_TIMESTAMP, updated_by = %s "
                "WHERE id = %s",
                values_from(data) + [_who(), job_id],
            )
            found = cur.rowcount
            if found:
                _audit(cur, "job", job_id, "update", old, _row_json(cur, "alt_text_billing", job_id))
        conn.commit()
    if not found:
        return jsonify({"error": "not found"}), 404
    return jsonify({**data, "id": job_id})


@bp.route("/jobs/<job_id>", methods=["DELETE"])
def delete_job(job_id):
    with get_db() as conn:
        with conn.cursor() as cur:
            # Soft delete: hide from the app but keep the row in the database.
            old = _row_json(cur, "alt_text_billing", job_id)
            cur.execute(
                """
                UPDATE public.alt_text_billing
                SET is_deleted = TRUE, deleted_at = CURRENT_TIMESTAMP, deleted_by = %s
                WHERE id = %s AND NOT COALESCE(is_deleted, FALSE)
                """,
                (_who(), job_id),
            )
            if cur.rowcount:
                _audit(cur, "job", job_id, "delete", old, _row_json(cur, "alt_text_billing", job_id))
        conn.commit()
    return jsonify({"deleted": job_id})

