import React, { useMemo, useState } from 'react';
import { Table2, BarChart3 } from 'lucide-react';
import { monthLabel } from './ExportDialog';
import MonthPicker from './MonthPicker';
import { lastMonths, smoothPath, niceMax } from '../utils/chart';

// Index billing report, laid out like the Alt Text report:
// month picker, KPI tiles, monthly trend chart, then per-indexer and per-client tables.
const SERIES = '#257de0'; // payout (same blue as the Alt Text chart)
const PAGES = '#00a86b'; // pages, drawn dashed on its own scale
const monthKey = (d) => (d ? String(d).slice(0, 7) : '');
const add = (list, k) => list.reduce((s, j) => s + (Number(j[k]) || 0), 0);

const money = (v) => `₹${Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const short = (v) =>
  v >= 1e7 ? `₹${(v / 1e7).toFixed(1)}Cr` : v >= 1e5 ? `₹${(v / 1e5).toFixed(1)}L` : v >= 1e3 ? `₹${(v / 1e3).toFixed(1)}K` : `₹${Math.round(v)}`;

function Kpi({ label, value, sub }) {
  return (
    <div className="kpi">
      <span>{label}</span>
      <strong>{value}</strong>
      {sub && <small>{sub}</small>}
    </div>
  );
}

function MonthlyChart({ data, selected, onSelect, range, onRange }) {
  const [hover, setHover] = useState(null);
  const [asTable, setAsTable] = useState(false);
  const max = niceMax(Math.max(...data.map((d) => d.value), 0), 4);
  const maxPages = niceMax(Math.max(...data.map((d) => d.pages), 0), 4);
  const W = 900, SH = 230, L = 56, R = 90, T = 18, B = 28;
  const x = (i) => L + (data.length <= 1 ? 0 : (i / (data.length - 1)) * (W - L - R));
  const y = (v, m = max) => T + (1 - Math.max(0, v) / (m || 1)) * (SH - T - B);
  const pts = (k, m) => data.map((d, i) => [x(i), y(d[k], m)]);
  const area = (k, m) => {
    const line = smoothPath(pts(k, m));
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
          Monthly indexer payout (INR)
          <small className="chart-sub">
            {monthLabel(data[0]?.key)} – {monthLabel(data[data.length - 1]?.key)}
          </small>
        </span>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <div className="range-group">
            {[3, 6, 12, 24].map((r) => (
              <button type="button" key={r} className={range === r ? 'active' : ''} onClick={() => onRange(range === r ? 'auto' : r)}>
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
                <th className="num">Titles</th>
                <th className="num">Pages</th>
                <th className="num">Payout (INR)</th>
              </tr>
            </thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.key}>
                  <td>{monthLabel(d.key)}</td>
                  <td className="num">{d.jobs}</td>
                  <td className="num">{d.pages.toLocaleString('en-IN')}</td>
                  <td className="num">{money(d.value)}</td>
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
            aria-label="Monthly indexer payout and pages"
            onMouseMove={onMove}
            onMouseLeave={() => setHover(null)}
            onClick={() => hover != null && onSelect(data[hover].key)}
            style={{ cursor: 'pointer' }}
          >
            <defs>
              <linearGradient id="gIdxPay" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={SERIES} stopOpacity="0.28" />
                <stop offset="100%" stopColor={SERIES} stopOpacity="0" />
              </linearGradient>
            </defs>
            {[0, 0.25, 0.5, 0.75, 1].map((t) => (
              <g key={t}>
                <line x1={L} x2={W - R} y1={y(max * t)} y2={y(max * t)} stroke="#e2e8f0" strokeDasharray={t ? '3 4' : ''} />
                <text x={L - 8} y={y(max * t) + 4} textAnchor="end" fontSize="11" fill="#64748b">{short(max * t)}</text>
              </g>
            ))}
            {data.map((d, i) => (i % Math.ceil(data.length / 12) !== 0 && i !== data.length - 1 ? null : (
              <text key={d.key} x={x(i)} y={SH - 8} textAnchor="middle" fontSize="11"
                fontWeight={d.key === selected ? 700 : 400} fill={d.key === selected ? '#1e293b' : '#64748b'}>
                {monthLabel(d.key).slice(0, 3)} {d.key.slice(2, 4)}
              </text>
            )))}
            <path d={area('value')} fill="url(#gIdxPay)" />
            <path d={smoothPath(pts('value'))} fill="none" stroke={SERIES} strokeWidth="2" />
            <path d={smoothPath(pts('pages', maxPages))} fill="none" stroke={PAGES} strokeWidth="2" strokeDasharray="6 4" />
            {data.map((d, i) => (
              <g key={`dot-${d.key}`}>
                <circle cx={x(i)} cy={y(d.value)} r="3.5" fill={SERIES} stroke="#fff" strokeWidth="1.5" />
                <circle cx={x(i)} cy={y(d.pages, maxPages)} r="3.5" fill={PAGES} stroke="#fff" strokeWidth="1.5" />
              </g>
            ))}
            {data.length > 0 && (
              <text x={x(data.length - 1) + 10} y={y(data[data.length - 1].value) + 4} fontSize="12" fontWeight="700" fill="#1e293b">
                {short(data[data.length - 1].value)}
              </text>
            )}
            {hover != null && (
              <g>
                <line x1={x(hover)} x2={x(hover)} y1={T} y2={y(0)} stroke="#94a3b8" />
                <circle cx={x(hover)} cy={y(data[hover].value)} r="4.5" fill={SERIES} stroke="#fff" strokeWidth="2" />
                <circle cx={x(hover)} cy={y(data[hover].pages, maxPages)} r="4.5" fill={PAGES} stroke="#fff" strokeWidth="2" />
              </g>
            )}
          </svg>
          {hover != null && (
            <div className="line-tip" style={{
              left: `${(x(hover) / W) * 100}%`,
              transform: hover > data.length / 2 ? 'translateX(calc(-100% - 12px))' : 'translateX(12px)',
            }}>
              <div style={{ color: '#334155', marginBottom: 4 }}>{monthLabel(data[hover].key)}</div>
              <div><i style={{ background: SERIES }} /> Payout : <b>{money(data[hover].value)}</b></div>
              <div><i style={{ background: PAGES }} /> Pages : <b>{data[hover].pages.toLocaleString('en-IN')}</b></div>
              <div style={{ color: '#64748b', fontSize: '0.75rem' }}>
                {data[hover].jobs} title{data[hover].jobs === 1 ? '' : 's'} · click to open
              </div>
            </div>
          )}
          <div className="legend">
            <span><i style={{ background: SERIES }} /> Payout</span>
            <span><i className="dashed" style={{ borderColor: PAGES }} /> Pages</span>
          </div>
        </div>
      )}
    </div>
  );
}

// Group jobs by a key; each group gets its titles, pages and amount.
function groupBy(list, keyOf, nameOf) {
  const map = {};
  for (const j of list) {
    const k = keyOf(j);
    map[k] ??= { id: k, name: nameOf(j), jobs: [] };
    map[k].jobs.push(j);
  }
  return Object.values(map)
    .map((g) => ({ ...g, count: g.jobs.length, pages: add(g.jobs, 'pages'), amount: add(g.jobs, 'costSpent') }))
    .sort((a, b) => b.amount - a.amount || b.pages - a.pages);
}

function TitleChips({ jobs }) {
  const ids = {};
  jobs.forEach((j) => { ids[j.jobId] = (ids[j.jobId] || 0) + 1; });
  return (
    <div className="chips">
      {Object.entries(ids).map(([id, n]) => (
        <span key={id} className="chip" title={n > 1 ? `${id} appears ${n} times` : id}>
          {id}{n > 1 && <b> ×{n}</b>}
        </span>
      ))}
    </div>
  );
}

function Share({ value, total, max }) {
  const share = total > 0 ? (value / total) * 100 : 0;
  return (
    <div className="share">
      <div className="inline-bar" title={`${share.toFixed(1)}%`}>
        <div style={{ width: `${(value / (max || 1)) * 100}%`, background: SERIES }} />
      </div>
      <span>{share.toFixed(0)}%</span>
    </div>
  );
}

export default function IndexReport({ jobs, indexers = [] }) {
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [range, setRange] = useState('auto');

  const monthsWithData = useMemo(() => new Set(jobs.map((j) => monthKey(j.receivedDate)).filter(Boolean)), [jobs]);
  const inMonth = useMemo(
    () => (month === 'all' ? jobs : jobs.filter((j) => monthKey(j.receivedDate) === month)),
    [jobs, month]
  );

  const totals = useMemo(() => {
    const amount = add(inMonth, 'costSpent');
    const pages = add(inMonth, 'pages');
    return {
      titles: inMonth.length,
      pages,
      amount,
      indexers: new Set(inMonth.map((j) => (j.indexer || '').trim().toLowerCase()).filter(Boolean)).size,
      dispatched: inMonth.filter((j) => j.workStatus === 'Dispatched').length,
      avgRate: pages > 0 ? amount / pages : 0,
    };
  }, [inMonth]);

  const trend = useMemo(() => {
    const end = month === 'all' ? new Date().toISOString().slice(0, 7) : month;
    const first = jobs.map((j) => monthKey(j.receivedDate)).filter(Boolean).sort()[0] || end;
    const [fy, fm] = first.split('-').map(Number);
    const [ey, em] = end.split('-').map(Number);
    const span = (ey - fy) * 12 + (em - fm) + 2;
    const count = range === 'auto' ? Math.min(12, Math.max(3, span)) : range;
    return lastMonths(count, end).map((key) => {
      const list = jobs.filter((j) => monthKey(j.receivedDate) === key);
      return { key, jobs: list.length, pages: add(list, 'pages'), value: add(list, 'costSpent') };
    });
  }, [jobs, month, range]);

  const byIndexer = useMemo(
    () => groupBy(inMonth, (j) => (j.indexer || '').trim().toLowerCase() || '-', (j) => (j.indexer || '').trim() || '(No indexer)'),
    [inMonth]
  );
  const byClient = useMemo(() => groupBy(inMonth, (j) => j.clientId || j.clientName, (j) => j.clientName), [inMonth]);

  const rateOf = (g) => {
    const listed = indexers.find((i) => i.name.toLowerCase() === g.id);
    return listed ? listed.rate : g.jobs[0]?.indexerRate || 0;
  };
  const isFL = (g) => indexers.some((i) => i.name.toLowerCase() === g.id);
  const period = month === 'all' ? 'All months' : monthLabel(month);
  const maxIdx = Math.max(...byIndexer.map((g) => g.amount), 0);
  const maxPagesClient = Math.max(...byClient.map((g) => g.pages), 0);

  return (
    <div>
      <div className="card" style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
        <div className="field" style={{ minWidth: 220 }}>
          <label>Month (by In Date)</label>
          <MonthPicker value={month} onChange={setMonth} withData={monthsWithData} />
        </div>
        <div style={{ color: 'var(--muted)', fontSize: '0.82rem', marginTop: 18 }}>
          All amounts in INR. Payout = pages × the indexer's rate per page saved with each title.
        </div>
      </div>

      <div className="kpi-row">
        <Kpi label="Titles" value={totals.titles} />
        <Kpi label="Pages" value={totals.pages.toLocaleString('en-IN')} />
        <Kpi label="Indexers" value={totals.indexers} />
        <Kpi label="Payout (INR)" value={money(totals.amount)} />
        <Kpi label="Avg rate / page" value={totals.pages ? `₹${totals.avgRate.toFixed(2)}` : '-'} />
        <Kpi label="Dispatched" value={`${totals.dispatched} / ${totals.titles}`} sub={totals.titles ? `${Math.round((totals.dispatched / totals.titles) * 100)}% done` : null} />
      </div>

      <MonthlyChart data={trend} selected={month} onSelect={setMonth} range={range} onRange={setRange} />

      <div className="card">
        <div className="card-title">
          <span>
            Indexer Payout · {period}
            <small className="chart-sub">Freelancers on the Manage Indexers list are shown in red.</small>
          </span>
        </div>
        <div className="table-wrap">
          <table className="client-table">
            <thead>
              <tr>
                <th>Indexer</th>
                <th>Titles</th>
                <th className="num">Rate / Page</th>
                <th className="num">Pages</th>
                <th className="num">Payout</th>
                <th>Share of payout</th>
              </tr>
            </thead>
            <tbody>
              {byIndexer.length === 0 ? (
                <tr><td colSpan={6} style={{ textAlign: 'center', color: 'var(--muted)', padding: 24 }}>No titles in this period.</td></tr>
              ) : (
                byIndexer.map((g) => (
                  <tr key={g.id}>
                    <td className="client-name" style={isFL(g) ? { color: '#dc2626' } : undefined}>
                      {isFL(g) ? `FL ${g.name}` : g.name}
                    </td>
                    <td><TitleChips jobs={g.jobs} /></td>
                    <td className="num">Rs {rateOf(g)}/-</td>
                    <td className="num">{g.pages.toLocaleString('en-IN')}</td>
                    <td className="num"><div className="cell-main">{money(g.amount)}</div></td>
                    <td><Share value={g.amount} total={totals.amount} max={maxIdx} /></td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <div className="card-title">
          <span>
            Client Summary · {period}
            <small className="chart-sub">Pages and indexer payout per client.</small>
          </span>
        </div>
        <div className="table-wrap">
          <table className="client-table">
            <thead>
              <tr>
                <th>Client</th>
                <th>Titles</th>
                <th className="num">Count</th>
                <th className="num">Pages</th>
                <th>Share of pages</th>
                <th className="num">Payout</th>
              </tr>
            </thead>
            <tbody>
              {byClient.length === 0 ? (
                <tr><td colSpan={6} style={{ textAlign: 'center', color: 'var(--muted)', padding: 24 }}>No titles in this period.</td></tr>
              ) : (
                byClient.map((g) => (
                  <tr key={g.id}>
                    <td className="client-name">{g.name}</td>
                    <td><TitleChips jobs={g.jobs} /></td>
                    <td className="num">{g.count}</td>
                    <td className="num">{g.pages.toLocaleString('en-IN')}</td>
                    <td><Share value={g.pages} total={totals.pages} max={maxPagesClient} /></td>
                    <td className="num"><div className="cell-main">{money(g.amount)}</div></td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
