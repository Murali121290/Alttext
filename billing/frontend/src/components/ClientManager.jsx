import React, { useEffect, useState } from 'react';
import { X, Pencil, Trash2, Plus, Save, ArrowLeft } from 'lucide-react';
import ConfirmDialog from './ConfirmDialog';
import { loadConfig } from '../utils/fx';

const EMPTY = {
  name: '',
  currency: 'USD',
  symbol: '$',
  manual: { simple: '', medium: '', complex: '' },
  ai: { simple: '', medium: '', complex: '' },
  extras: [],
  notes: '',
  gstType: 'export',
  gstin: '',
  stateCode: '',
  address: '',
};

const newExtra = () => ({ id: '', name: '', amount: '', per: 'project' });

import { CURRENCY_SYMBOLS as SYMBOLS, symbolFor } from '../utils/currency';

const s = (v) => (v || v === 0 ? String(v) : '');
const n = (v) => Number(v) || 0;

function toForm(c) {
  return {
    name: c.name,
    currency: c.currency,
    symbol: symbolFor(c.currency, c.symbol),
    manual: { simple: s(c.rates.manual.simple), medium: s(c.rates.manual.medium), complex: s(c.rates.manual.complex) },
    ai: { simple: s(c.rates.ai.simple), medium: s(c.rates.ai.medium), complex: s(c.rates.ai.complex) },
    extras: (Array.isArray(c.extras) ? c.extras : []).map((x) => ({ ...x, amount: s(x.amount) })),
    notes: c.notes || '',
    gstType: c.gstType || (c.currency === 'INR' ? 'domestic' : 'export'),
    gstin: c.gstin || '',
    stateCode: c.stateCode || '',
    address: c.address || '',
  };
}

function fromForm(f, original) {
  const rates = (r) => ({ simple: n(r.simple), medium: n(r.medium), complex: n(r.complex) });
  const currency = f.currency.trim().toUpperCase();
  return {
    name: f.name.trim(),
    currency,
    symbol: SYMBOLS[currency] || f.symbol.trim() || currency,
    model: original?.model || 'complexity',
    rates: { manual: rates(f.manual), ai: rates(f.ai) },
    extras: f.extras
      .filter((x) => x.name.trim())
      .map((x) => ({ id: x.id, name: x.name.trim(), amount: n(x.amount), per: x.per })),
    notes: f.notes.trim(),
    gstType: f.gstType,
    gstin: f.gstin.trim().toUpperCase(),
    stateCode: f.stateCode.trim(),
    address: f.address.trim(),
  };
}

