import React, { useMemo, useState } from 'react';
import { FileText, Table2, BarChart3, X } from 'lucide-react';
import { lastMonths, smoothPath, niceMax } from '../utils/chart';
import { symbolFor } from '../utils/currency';
import { monthLabel } from './ExportDialog';

// Single client: billing (series 1) + net (series 2, dashed).
const BILL = '#257de0';
const NET = '#00a86b';
// Compare: the first three categorical slots, which pass the colour-blind checks
// for every pair. A 4th line can't be told apart, so 4 clients use small multiples.
const COMPARE = ['#257de0', '#f47230', '#00b894'];
const MAX_OVERLAY = 3;
const MAX_COMPARE = 4;

const monthKey = (d) => (d ? String(d).slice(0, 7) : '');
const imagesOf = (j) => (j.simpleCount || 0) + (j.mediumCount || 0) + (j.complexCount || 0);
const short = (sym, v) =>
  v >= 1e7 ? `${sym}${(v / 1e7).toFixed(1)}Cr`
    : v >= 1e5 ? `${sym}${(v / 1e5).toFixed(1)}L`
      : v >= 1e3 ? `${sym}${(v / 1e3).toFixed(1)}K`
        : `${sym}${Math.round(v)}`;
const money = (sym, v) =>
  `${sym}${Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** One smooth multi-line chart. series: [{ name, color, values[], dashed?, fill? }] */
function LineChart({ months, series, sym, height = 240, onPick, labels = false, compact = false, maxOverride }) {
  const [hover, setHover] = useState(null);
  const W = 900, H = height, L = compact ? 44 : 56, R = labels ? 110 : 16, T = 14, B = 26;
  const max = maxOverride || niceMax(Math.max(1, ...series.flatMap((s) => s.values)), 2);
  const x = (i) => L + (months.length <= 1 ? 0 : (i / (months.length - 1)) * (W - L - R));
  const y = (v) => T + (1 - Math.max(0, v) / max) * (H - T - B);
  const pts = (vals) => vals.map((v, i) => [x(i), y(v)]);
  const every = Math.ceil(months.length / (compact ? 6 : 12));

  const onMove = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    const i = Math.round(((px - L) / (W - L - R)) * (months.length - 1));
    setHover(i >= 0 && i < months.length ? i : null);
  };

  // Keep end labels from overlapping: nudge them apart vertically.
  const ends = labels
    ? series
        .map((s) => ({ s, y: y(s.values[s.values.length - 1] || 0) }))
        .sort((a, b) => a.y - b.y)
        .reduce((acc, e) => {
          const prev = acc[acc.length - 1];
          acc.push({ ...e, y: prev && e.y - prev.y < 14 ? prev.y + 14 : e.y });
          return acc;
        }, [])
    : [];

  return (
    <div style={{ position: 'relative' }}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width="100%"
        role="img"
        aria-label={series.map((s) => s.name).join(', ')}
        onMouseMove={onMove}
        onMouseLeave={() => setHover(null)}
        onClick={() => hover != null && onPick?.(months[hover])}
        style={{ cursor: onPick ? 'pointer' : 'default' }}
      >
        <defs>
          {series.map((s, k) => (
            <linearGradient key={k} id={`ct-g-${k}-${s.color.slice(1)}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={s.color} stopOpacity="0.24" />
              <stop offset="100%" stopColor={s.color} stopOpacity="0" />
            </linearGradient>
          ))}
        </defs>
        {[0, 0.5, 1].map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(max * t)} y2={y(max * t)} stroke="#e2e8f0" strokeDasharray={t ? '3 4' : ''} />
            <text x={L - 8} y={y(max * t) + 4} textAnchor="end" fontSize={compact ? 13 : 11} fill="#64748b">
              {short(sym, max * t)}
            </text>
          </g>
        ))}
        {months.map((m, i) =>
          i % every === 0 || i === months.length - 1 ? (
            <text key={m} x={x(i)} y={H - 6} textAnchor="middle" fontSize={compact ? 13 : 11} fill="#64748b">
              {monthLabel(m).slice(0, 3)} {m.slice(2, 4)}
            </text>
          ) : null
        )}
        {series.map((s, k) =>
          s.fill ? (
            <path
              key={`a${k}`}
              d={`${smoothPath(pts(s.values))} L${x(months.length - 1)},${y(0)} L${x(0)},${y(0)} Z`}
              fill={`url(#ct-g-${k}-${s.color.slice(1)})`}
            />
          ) : null
        )}
        {series.map((s, k) => (
          <path
            key={`l${k}`}
            d={smoothPath(pts(s.values))}
            fill="none"
            stroke={s.color}
            strokeWidth="2"
            strokeDasharray={s.dashed ? '6 4' : undefined}
          />
        ))}
        {series.map((s, k) =>
          s.values.map((v, i) => (
            <circle key={`d${k}-${i}`} cx={x(i)} cy={y(v)} r="3" fill={s.color} stroke="#fff" strokeWidth="1.5" />
          ))
        )}
        {ends.map(({ s, y: ly }) => (
          <text key={`e${s.name}`} x={x(months.length - 1) + 10} y={ly + 4} fontSize="12" fontWeight="600" fill="#1e293b">
            {s.name.length > 14 ? `${s.name.slice(0, 13)}…` : s.name}
          </text>
        ))}
        {hover != null && (
          <line x1={x(hover)} x2={x(hover)} y1={T} y2={y(0)} stroke="#94a3b8" />
        )}
      </svg>
      {hover != null && (
        <div
          className="line-tip"
          style={{
            left: `${(x(hover) / W) * 100}%`,
            transform: hover > months.length / 2 ? 'translateX(calc(-100% - 12px))' : 'translateX(12px)',
          }}
        >
          <div style={{ color: '#334155', marginBottom: 4 }}>{monthLabel(months[hover])}</div>
          {series.map((s) => (
            <div key={s.name}>
              <i style={{ background: s.color }} /> {s.name} : <b>{money(sym, s.values[hover])}</b>
            </div>
          ))}
          {series[0]?.note?.[hover] && (
            <div style={{ color: '#64748b', fontSize: '0.75rem', maxWidth: 240, whiteSpace: 'normal' }}>
              {series[0].note[hover]}
            </div>
          )}
          {onPick && <div style={{ color: '#64748b', fontSize: '0.72rem' }}>click to open this month</div>}
        </div>
      )}
    </div>
  );
}

