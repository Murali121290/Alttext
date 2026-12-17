import React, { useEffect, useMemo, useState } from 'react';
import { FileText, Table2, BarChart3 } from 'lucide-react';
import { withHomeAmounts } from '../utils/fx';
import { symbolFor } from '../utils/currency';
import { downloadInvoicePdf } from '../utils/invoicePdf';
import { monthLabel } from './ExportDialog';
import MonthPicker from './MonthPicker';
import ClientTrend from './ClientTrend';
import { lastMonths, smoothPath, niceMax } from '../utils/chart';

const SERIES = '#257de0'; // validated single-series blue (dataviz default slot 1)
const monthKey = (d) => (d ? String(d).slice(0, 7) : '');


function Kpi({ label, value, sub }) {
  return (
    <div className="kpi">
      <span>{label}</span>
      <strong>{value}</strong>
      {sub && <small>{sub}</small>}
    </div>
  );
}

const NET = '#00a86b'; // series 2: validated with SERIES blue; drawn dashed as a second cue


function MonthlyChart({ data, fmt, selected, onSelect, range, onRange }) {
  const [hover, setHover] = useState(null);
  const [asTable, setAsTable] = useState(false);
  const max = niceMax(Math.max(...data.map((d) => Math.max(d.value, d.net)), 0), 4);
  const W = 900, SH = 230, L = 56, R = 90, T = 18, B = 28;
  const x = (i) => L + (data.length <= 1 ? 0 : (i / (data.length - 1)) * (W - L - R));
  // Net can be negative (a loss month); clamp the curve at the baseline.
  const y = (v) => T + (1 - Math.max(0, v) / max) * (SH - T - B);
  const pts = (k) => data.map((d, i) => [x(i), y(d[k])]);
  const area = (k) => {
    const line = smoothPath(pts(k));
    return line ? `${line} L${x(data.length - 1)},${y(0)} L${x(0)},${y(0)} Z` : '';
  };
  const onMove = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    const i = Math.round(((px - L) / (W - L - R)) * (data.length - 1));
    setHover(i >= 0 && i < data.length ? i : null);
  };

  return (
    <div className="card">
      <div className="card-title">
        <span>
          Monthly billing ({fmt.home})
          <small className="chart-sub">
            {monthLabel(data[0]?.key)} – {monthLabel(data[data.length - 1]?.key)}
          </small>
        </span>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <div className="range-group">
            {[3, 6, 12, 24].map((r) => (
              <button
                type="button"
                key={r}
                className={range === r ? 'active' : ''}
                onClick={() => onRange(range === r ? 'auto' : r)}
                title={`Last ${r} months up to the selected month`}
              >
                {r}M
              </button>
            ))}
          </div>
        <button type="button" className="btn btn-outline" style={{ padding: '4px 10px' }} onClick={() => setAsTable((v) => !v)}>
          {asTable ? <BarChart3 size={15} /> : <Table2 size={15} />}
          {asTable ? 'Chart' : 'Table'}
        </button>
        </div>
      </div>
      {asTable ? (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Month</th>
                <th className="num">Jobs</th>
                <th className="num">Billing ({fmt.home})</th>
                <th className="num">Net ({fmt.home})</th>
              </tr>
            </thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.key}>
                  <td>{monthLabel(d.key)}</td>
                  <td className="num">{d.jobs}</td>
                  <td className="num">{fmt.money(d.value)}</td>
                  <td className="num">{fmt.money(d.net)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div style={{ position: 'relative' }}>
          <svg
            viewBox={`0 0 ${W} ${SH}`}
            width="100%"
            role="img"
            aria-label={`Monthly billing and net in ${fmt.home}`}
            onMouseMove={onMove}
            onMouseLeave={() => setHover(null)}
            onClick={() => hover != null && onSelect(data[hover].key)}
            style={{ cursor: 'pointer' }}
          >
            <defs>
              <linearGradient id="gBill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={SERIES} stopOpacity="0.28" />
                <stop offset="100%" stopColor={SERIES} stopOpacity="0" />
              </linearGradient>
              <linearGradient id="gNet" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={NET} stopOpacity="0.22" />
                <stop offset="100%" stopColor={NET} stopOpacity="0" />
              </linearGradient>
            </defs>
            {[0, 0.25, 0.5, 0.75, 1].map((t) => (
              <g key={t}>
                <line x1={L} x2={W - R} y1={y(max * t)} y2={y(max * t)} stroke="#e2e8f0" strokeDasharray={t ? '3 4' : ''} />
                <text x={L - 8} y={y(max * t) + 4} textAnchor="end" fontSize="11" fill="#64748b">{fmt.short(max * t)}</text>
              </g>
            ))}
            {data.map((d, i) => (i % Math.ceil(data.length / 12) !== 0 && i !== data.length - 1 ? null : (
              <text
                key={d.key}
                x={x(i)}
                y={SH - 8}
                textAnchor="middle"
                fontSize="11"
                fontWeight={d.key === selected ? 700 : 400}
                fill={d.key === selected ? '#1e293b' : '#64748b'}
              >
                {monthLabel(d.key).slice(0, 3)} {d.key.slice(2, 4)}
              </text>
            )))}
            <path d={area('value')} fill="url(#gBill)" />
            <path d={area('net')} fill="url(#gNet)" />
            <path d={smoothPath(pts('value'))} fill="none" stroke={SERIES} strokeWidth="2" />
            <path d={smoothPath(pts('net'))} fill="none" stroke={NET} strokeWidth="2" strokeDasharray="6 4" />
            {data.map((d, i) => (
              <g key={`dot-${d.key}`}>
                <circle cx={x(i)} cy={y(d.value)} r="3.5" fill={SERIES} stroke="#fff" strokeWidth="1.5" />
                <circle cx={x(i)} cy={y(d.net)} r="3.5" fill={NET} stroke="#fff" strokeWidth="1.5" />
              </g>
            ))}
            {data.length > 0 && (
              <text
                x={x(data.length - 1) + 10}
                y={y(data[data.length - 1].value) + 4}
                fontSize="12"
                fontWeight="700"
                fill="#1e293b"
              >
                {fmt.short(data[data.length - 1].value)}
              </text>
            )}
            {hover != null && (
              <g>
                <line x1={x(hover)} x2={x(hover)} y1={T} y2={y(0)} stroke="#94a3b8" />
                <circle cx={x(hover)} cy={y(data[hover].value)} r="4.5" fill={SERIES} stroke="#fff" strokeWidth="2" />
                <circle cx={x(hover)} cy={y(data[hover].net)} r="4.5" fill={NET} stroke="#fff" strokeWidth="2" />
              </g>
            )}
          </svg>
          {hover != null && (
            <div
              className="line-tip"
              style={{
                left: `${(x(hover) / W) * 100}%`,
                transform: hover > data.length / 2 ? 'translateX(calc(-100% - 12px))' : 'translateX(12px)',
              }}
            >
              <div style={{ color: '#334155', marginBottom: 4 }}>{monthLabel(data[hover].key)}</div>
              <div><i style={{ background: SERIES }} /> Billing : <b>{fmt.money(data[hover].value)}</b></div>
              <div><i style={{ background: NET }} /> Net : <b>{fmt.money(data[hover].net)}</b></div>
              <div style={{ color: '#64748b', fontSize: '0.75rem' }}>
                {data[hover].jobs} job{data[hover].jobs === 1 ? '' : 's'} · click to open
              </div>
            </div>
          )}
          <div className="legend">
            <span><i style={{ background: SERIES }} /> Billing</span>
            <span><i className="dashed" style={{ borderColor: NET }} /> Net</span>
          </div>
        </div>
      )}
    </div>
  );
}