export default function ClientManager({ clients, onSave, onDelete, onClose }) {
  const [editing, setEditing] = useState(null); // null = list, 'new' or client object
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [pendingDelete, setPendingDelete] = useState(null);

  const openForm = (client) => {
    setEditing(client || 'new');
    setForm(client ? toForm(client) : EMPTY);
    setError('');
  };

  const [gstOn, setGstOn] = useState(false);
  useEffect(() => {
    loadConfig().then((c) => setGstOn(!!c?.invoice?.gstEnabled)).catch(() => {});
  }, []);
  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  const setRate = (mode, level, value) =>
    setForm((f) => ({ ...f, [mode]: { ...f[mode], [level]: value } }));
  const setExtra = (i, key, value) =>
    setForm((f) => ({ ...f, extras: f.extras.map((x, k) => (k === i ? { ...x, [key]: value } : x)) }));
  const addExtra = () => setForm((f) => ({ ...f, extras: [...f.extras, newExtra()] }));
  const removeExtra = (i) => setForm((f) => ({ ...f, extras: f.extras.filter((_, k) => k !== i) }));
  const copyManualToAi = () => setForm((f) => ({ ...f, ai: { ...f.manual } }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return setError('Client name is required.');
    setSaving(true);
    setError('');
    try {
      const original = editing === 'new' ? null : editing;
      await onSave(fromForm(form, original), original?.id);
      setEditing(null);
    } catch (err) {
      setError(err.message || 'Could not save client.');
    } finally {
      setSaving(false);
    }
  };

  const rateInputs = (mode) =>
    ['simple', 'medium', 'complex'].map((level) => (
      <div className="field" key={level}>
        <label style={{ textTransform: 'capitalize' }}>{level}</label>
        <input
          type="number"
          min="0"
          step="0.01"
          placeholder="0.00"
          value={form[mode][level]}
          onChange={(e) => setRate(mode, level, e.target.value)}
        />
      </div>
    ));

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal client-modal" onClick={(e) => e.stopPropagation()}>
        <div className="card-title">
          <span>
            {editing === null
              ? `Manage Clients (${clients.length})`
              : editing === 'new'
                ? 'Add New Client'
                : `Edit Client: ${editing.name}`}
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            {editing === null && (
              <button type="button" className="btn btn-primary" onClick={() => openForm(null)}>
                <Plus size={16} />
                Add Client
              </button>
            )}
            <button type="button" className="btn btn-outline" onClick={onClose} style={{ padding: '5px 10px' }}>
              <X size={16} />
            </button>
          </div>
        </div>

        {editing === null ? (
          <div className="table-wrap">
            <table className="rate-table">
              <thead>
                <tr>
                  <th rowSpan={2}>Client</th>
                  <th colSpan={3} className="grp manual">Manual</th>
                  <th colSpan={3} className="grp ai">AI generated</th>
                  <th rowSpan={2}>Extras</th>
                  <th rowSpan={2} className="sticky-actions"></th>
                </tr>
                <tr>
                  {['Simple', 'Medium', 'Complex', 'Simple', 'Medium', 'Complex'].map((l, i) => (
                    <th key={i} className={`num sub ${i === 3 ? 'split' : ''}`}>{l}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {clients.map((c) => {
                  const p = (v) => `${c.symbol}${(Number(v) || 0).toFixed(2)}`;
                  const same = ['simple', 'medium', 'complex'].every((k) => Number(c.rates.manual[k]) === Number(c.rates.ai[k]));
                  return (
                    <tr key={c.id}>
                      <td className="rate-client">
                        <div>
                          <strong>{c.name}</strong>
                          <span className="cur-chip">{c.currency}</span>
                        </div>
                      </td>
                      {['simple', 'medium', 'complex'].map((k) => (
                        <td key={`m${k}`} className="num">{p(c.rates.manual[k])}</td>
                      ))}
                      {same ? (
                        <td colSpan={3} className="split same">Same as manual</td>
                      ) : (
                        ['simple', 'medium', 'complex'].map((k, i) => (
                          <td key={`a${k}`} className={`num ${i === 0 ? 'split' : ''}`}>{p(c.rates.ai[k])}</td>
                        ))
                      )}
                      <td>
                        {c.extras?.length ? (
                          <div className="chips">
                            {c.extras.map((x) => (
                              <span key={x.id || x.name} className="chip">{x.name} {p(x.amount)}/{x.per}</span>
                            ))}
                          </div>
                        ) : (
                          <span className="cell-sub">–</span>
                        )}
                      </td>
                      <td className="sticky-actions">
                        <div className="row-actions">
                          <button type="button" className="icon-btn edit" title="Edit client" onClick={() => openForm(c)}>
                            <Pencil size={14} />
                          </button>
                          <button type="button" className="icon-btn del" title="Delete client" onClick={() => setPendingDelete(c)}>
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            <div className="grid-3" style={{ marginBottom: 14 }}>
              <div className="field">
                <label>Client Name *</label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => set('name', e.target.value)}
                  placeholder="e.g. HK"
                  autoFocus
                />
              </div>
              <div className="field">
                <label>Currency</label>
                <select
                  value={SYMBOLS[form.currency] ? form.currency : 'OTHER'}
                  onChange={(e) => {
                    const cur = e.target.value;
                    if (cur === 'OTHER') return setForm((f) => ({ ...f, currency: '', symbol: '' }));
                    setForm((f) => ({ ...f, currency: cur, symbol: SYMBOLS[cur], gstType: cur === 'INR' ? 'domestic' : 'export' }));
                  }}
                >
                  {Object.keys(SYMBOLS).map((c) => (
                    <option key={c} value={c}>{c} ({SYMBOLS[c]})</option>
                  ))}
                  <option value="OTHER">Other…</option>
                </select>
                {!SYMBOLS[form.currency] && (
                  <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                    <input
                      type="text"
                      placeholder="Code (e.g. AUD)"
                      value={form.currency}
                      onChange={(e) => {
                        const cur = e.target.value.toUpperCase();
                        setForm((f) => ({ ...f, currency: cur, symbol: SYMBOLS[cur] || f.symbol }));
                      }}
                    />
                    <input
                      type="text"
                      placeholder="Symbol"
                      value={form.symbol}
                      onChange={(e) => set('symbol', e.target.value)}
                      style={{ width: 80 }}
                    />
                  </div>
                )}
              </div>
              <div className="field">
                <label>Notes (shown on the job form)</label>
                <input
                  type="text"
                  value={form.notes}
                  onChange={(e) => set('notes', e.target.value)}
                  placeholder="e.g. Simple $2.00, Moderate $3.50"
                />
              </div>
            </div>

            {gstOn && (
            <div className="complexity-box" style={{ marginBottom: 12 }}>
              <div className="complexity-header">
                <span>GST on invoice</span>
              </div>
              <div className="grid-3">
                <div className="field">
                  <label>GST type</label>
                  <select value={form.gstType} onChange={(e) => set('gstType', e.target.value)}>
                    <option value="export">Export – 0% (under LUT)</option>
                    <option value="domestic">India – GST added</option>
                  </select>
                </div>
                {form.gstType === 'domestic' && (
                  <>
                    <div className="field">
                      <label>Client GSTIN</label>
                      <input
                        type="text"
                        value={form.gstin}
                        maxLength={15}
                        placeholder="15 characters"
                        onChange={(e) => {
                          const v = e.target.value.toUpperCase();
                          setForm((f) => ({ ...f, gstin: v, stateCode: /^\d{2}/.test(v) ? v.slice(0, 2) : f.stateCode }));
                        }}
                      />
                    </div>
                    <div className="field">
                      <label>Client state code</label>
                      <input
                        type="text"
                        value={form.stateCode}
                        maxLength={2}
                        placeholder="e.g. 33 (Tamil Nadu)"
                        onChange={(e) => set('stateCode', e.target.value.replace(/\D/g, ''))}
                      />
                    </div>
                  </>
                )}
              </div>
              <div className="field" style={{ marginTop: 8 }}>
                <label>Client billing address (printed on invoice, optional)</label>
                <textarea rows={2} value={form.address} onChange={(e) => set('address', e.target.value)} />
              </div>
            </div>
            )}

            <div className="complexity-box" style={{ marginBottom: 12 }}>
              <div className="complexity-header">
                <span>Manual (Writer) rates per image ({form.symbol})</span>
              </div>
              <div className="grid-3">{rateInputs('manual')}</div>
            </div>

            <div className="complexity-box" style={{ marginBottom: 12 }}>
              <div className="complexity-header">
                <span>AI Generated rates per image ({form.symbol})</span>
                <button type="button" className="btn btn-outline" style={{ padding: '3px 10px', fontSize: '0.78rem' }} onClick={copyManualToAi}>
                  Same as Manual
                </button>
              </div>
              <div className="grid-3">{rateInputs('ai')}</div>
            </div>

            <div className="complexity-box" style={{ marginBottom: 14 }}>
              <div className="complexity-header">
                <span>Optional extras (shown as checkboxes on the job form)</span>
                <button type="button" className="btn btn-outline" style={{ padding: '3px 10px', fontSize: '0.78rem' }} onClick={addExtra}>
                  <Plus size={14} />
                  Add Extra
                </button>
              </div>
              {form.extras.length === 0 ? (
                <div style={{ color: 'var(--muted)', fontSize: '0.85rem' }}>No extras for this client.</div>
              ) : (
                form.extras.map((x, i) => (
                  <div key={i} style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr auto', gap: 10, alignItems: 'end', marginBottom: 8 }}>
                    <div className="field">
                      {i === 0 && <label>Name</label>}
                      <input type="text" placeholder="e.g. Alt Text Analysis" value={x.name} onChange={(e) => setExtra(i, 'name', e.target.value)} />
                    </div>
                    <div className="field">
                      {i === 0 && <label>Amount ({form.symbol})</label>}
                      <input type="number" min="0" step="0.01" placeholder="0.00" value={x.amount} onChange={(e) => setExtra(i, 'amount', e.target.value)} />
                    </div>
                    <div className="field">
                      {i === 0 && <label>Charged</label>}
                      <select value={x.per} onChange={(e) => setExtra(i, 'per', e.target.value)}>
                        <option value="project">Per project</option>
                        <option value="image">Per image</option>
                      </select>
                    </div>
                    <button type="button" className="btn btn-danger-ghost" title="Remove extra" onClick={() => removeExtra(i)}>
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))
              )}
            </div>

            {error && (
              <div style={{ color: 'var(--danger)', marginBottom: 12, fontSize: '0.88rem' }}>{error}</div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button type="button" className="btn btn-outline" onClick={() => setEditing(null)}>
                <ArrowLeft size={16} />
                Back
              </button>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                <Save size={16} />
                {saving ? 'Saving…' : editing === 'new' ? 'Add Client' : 'Save Changes'}
              </button>
            </div>
          </form>
        )}
      </div>

      {pendingDelete && (
        <div onClick={(e) => e.stopPropagation()}>
          <ConfirmDialog
            title="Delete this client?"
            message={`"${pendingDelete.name}" will be removed from the client list. Jobs already saved for this client are not changed.`}
            onCancel={() => setPendingDelete(null)}
            onConfirm={async () => {
              const c = pendingDelete;
              setPendingDelete(null);
              await onDelete(c.id);
            }}
          />
        </div>
      )}
    </div>
  );
}
