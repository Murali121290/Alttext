import React, { useState } from 'react';
import { X, Plus, Save, Trash2, Pencil } from 'lucide-react';

// Name list editor for the Index tab: clients (name only) or indexers (name + rate per page, INR).
export default function IndexClientManager({ title = 'Index Clients', itemLabel = 'Name', placeholder = '', showRate = true, clients, onSave, onDelete, onClose }) {
  const [editId, setEditId] = useState(null); // null = adding new
  const [name, setName] = useState('');
  const [rate, setRate] = useState('');
  const [error, setError] = useState('');

  const startEdit = (c) => {
    setEditId(c.id);
    setName(c.name);
    setRate(String(c.rate ?? ''));
    setError('');
  };
  const clear = () => {
    setEditId(null);
    setName('');
    setRate('');
    setError('');
  };

  const save = async () => {
    if (!name.trim()) return setError(`${itemLabel} is required.`);
    try {
      await onSave({ name: name.trim(), rate: Number(rate) || 0 }, editId);
      clear();
    } catch (e) {
      setError(e.message);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 560, width: '100%' }}>
        <div className="card-title">
          <span>{title}</span>
          <button type="button" className="icon-btn" onClick={onClose} title="Close"><X size={16} /></button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: showRate ? '1fr 140px auto' : '1fr auto', gap: 10, alignItems: 'end', marginBottom: 12 }}>
          <div className="field">
            <label>{itemLabel}</label>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder={placeholder} />
          </div>
          {showRate && <div className="field">
            <label>Rate per Page (₹)</label>
            <input type="number" min="0" step="0.01" value={rate} onChange={(e) => setRate(e.target.value)} placeholder="18" />
          </div>}
          <div style={{ display: 'flex', gap: 6 }}>
            {editId && <button type="button" className="btn btn-outline" onClick={clear}>Cancel</button>}
            <button type="button" className="btn btn-primary" onClick={save}>
              {editId ? <Save size={15} /> : <Plus size={15} />}
              {editId ? 'Save' : 'Add'}
            </button>
          </div>
        </div>
        {error && <div style={{ color: '#dc2626', fontSize: '0.85rem', marginBottom: 10 }}>{error}</div>}

        <div className="table-wrap">
          <table className="plan-table">
            <thead>
              <tr><th>#</th><th>{itemLabel}</th>{showRate && <th className="num">Rate / Page</th>}<th></th></tr>
            </thead>
            <tbody>
              {clients.length === 0 ? (
                <tr><td colSpan={4} style={{ textAlign: 'center', padding: 20, color: 'var(--muted)' }}>Nothing added yet.</td></tr>
              ) : (
                clients.map((c, i) => (
                  <tr key={c.id} className={c.id === editId ? 'row-editing' : undefined}>
                    <td>{i + 1}</td>
                    <td className="cell-main">{c.name}</td>
                    {showRate && <td className="num">Rs {c.rate}/-</td>}
                    <td>
                      <div className="row-actions">
                        <button type="button" className="icon-btn edit" onClick={() => startEdit(c)} title="Edit"><Pencil size={14} /></button>
                        <button
                          type="button"
                          className="icon-btn del"
                          onClick={() => window.confirm(`Delete "${c.name}"?`) && onDelete(c.id)}
                          title="Delete"
                        >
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
    </div>
  );
}
