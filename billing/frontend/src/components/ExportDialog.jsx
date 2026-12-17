import React, { useEffect, useMemo, useState } from 'react';
import { Download, X } from 'lucide-react';

const monthKey = (date) => (date ? String(date).slice(0, 7) : ''); // "YYYY-MM"

export function monthLabel(key) {
  if (!key) return 'No received date';
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleString('en-GB', { month: 'long', year: 'numeric' });
}

export default function ExportDialog({ jobs, onExport, onClose }) {
  // Months that actually have jobs, newest first.
  const months = useMemo(() => {
    const counts = {};
    jobs.forEach((j) => {
      const k = monthKey(j.receivedDate);
      counts[k] = (counts[k] || 0) + 1;
    });
    return Object.entries(counts)
      .sort(([a], [b]) => (a === '' ? 1 : b === '' ? -1 : b.localeCompare(a)))
      .map(([key, count]) => ({ key, count }));
  }, [jobs]);

  const [selected, setSelected] = useState(months[0]?.key ?? 'all');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const chosenJobs = selected === 'all' ? jobs : jobs.filter((j) => monthKey(j.receivedDate) === selected);

  const handleExport = async () => {
    setBusy(true);
    try {
      await onExport(chosenJobs, selected === 'all' ? null : selected);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()}>
        <div className="card-title">
          <span>Export to Excel</span>
          <button type="button" className="btn btn-outline" onClick={onClose} style={{ padding: '5px 10px' }}>
            <X size={16} />
          </button>
        </div>

        <div className="field" style={{ marginBottom: 8 }}>
          <label>Month (by Received Date)</label>
          <select value={selected} onChange={(e) => setSelected(e.target.value)} autoFocus>
            {months.map((m) => (
              <option key={m.key} value={m.key}>
                {monthLabel(m.key)} ({m.count} job{m.count === 1 ? '' : 's'})
              </option>
            ))}
            <option value="all">All months ({jobs.length} jobs)</option>
          </select>
        </div>

        <p style={{ color: 'var(--muted)', fontSize: '0.85rem', margin: '0 0 18px' }}>
          {chosenJobs.length} job{chosenJobs.length === 1 ? '' : 's'} will be exported.
        </p>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <button type="button" className="btn btn-outline" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleExport}
            disabled={busy || chosenJobs.length === 0}
          >
            <Download size={16} />
            {busy ? 'Exporting…' : 'Download'}
          </button>
        </div>
      </div>
    </div>
  );
}