export default function ClientTrend({ jobs, clients, home, endMonth, selected, onSelect, onPickMonth, onInvoice, busyInvoice }) {
  const [mode, setMode] = useState('single'); // 'single' | 'compare'
  const [range, setRange] = useState(12);
  const [inHome, setInHome] = useState(false);
  const [compareIds, setCompareIds] = useState([]);
  const [asTable, setAsTable] = useState(false);

  // Clients that have any jobs, biggest first; fall back to the full client list.
  const clientOptions = useMemo(() => {
    const totals = {};
    jobs.forEach((j) => {
      const id = j.clientId || j.clientName;
      totals[id] ??= { id, name: j.clientName, currency: j.currency, total: 0 };
      totals[id].total += Number(j.homeTotal) || 0;
    });
    const withJobs = Object.values(totals).sort((a, b) => b.total - a.total);
    const rest = clients
      .filter((c) => !totals[c.id])
      .map((c) => ({ id: c.id, name: c.name, currency: c.currency, total: 0 }));
    return [...withJobs, ...rest];
  }, [jobs, clients]);

  const clientId = selected || clientOptions[0]?.id || '';
  const client = clientOptions.find((c) => c.id === clientId);
  const months = useMemo(() => lastMonths(range, endMonth), [range, endMonth]);

  const jobsOf = (id) => jobs.filter((j) => (j.clientId || j.clientName) === id);
  const byMonth = (list, key) => months.map((m) => list.filter((j) => monthKey(j.receivedDate) === m).reduce((s, j) => s + (Number(j[key]) || 0), 0));

  // ---------- single client ----------
  const useNative = client && client.currency !== home && !inHome;
  const sym = useNative ? symbolFor(client.currency) : symbolFor(home);
  const cJobs = useMemo(() => (client ? jobsOf(client.id) : []), [client, jobs]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = months.map((m) => {
    const list = cJobs.filter((j) => monthKey(j.receivedDate) === m);
    const bill = list.reduce((s, j) => s + (Number(useNative ? j.totalPrice : j.homeTotal) || 0), 0);
    const cost = list.reduce((s, j) => s + (Number(useNative ? j.costSpent : j.homeCost) || 0), 0);
    const ids = {};
    list.forEach((j) => { ids[j.jobId] = (ids[j.jobId] || 0) + 1; });
    return {
      month: m,
      jobs: list,
      count: list.length,
      images: list.reduce((s, j) => s + imagesOf(j), 0),
      bill,
      net: bill - cost,
      ids: Object.entries(ids).map(([id, n]) => (n > 1 ? `${id} ×${n}` : id)),
    };
  });
  const totalBill = rows.reduce((s, r) => s + r.bill, 0);
  const totalJobs = rows.reduce((s, r) => s + r.count, 0);
  const best = rows.reduce((b, r) => (r.bill > (b?.bill || 0) ? r : b), null);
  const last = rows[rows.length - 1];
  const prev = rows[rows.length - 2];
  const change = prev && prev.bill > 0 ? ((last.bill - prev.bill) / prev.bill) * 100 : null;

  // ---------- compare ----------
  const toggleCompare = (id) =>
    setCompareIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : ids.length < MAX_COMPARE ? [...ids, id] : ids));
  const compareSeries = compareIds
    .map((id) => clientOptions.find((c) => c.id === id))
    .filter(Boolean)
    .map((c, k) => ({ id: c.id, name: c.name, color: COMPARE[k] || BILL, values: byMonth(jobsOf(c.id), 'homeTotal') }));
  const homeSym = symbolFor(home);
  const sharedMax = niceMax(Math.max(1, ...compareSeries.flatMap((s) => s.values)), 2);

  return (
    <div className="card" id="client-trend">
      <div className="card-title" style={{ flexWrap: 'wrap', gap: 10 }}>
        <span>
          Client trend
          <small className="chart-sub">
            Monthly billing for {mode === 'single' ? 'one client' : `up to ${MAX_COMPARE} clients (in ${home})`},{' '}
            {monthLabel(months[0])} – {monthLabel(months[months.length - 1])}.
          </small>
        </span>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <div className="range-group">
            <button type="button" className={mode === 'single' ? 'active' : ''} onClick={() => setMode('single')}>One client</button>
            <button type="button" className={mode === 'compare' ? 'active' : ''} onClick={() => setMode('compare')}>Compare</button>
          </div>
          <div className="range-group">
            {[3, 6, 12, 24].map((r) => (
              <button type="button" key={r} className={range === r ? 'active' : ''} onClick={() => setRange(r)}>{r}M</button>
            ))}
          </div>
          <button type="button" className="btn btn-outline" style={{ padding: '4px 10px' }} onClick={() => setAsTable((v) => !v)}>
            {asTable ? <BarChart3 size={15} /> : <Table2 size={15} />}
            {asTable ? 'Chart' : 'Table'}
          </button>
        </div>
      </div>

      {mode === 'single' ? (
        <>
          <div className="trend-controls">
            <div className="field" style={{ minWidth: 220 }}>
              <label>Client</label>
              <select value={clientId} onChange={(e) => onSelect(e.target.value)}>
                {clientOptions.map((c) => (
                  <option key={c.id} value={c.id}>{c.name} ({c.currency})</option>
                ))}
              </select>
            </div>
            {client && client.currency !== home && (
              <div className="field">
                <label>Show in</label>
                <div className="range-group">
                  <button type="button" className={!inHome ? 'active' : ''} onClick={() => setInHome(false)}>{client.currency}</button>
                  <button type="button" className={inHome ? 'active' : ''} onClick={() => setInHome(true)}>{home}</button>
                </div>
              </div>
            )}
          </div>

          <div className="kpi-row trend-kpis">
            <div className="kpi"><span>Billed ({range}M)</span><strong>{money(sym, totalBill)}</strong></div>
            <div className="kpi"><span>Jobs</span><strong>{totalJobs}</strong></div>
            <div className="kpi"><span>Images</span><strong>{rows.reduce((s, r) => s + r.images, 0).toLocaleString('en-IN')}</strong></div>
            <div className="kpi"><span>Best month</span><strong>{best ? monthLabel(best.month) : '-'}</strong></div>
            <div className="kpi">
              <span>vs previous month</span>
              <strong style={{ color: change == null ? undefined : change >= 0 ? '#15803d' : 'var(--danger)' }}>
                {change == null ? '-' : `${change >= 0 ? '▲' : '▼'} ${Math.abs(change).toFixed(0)}%`}
              </strong>
            </div>
          </div>

          {asTable || totalJobs === 0 ? (
            <>
              {totalJobs === 0 && !asTable && (
                <div style={{ color: 'var(--muted)', padding: '8px 0 14px' }}>No jobs for {client?.name} in this period.</div>
              )}
              <div className="table-wrap">
                <table className="client-table">
                  <thead>
                    <tr>
                      <th>Month</th><th>Job IDs</th><th className="num">Jobs</th><th className="num">Images</th>
                      <th className="num">Billing</th><th className="num">Net</th><th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...rows].reverse().map((r) => (
                      <tr key={r.month}>
                        <td style={{ fontWeight: 600 }}>{monthLabel(r.month)}</td>
                        <td>
                          <div className="chips">
                            {r.ids.length ? r.ids.map((id) => <span key={id} className="chip">{id}</span>) : <span style={{ color: 'var(--muted)' }}>–</span>}
                          </div>
                        </td>
                        <td className="num">{r.count}</td>
                        <td className="num">{r.images}</td>
                        <td className="num"><span className="cell-main">{r.count ? money(sym, r.bill) : '–'}</span></td>
                        <td className="num">{r.count ? money(sym, r.net) : '–'}</td>
                        <td style={{ textAlign: 'right' }}>
                          {r.count > 0 && (
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              disabled={busyInvoice === `${client.id}|${r.month}`}
                              onClick={() => onInvoice(client, r.jobs, r.month)}
                            >
                              <FileText size={14} />
                              {busyInvoice === `${client.id}|${r.month}` ? 'Creating…' : 'Invoice'}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <>
              <LineChart
                months={months}
                sym={sym}
                onPick={onPickMonth}
                series={[
                  { name: 'Billing', color: BILL, values: rows.map((r) => r.bill), fill: true, note: rows.map((r) => (r.ids.length ? `${r.count} job${r.count === 1 ? '' : 's'}: ${r.ids.join(', ')}` : '')) },
                  { name: 'Net', color: NET, values: rows.map((r) => r.net), dashed: true, fill: true },
                ]}
              />
              <div className="legend">
                <span><i style={{ background: BILL }} /> Billing</span>
                <span><i className="dashed" style={{ borderColor: NET }} /> Net</span>
              </div>
            </>
          )}
        </>
      ) : (
        <>
          <div className="trend-controls">
            <div className="field" style={{ flex: 1 }}>
              <label>Clients to compare (up to {MAX_COMPARE}) · {compareIds.length} selected</label>
              <div className="compare-picks">
                {clientOptions.map((c) => {
                  const k = compareIds.indexOf(c.id);
                  const on = k >= 0;
                  const full = !on && compareIds.length >= MAX_COMPARE;
                  return (
                    <button
                      type="button"
                      key={c.id}
                      className={`compare-pick ${on ? 'on' : ''}`}
                      disabled={full}
                      title={full ? `Up to ${MAX_COMPARE} clients` : ''}
                      onClick={() => toggleCompare(c.id)}
                      style={on && compareIds.length <= MAX_OVERLAY ? { borderColor: COMPARE[k], boxShadow: `inset 3px 0 0 ${COMPARE[k]}` } : undefined}
                    >
                      {c.name}
                      {on && <X size={12} />}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {compareSeries.length === 0 ? (
            <div style={{ color: 'var(--muted)', padding: 24, textAlign: 'center' }}>Pick 2 to 4 clients above to compare them.</div>
          ) : asTable ? (
            <div className="table-wrap">
              <table className="client-table">
                <thead>
                  <tr>
                    <th>Month</th>
                    {compareSeries.map((s) => <th key={s.id} className="num">{s.name}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {[...months].reverse().map((m) => {
                    const i = months.indexOf(m);
                    return (
                      <tr key={m}>
                        <td style={{ fontWeight: 600 }}>{monthLabel(m)}</td>
                        {compareSeries.map((s) => <td key={s.id} className="num">{s.values[i] ? money(homeSym, s.values[i]) : '–'}</td>)}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : compareSeries.length <= MAX_OVERLAY ? (
            <>
              <LineChart months={months} sym={homeSym} series={compareSeries} labels onPick={onPickMonth} />
              <div className="legend">
                {compareSeries.map((s) => (
                  <span key={s.id}><i style={{ background: s.color }} /> {s.name}</span>
                ))}
              </div>
            </>
          ) : (
            <>
              <div className="chart-sub" style={{ marginBottom: 8 }}>
                4 clients are shown side by side on the same scale, so they can be compared directly.
              </div>
              <div className="multiples">
                {compareSeries.map((s) => {
                  const total = s.values.reduce((a, b) => a + b, 0);
                  return (
                    <div key={s.id} className="multiple">
                      <div className="multiple-title">
                        <strong>{s.name}</strong>
                        <span>{money(homeSym, total)}</span>
                      </div>
                      <LineChart
                        months={months}
                        sym={homeSym}
                        height={200}
                        compact
                        onPick={onPickMonth}
                        series={[{ name: s.name, color: BILL, values: s.values, fill: true }]}
                        maxOverride={sharedMax}
                      />
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
