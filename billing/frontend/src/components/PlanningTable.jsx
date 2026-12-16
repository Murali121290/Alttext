import React, { useState, useEffect } from 'react';
import { loadConfig } from '../utils/fx';
import { symbolFor } from '../utils/currency';
import { Download, Trash2, Search, Pencil } from 'lucide-react';
import { natureFlags } from '../utils/calculator';
import ExportDialog, { monthLabel } from './ExportDialog';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const day = (d) => {
  if (!d) return '-';
  const [y, m, dd] = String(d).slice(0, 10).split('-');
  return `${Number(dd)} ${MONTHS[Number(m) - 1] || ''} ${y.slice(2)}`;
};
const amt = (sym, v) =>
  `${sym}${(Number(v) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function TypeChip({ nature }) {
  const { manual, ai } = natureFlags(nature);
  if (manual && ai) return <span className="type-chip both">Manual + AI</span>;
  if (manual) return <span className="type-chip manual">Manual</span>;
  if (ai) return <span className="type-chip ai">AI</span>;
  return <span className="cell-sub">-</span>;
}

// Value in the home currency (INR): the stored total, else total × saved rate.
const homeValue = (j) => {
  if (Number(j.homeTotal) > 0) return Number(j.homeTotal);
  if (Number(j.fxRate) > 0) return (Number(j.totalPrice) || 0) * Number(j.fxRate);
  return null;
};

export default function PlanningTable({ jobs, onDeleteJob, onEditJob, editingId }) {
  const [search, setSearch] = useState('');
  const [home, setHome] = useState('INR');
  useEffect(() => {
    loadConfig().then((c) => c?.homeCurrency && setHome(c.homeCurrency)).catch(() => {});
  }, []);
  const homeSymbol = symbolFor(home, home + ' ');
  const [showExport, setShowExport] = useState(false);

  const filtered = jobs.filter((j) => {
    const q = search.toLowerCase();
    return (
      j.jobId.toLowerCase().includes(q) ||
      j.clientName.toLowerCase().includes(q) ||
      (j.writer || '').toLowerCase().includes(q)
    );
  });

  const exportExcel = async (list, month) => {
    const { exportJobsToExcel } = await import('../utils/exportExcel');
    await exportJobsToExcel(list, { month, monthName: month ? monthLabel(month) : '' });
  };

  return (
    <div className="card">
      <div className="card-title" style={{ flexWrap: 'wrap' }}>
        <span>Planning & Billing Sheet ({filtered.length})</span>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <div style={{ position: 'relative' }}>
            <Search
              size={15}
              style={{ position: 'absolute', left: 10, top: 10, color: '#94a3b8' }}
            />
            <input
              type="text"
              placeholder="Search job, client, writer…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{
                padding: '7px 10px 7px 32px',
                border: '1px solid var(--border)',
                borderRadius: 8,
                fontSize: '0.85rem',
                outline: 'none',
                width: 240,
              }}
            />
          </div>
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => setShowExport(true)}
            disabled={filtered.length === 0}
          >
            <Download size={15} />
            Export Excel
          </button>
        </div>
      </div>

      <div className="table-wrap">
        <table className="plan-table">
          <thead>
            <tr>
              <th>Job</th>
              <th>Received → Dispatch</th>
              <th>Type</th>
              <th>Writer / QC</th>
              <th className="num">Simple</th>
              <th className="num">Medium</th>
              <th className="num">Complex</th>
              <th className="num">Total</th>
              <th className="num">Cost</th>
              <th className="num">{home}</th>
              <th className="sticky-actions"></th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={11} style={{ textAlign: 'center', padding: 28, color: 'var(--muted)' }}>
                  {jobs.length ? 'No jobs match your search.' : 'No jobs added yet. Fill the form above to calculate and add a job.'}
                </td>
              </tr>
            ) : (
              filtered.map((j) => (
                <tr key={j.id} className={j.id === editingId ? 'row-editing' : undefined}>
                  <td>
                    <div className="cell-main">{j.jobId}</div>
                    <div className="cell-sub">{j.clientName}</div>
                  </td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <div>{day(j.receivedDate)}</div>
                    <div className="cell-sub">→ {day(j.dispatchDate)}</div>
                  </td>
                  <td><TypeChip nature={j.writingNature} /></td>
                  <td>
                    <div>{j.writer || '-'}</div>
                    <div className="cell-sub">QC: {j.qcName || '-'}</div>
                  </td>
                  {[
                    [j.simpleCount, j.simplePrice],
                    [j.mediumCount, j.mediumPrice],
                    [j.complexCount, j.complexPrice],
                  ].map(([count, price], k) => (
                    <td key={k} className="num">
                      <div>{(count || 0).toLocaleString('en-IN')}</div>
                      <div className="cell-sub">{amt(j.symbol, price)}</div>
                    </td>
                  ))}
                  <td className="num plan-total">{amt(j.symbol, j.totalPrice)}</td>
                  <td className="num">{amt(j.symbol, j.costSpent)}</td>
                  <td className="num plan-total">{homeValue(j) == null ? '-' : amt(homeSymbol, homeValue(j))}</td>
                  <td className="sticky-actions">
                    <div className="row-actions">
                      <button type="button" className="icon-btn edit" onClick={() => onEditJob(j)} title="Edit job">
                        <Pencil size={14} />
                      </button>
                      <button type="button" className="icon-btn del" onClick={() => onDeleteJob(j.id)} title="Delete job">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {showExport && (
        <ExportDialog jobs={filtered} onExport={exportExcel} onClose={() => setShowExport(false)} />
      )}
    </div>
  );
}