export default function Dashboard({ jobs, clients }) {
  const [data, setData] = useState({ home: '', jobs: [] });
  const [loading, setLoading] = useState(true);
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [busyInvoice, setBusyInvoice] = useState('');
  const [trendClient, setTrendClient] = useState('');

  useEffect(() => {
    let stop = false;
    setLoading(true);
    withHomeAmounts(jobs)
      .then((r) => !stop && setData(r))
      .catch(() => !stop && setData({ home: '', jobs: jobs.map((j) => ({ ...j, homeTotal: null })) }))
      .finally(() => !stop && setLoading(false));
    return () => {
      stop = true;
    };
  }, [jobs]);

  const home = data.home || 'INR';
  const sym = symbolFor(home);
  const fmt = useMemo(
    () => ({
      home,
      money: (v) => (v == null ? '-' : `${sym}${Number(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`),
      short: (v) =>
        v >= 1e7 ? `${sym}${(v / 1e7).toFixed(1)}Cr` : v >= 1e5 ? `${sym}${(v / 1e5).toFixed(1)}L` : v >= 1e3 ? `${sym}${(v / 1e3).toFixed(1)}K` : `${sym}${Math.round(v)}`,
    }),
    [home, sym]
  );

  const monthsWithData = useMemo(
    () => new Set(data.jobs.map((j) => monthKey(j.receivedDate)).filter(Boolean)),
    [data.jobs]
  );

  const inMonth = useMemo(
    () => (month === 'all' ? data.jobs : data.jobs.filter((j) => monthKey(j.receivedDate) === month)),
    [data.jobs, month]
  );
  const missingRate = inMonth.some((j) => j.homeTotal == null);
  const add = (list, k) => list.reduce((s, j) => s + (Number(j[k]) || 0), 0);
  const imagesOf = (j) => (j.simpleCount || 0) + (j.mediumCount || 0) + (j.complexCount || 0);

  const totals = useMemo(() => {
    const billing = add(inMonth, 'homeTotal');
    const cost = add(inMonth, 'homeCost');
    return {
      jobs: inMonth.length,
      images: inMonth.reduce((s, j) => s + imagesOf(j), 0),
      billing,
      cost,
      net: billing - cost,
      util: billing > 0 && cost > 0 ? ((billing - cost) / billing) * 100 : null,
    };
  }, [inMonth]);

  const [range, setRange] = useState('auto'); // 'auto' | 3 | 6 | 12 | 24

  const trend = useMemo(() => {
    const end = month === 'all' ? new Date().toISOString().slice(0, 7) : month;
    // Start one month before the first month with data (so the curve rises from zero),
    // show at most 12 months and at least 3.
    const first = data.jobs.map((j) => monthKey(j.receivedDate)).filter(Boolean).sort()[0] || end;
    const [fy, fm] = first.split('-').map(Number);
    const [ey, em] = end.split('-').map(Number);
    const span = (ey - fy) * 12 + (em - fm) + 2;
    const count = range === 'auto' ? Math.min(12, Math.max(3, span)) : range;
    return lastMonths(count, end).map((key) => {
      const list = data.jobs.filter((j) => monthKey(j.receivedDate) === key);
      return { key, jobs: list.length, value: add(list, 'homeTotal'), net: add(list, 'homeNet') };
    });
  }, [data.jobs, month, range]);

  const byClient = useMemo(() => {
    const map = {};
    inMonth.forEach((j) => {
      const k = j.clientId || j.clientName;
      map[k] ??= { id: k, name: j.clientName, currency: j.currency, jobs: [], };
      map[k].jobs.push(j);
    });
    return Object.values(map)
      .map((c) => ({
        ...c,
        count: c.jobs.length,
        images: c.jobs.reduce((s, j) => s + imagesOf(j), 0),
        billing: add(c.jobs, 'totalPrice'),
        homeBilling: add(c.jobs, 'homeTotal'),
        homeNet: add(c.jobs, 'homeNet'),
      }))
      .sort((a, b) => b.homeBilling - a.homeBilling);
  }, [inMonth]);

  const maxClient = Math.max(...byClient.map((c) => c.homeBilling), 0) || 1;
  const totalBilling = byClient.reduce((t, c) => t + (c.homeBilling || 0), 0);

  const makeInvoice = async (row) => {
    const client = clients.find((c) => c.id === row.id) || { id: row.id, name: row.name, currency: row.currency };
    setBusyInvoice(row.id);
    try {
      await downloadInvoicePdf({ client, jobs: row.jobs, month, monthName: monthLabel(month), home });
    } finally {
      setBusyInvoice('');
    }
  };

  const trendInvoice = async (c, jobs, m) => {
    const client = clients.find((x) => x.id === c.id) || c;
    setBusyInvoice(`${c.id}|${m}`);
    try {
      await downloadInvoicePdf({ client, jobs, month: m, monthName: monthLabel(m), home });
    } finally {
      setBusyInvoice('');
    }
  };

  const pickTrendClient = (id) => {
    setTrendClient(id);
    document.getElementById('client-trend')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const nativeMoney = (v, cur) => `${symbolFor(cur)}${Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  return (
    <div>
      <div className="card" style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
        <div className="field" style={{ minWidth: 220 }}>
          <label>Month (by Received Date)</label>
          <MonthPicker value={month} onChange={setMonth} withData={monthsWithData} />
        </div>
        <div style={{ color: 'var(--muted)', fontSize: '0.82rem', marginTop: 18 }}>
          All amounts in {home}. Each job uses the exchange rate saved with it, otherwise today's live rate.
          {loading && ' Loading rates…'}
          {!loading && missingRate && ' Some jobs have no rate available and are left out of the totals.'}
        </div>
      </div>

      <div className="kpi-row">
        <Kpi label="Jobs" value={totals.jobs} />
        <Kpi label="Images" value={totals.images.toLocaleString('en-IN')} />
        <Kpi label={`Billing (${home})`} value={fmt.money(totals.billing)} />
        <Kpi label={`Cost (${home})`} value={fmt.money(totals.cost)} />
        <Kpi label={`Net (${home})`} value={fmt.money(totals.net)} />
        <Kpi label="Utilisation" value={totals.util == null ? '-' : `${totals.util.toFixed(1)}%`} sub={totals.util == null ? 'needs cost' : null} />
      </div>

      <MonthlyChart data={trend} fmt={fmt} selected={month} onSelect={setMonth} range={range} onRange={setRange} />

      <ClientTrend
        jobs={data.jobs}
        clients={clients}
        home={home}
        endMonth={month === 'all' ? new Date().toISOString().slice(0, 7) : month}
        selected={trendClient}
        onSelect={setTrendClient}
        onPickMonth={setMonth}
        onInvoice={trendInvoice}
        busyInvoice={busyInvoice}
      />

      <div className="card">
        <div className="card-title">
          <span>
            Client Billing Summary · {month === 'all' ? 'All months' : monthLabel(month)}
            <small className="chart-sub">Amounts in {home}; the client's own currency is shown underneath.</small>
          </span>
          {month === 'all' && <span className="badge">Pick a month to create invoices</span>}
        </div>
        <div className="table-wrap">
          <table className="client-table">
            <thead>
              <tr>
                <th>Client</th>
                <th>Job IDs</th>
                <th className="num">Jobs</th>
                <th className="num">Images</th>
                <th className="num">Billing</th>
                <th>Share of billing</th>
                <th className="num">Net</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {byClient.length === 0 ? (
                <tr><td colSpan={8} style={{ textAlign: 'center', color: 'var(--muted)', padding: 24 }}>No jobs in this period.</td></tr>
              ) : (
                byClient.map((c) => {
                  // Same Job ID entered twice shows once with a count.
                  const ids = {};
                  c.jobs.forEach((j) => { ids[j.jobId] = (ids[j.jobId] || 0) + 1; });
                  const share = totalBilling > 0 ? (c.homeBilling / totalBilling) * 100 : 0;
                  const margin = c.homeBilling > 0 ? (c.homeNet / c.homeBilling) * 100 : null;
                  return (
                    <tr key={c.id} className="row-link" title={`See ${c.name}'s monthly trend`} onClick={() => pickTrendClient(c.id)}>
                      <td className="client-name">{c.name}</td>
                      <td>
                        <div className="chips">
                          {Object.entries(ids).map(([id, n]) => (
                            <span key={id} className="chip" title={n > 1 ? `${id} appears ${n} times` : id}>
                              {id}{n > 1 && <b> ×{n}</b>}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="num">{c.count}</td>
                      <td className="num">{c.images.toLocaleString('en-IN')}</td>
                      <td className="num">
                        <div className="cell-main">{fmt.money(c.homeBilling)}</div>
                        {c.currency !== home && <div className="cell-sub">{nativeMoney(c.billing, c.currency)}</div>}
                      </td>
                      <td>
                        <div className="share">
                          <div className="inline-bar" title={`${share.toFixed(1)}% of billing`}>
                            <div style={{ width: `${(c.homeBilling / maxClient) * 100}%`, background: SERIES }} />
                          </div>
                          <span>{share.toFixed(0)}%</span>
                        </div>
                      </td>
                      <td className="num">
                        <div className="cell-main">{fmt.money(c.homeNet)}</div>
                        {margin != null && <div className="cell-sub">{margin.toFixed(1)}% margin</div>}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          disabled={month === 'all' || busyInvoice === c.id}
                          title={month === 'all' ? 'Pick a month first' : `Invoice for ${c.name}, ${monthLabel(month)}`}
                          onClick={(e) => { e.stopPropagation(); makeInvoice(c); }}
                        >
                          <FileText size={14} />
                          {busyInvoice === c.id ? 'Creating…' : 'Invoice'}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
