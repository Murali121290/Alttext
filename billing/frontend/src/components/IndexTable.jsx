import React, { useState } from 'react';
import { Download, Trash2, Search, Pencil } from 'lucide-react';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const day = (d) => {
  if (!d) return '-';
  const [y, m, dd] = String(d).slice(0, 10).split('-');
  return `${String(Number(dd)).padStart(2, '0')}-${MONTHS[Number(m) - 1] || ''}-${y.slice(2)}`;
};
export const rs = (v) =>
  `₹${(Number(v) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;



export default function IndexTable({ jobs, indexers = [], onDeleteJob, onEditJob, editingId }) {
  // Indexers on the managed list are freelancers: shown as "FL Name" in red, like the Excel sheet.
  const isFL = (n) => !!n && indexers.some((i) => i.name.toLowerCase() === n.trim().toLowerCase());
  const [search, setSearch] = useState('');
  const q = search.toLowerCase();
  const filtered = jobs.filter((j) =>
    [j.jobId, j.clientName, j.indexer, j.pe].some((v) => (v || '').toLowerCase().includes(q))
  );

  const exportExcel = async () => {
    const mod = await import('exceljs');
    const XLSX = mod.default || mod;
    const wb = new XLSX.Workbook();
    const ws = wb.addWorksheet('Index');
    ws.columns = [
      { header: 'Title Code', key: 'jobId', width: 26 },
      { header: 'Client', key: 'clientName', width: 14 },
      { header: 'Page', key: 'pages', width: 8 },
      { header: 'Stage', key: 'stage', width: 16 },
      { header: 'In Date', key: 'in', width: 12 },
      { header: 'Due Date', key: 'due', width: 12 },
      { header: 'Indexer', key: 'indexer', width: 18 },
      { header: 'Rate/Page', key: 'indexerRate', width: 10 },
      { header: 'Amount (₹)', key: 'costSpent', width: 12 },
      { header: 'Work Progress status', key: 'workStatus', width: 20 },
      { header: 'Dispatched Date', key: 'out', width: 15 },
      { header: 'Status', key: 'status', width: 12 },
      { header: 'PE', key: 'pe', width: 12 },
    ];
    filtered.forEach((j) => {
      ws.addRow({
        ...j,
        in: day(j.receivedDate),
        due: day(j.dueDate),
        out: day(j.dispatchDate),
      });
    });
    ws.getRow(1).font = { bold: true };
    ws.getRow(1).eachCell((c) => {
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFBFBFBF' } };
    });
    const buf = await wb.xlsx.writeBuffer();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([buf]));
    a.download = 'Index_Sheet.xlsx';
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="card">
      <div className="card-title" style={{ flexWrap: 'wrap' }}>
        <span>Index Sheet ({filtered.length})</span>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <div style={{ position: 'relative' }}>
            <Search size={15} style={{ position: 'absolute', left: 10, top: 10, color: '#94a3b8' }} />
            <input
              type="text"
              placeholder="Search title, client, indexer, PE…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ padding: '7px 10px 7px 32px', border: '1px solid var(--border)', borderRadius: 8, fontSize: '0.85rem', outline: 'none', width: 260 }}
            />
          </div>
          <button type="button" className="btn btn-outline" onClick={exportExcel} disabled={filtered.length === 0}>
            <Download size={15} />
            Export Excel
          </button>
        </div>
      </div>

      <div className="table-wrap">
        <table className="plan-table">
          <thead>
            <tr>
              <th>Title Code</th>
              <th>Client</th>
              <th className="num">Page</th>
              <th>Stage</th>
              <th>In Date</th>
              <th>Due Date</th>
              <th>Indexer</th>
              <th className="num">Amount</th>
              <th>Work Progress</th>
              <th>Dispatched</th>
              <th>Status</th>
              <th>PE</th>
              <th className="sticky-actions"></th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={13} style={{ textAlign: 'center', padding: 28, color: 'var(--muted)' }}>
                  {jobs.length ? 'No jobs match your search.' : 'No index jobs added yet. Fill the form above to add one.'}
                </td>
              </tr>
            ) : (
              filtered.map((j) => (
                <tr key={j.id} className={j.id === editingId ? 'row-editing' : undefined}>
                  <td className="cell-main">{j.jobId}</td>
                  <td>{j.clientName}</td>
                  <td className="num">{(j.pages || 0).toLocaleString('en-IN')}</td>
                  <td>{j.stage || '-'}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>{day(j.receivedDate)}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>{day(j.dueDate)}</td>
                  <td>{isFL(j.indexer) ? <strong style={{ color: '#dc2626' }}>FL {j.indexer}</strong> : j.indexer || '-'}</td>
                  <td className="num">
                    <div className="plan-total">{rs(j.costSpent)}</div>
                    <div className="cell-sub">₹{j.indexerRate || 0}/page</div>
                  </td>
                  <td>{j.workStatus || '-'}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>{day(j.dispatchDate)}</td>
                  <td>{j.status || '-'}</td>
                  <td>{j.pe || '-'}</td>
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
    </div>
  );
}
