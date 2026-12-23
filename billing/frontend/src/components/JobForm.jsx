import React, { useState, useMemo, useEffect } from 'react';
import { Calculator, PlusCircle, Save, X, Pencil, Check } from 'lucide-react';
import { calculateJobBilling, natureFlags, natureFrom } from '../utils/calculator';
import { useFxRate } from '../utils/fx';
import { symbolFor } from '../utils/currency';

const today = () => new Date().toISOString().slice(0, 10);
const str = (n) => (n ? String(n) : '');

export default function JobForm({ clients, service = 'alttext', onAddJob, onUpdateJob, editingJob, onCancelEdit }) {
  const [clientId, setClientId] = useState(clients[0]?.id || '');
  const [jobId, setJobId] = useState('');
  const [receivedDate, setReceivedDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [dispatchDate, setDispatchDate] = useState('');
  const [writingNature, setWritingNature] = useState('manual');
  const [writer, setWriter] = useState('');
  const [qcName, setQcName] = useState('');
  const [simpleCount, setSimpleCount] = useState('');
  const [mediumCount, setMediumCount] = useState('');
  const [complexCount, setComplexCount] = useState('');
  const [costSpent, setCostSpent] = useState('');
  const [selectedExtras, setSelectedExtras] = useState([]);
  const toggleExtra = (id, on) =>
    setSelectedExtras((prev) => (on ? [...prev, id] : prev.filter((x) => x !== id)));
  const { manual: isManual, ai: isAi } = natureFlags(writingNature);
  // Manual and AI Generated are mutually exclusive: choosing one flips the other.
  const setManual = (v) => setWritingNature(natureFrom(v, !v));
  const setAi = (v) => setWritingNature(natureFrom(!v, v));

  useEffect(() => {
    if (!editingJob) return;
    const j = editingJob;
    setClientId(j.clientId);
    setJobId(j.jobId);
    setReceivedDate(j.receivedDate || '');
    setDispatchDate(j.dispatchDate || '');
    setManualRate(
      Number(j.fxRate) > 0 && j.currency
        ? { value: String(j.fxRate), currency: j.currency, note: j.fxSource === 'manual' ? 'Saved · Manual' : 'Saved' }
        : { value: '', currency: '', note: '' }
    );
    setWritingNature(j.writingNature || 'manual');
    setWriter(j.writer || '');
    setQcName(j.qcName || '');
    setSimpleCount(str(j.simpleCount));
    setMediumCount(str(j.mediumCount));
    setComplexCount(str(j.complexCount));
    setCostSpent(str(j.costSpent));
    setSelectedExtras(j.selectedExtras || []);
  }, [editingJob]);

  // Clients load from the server after first render; keep the selection valid.
  useEffect(() => {
    if (clients.length && !clients.some((c) => c.id === clientId)) {
      setClientId(clients[0].id);
    }
  }, [clients, clientId]);

  const resetForm = () => {
    setJobId('');
    setReceivedDate(today());
    setDispatchDate('');
    setManualRate({ value: '', currency: '', note: '' });
    setRateDraft(null);
    setWritingNature('manual');
    setWriter('');
    setQcName('');
    setSimpleCount('');
    setMediumCount('');
    setComplexCount('');
    setCostSpent('');
    setSelectedExtras([]);
  };

  const selectedClient = useMemo(
    () => clients.find((c) => c.id === clientId) || clients[0],
    [clients, clientId]
  );

  const calc = useMemo(
    () =>
      calculateJobBilling({
        client: selectedClient,
        writingNature,
        simpleCount,
        mediumCount,
        complexCount,
        costSpent,
        selectedExtras,
      }),
    [
      selectedClient,
      writingNature,
      simpleCount,
      mediumCount,
      complexCount,
      costSpent,
      selectedExtras,
    ]
  );

  // Live conversion of the total into the home currency (any client currency).
  const fx = useFxRate(calc.currency);
  // Editable rate: blank = use the live rate. The typed value only applies to the
  // currency it was typed for, so switching client never carries a wrong rate over.
  const [manualRate, setManualRate] = useState({ value: '', currency: '', note: '' });
  const home = fx.home || 'INR';
  const manualOn = manualRate.value !== '' && manualRate.currency === calc.currency && Number(manualRate.value) > 0;
  const effRate = manualOn ? Number(manualRate.value) : fx.rate;
  const rateLabel = manualOn ? manualRate.note || 'Manual' : fx.rate ? 'Live' : '';
  const [rateDraft, setRateDraft] = useState(null); // null = not editing the rate
  useEffect(() => setRateDraft(null), [calc.currency]);
  const applyRate = () => {
    if (Number(rateDraft) > 0) {
      setManualRate({
        value: String(rateDraft),
        currency: calc.currency,
        note: 'Manual',
        at: new Date().toISOString(), // when the rate was set
        live: fx.rate || 0, // market rate at that moment, for the audit trail
      });
    }
    setRateDraft(null);
  };
  const fmt = (v) => v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!jobId.trim() || !selectedClient || !dispatchDate) return;

    const job = {
      id: editingJob
        ? editingJob.id
        : (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `job_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`),
      jobId: jobId.trim(),
      clientId: selectedClient.id,
      clientName: selectedClient.name,
      receivedDate,
      dispatchDate,
      writingNature,
      writer: writer.trim(),
      qcName: qcName.trim(),
      simpleCount: Number(simpleCount) || 0,
      simplePrice: calc.simplePrice,
      mediumCount: Number(mediumCount) || 0,
      mediumPrice: calc.mediumPrice,
      complexCount: Number(complexCount) || 0,
      complexPrice: calc.complexPrice,
      extrasPrice: calc.extrasPrice,
      totalPrice: calc.totalPrice,
      costSpent: Number(costSpent) || 0,
      utilisation: calc.utilisation,
      symbol: calc.symbol,
      currency: calc.currency,
      // Live rate at save time, so exports keep the same home-currency figures.
      fxRate: effRate || (calc.currency === home ? 1 : 0),
      fxHome: home,
      ...(manualOn && manualRate.note.startsWith('Saved') && editingJob
        ? // Rate untouched while editing: keep its original audit trail.
          { fxDate: editingJob.fxDate || '', fxSource: editingJob.fxSource || '', fxLiveRate: editingJob.fxLiveRate || 0 }
        : manualOn
          ? { fxDate: manualRate.at || new Date().toISOString(), fxSource: 'manual', fxLiveRate: manualRate.live || 0 }
          : fx.rate
            ? { fxDate: fx.updated?.toISOString() || '', fxSource: 'live', fxLiveRate: fx.rate }
            : { fxDate: '', fxSource: calc.currency === home ? 'same' : '', fxLiveRate: 0 }),
      // Keep only extras this client actually offers.
      selectedExtras: selectedExtras.filter((id) =>
        (selectedClient.extras || []).some((x) => x.id === id)
      ),
    };
    // Total in the home currency (INR), stored so reports and the sheet use the saved rate.
    job.homeTotal = job.fxRate ? Math.round(job.totalPrice * job.fxRate * 100) / 100 : 0;

    if (editingJob) {
      onUpdateJob(job);
    } else {
      onAddJob(job);
    }
    resetForm();
  };

  const handleCancel = () => {
    resetForm();
    onCancelEdit();
  };

  return (
    <form
      className="card"
      onSubmit={handleSubmit}
      style={editingJob ? { outline: '2px solid #f59e0b' } : undefined}
    >
      <div className="card-title">
        <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Calculator size={18} color="#d97706" />
          {editingJob ? `Editing Job: ${editingJob.jobId}` : service === 'index' ? 'New Index Job Entry' : 'New Alt-Text Job Entry'}
        </span>
        {selectedClient?.notes && (
          <span className="badge">{selectedClient.notes}</span>
        )}
      </div>

      <div className="grid-4" style={{ marginBottom: 14 }}>
        <div className="field">
          <label>Client *</label>
          <select
            value={clientId}
            onChange={(e) => setClientId(e.target.value)}
          >
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.currency})
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label>Job ID *</label>
          <input
            type="text"
            placeholder="e.g. Armstrong_154789"
            value={jobId}
            onChange={(e) => setJobId(e.target.value)}
            required
          />
        </div>

        <div className="field">
          <label>Received Date</label>
          <input
            type="date"
            value={receivedDate}
            onChange={(e) => setReceivedDate(e.target.value)}
          />
        </div>

        <div className="field">
          <label>Dispatch Date *</label>
          <input
            type="date"
            value={dispatchDate}
            min={receivedDate || undefined}
            onChange={(e) => setDispatchDate(e.target.value)}
            required
            title="Dispatch date is required and can't be before the received date"
          />
        </div>
      </div>

      <div className="grid-4" style={{ marginBottom: 16 }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <div className="field">
            <label>Manual</label>
            <div className="toggle-group">
              <button
                type="button"
                className={`toggle-btn ${isManual ? 'active' : ''}`}
                onClick={() => setManual(true)}
              >
                Yes
              </button>
              <button
                type="button"
                className={`toggle-btn ${!isManual ? 'active' : ''}`}
                onClick={() => setManual(false)}
              >
                No
              </button>
            </div>
          </div>
          <div className="field">
            <label>AI Generated</label>
            <div className="toggle-group">
              <button
                type="button"
                className={`toggle-btn ${isAi ? 'active' : ''}`}
                onClick={() => setAi(true)}
              >
                Yes
              </button>
              <button
                type="button"
                className={`toggle-btn ${!isAi ? 'active' : ''}`}
                onClick={() => setAi(false)}
              >
                No
              </button>
            </div>
          </div>
        </div>

        <div className="field">
          <label>Writer</label>
          <input
            type="text"
            placeholder="Writer name"
            value={writer}
            onChange={(e) => setWriter(e.target.value)}
          />
        </div>

        <div className="field">
          <label>QC Name</label>
          <input
            type="text"
            placeholder="QC name"
            value={qcName}
            onChange={(e) => setQcName(e.target.value)}
          />
        </div>

        <div className="field">
          <label>Cost Spent ({calc.currency})</label>
          <input
            type="number"
            min="0"
            step="0.01"
            placeholder="0.00"
            value={costSpent}
            onChange={(e) => setCostSpent(e.target.value)}
          />
        </div>
      </div>

      {selectedClient?.extras?.length > 0 && (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 20,
            marginBottom: 14,
            padding: '10px 14px',
            background: '#f8fafc',
            borderRadius: 8,
            border: '1px solid var(--border)',
            fontSize: '0.85rem',
          }}
        >
          {selectedClient.extras.map((x) => (
            <label key={x.id} style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={selectedExtras.includes(x.id)}
                onChange={(e) => toggleExtra(x.id, e.target.checked)}
              />
              Include {x.name} (+{calc.symbol}{Number(x.amount).toFixed(2)}/{x.per})
            </label>
          ))}
        </div>
      )}

      <div className="grid-3">
        <div className="complexity-box">
          <div className="complexity-header">
            <span>Simple</span>
            <span className="rate-pill">
              Rate: {calc.symbol}{calc.unitRates.simple.toFixed(2)}
            </span>
          </div>
          <div className="field">
            <input
              type="number"
              min="0"
              placeholder="Enter count (e.g. 2)"
              value={simpleCount}
              onChange={(e) => setSimpleCount(e.target.value)}
            />
          </div>
          <div className="price-preview">
            <span>Calculated Price</span>
            <strong>{calc.symbol}{calc.simplePrice.toFixed(2)}</strong>
          </div>
        </div>

        <div className="complexity-box">
          <div className="complexity-header">
            <span>Medium / Moderate</span>
            <span className="rate-pill">
              Rate: {calc.symbol}{calc.unitRates.medium.toFixed(2)}
            </span>
          </div>
          <div className="field">
            <input
              type="number"
              min="0"
              placeholder="Enter count"
              value={mediumCount}
              onChange={(e) => setMediumCount(e.target.value)}
            />
          </div>
          <div className="price-preview">
            <span>Calculated Price</span>
            <strong>{calc.symbol}{calc.mediumPrice.toFixed(2)}</strong>
          </div>
        </div>

        <div className="complexity-box">
          <div className="complexity-header">
            <span>Complex</span>
            <span className="rate-pill">
              Rate: {calc.symbol}{calc.unitRates.complex.toFixed(2)}
            </span>
          </div>
          <div className="field">
            <input
              type="number"
              min="0"
              placeholder="Enter count"
              value={complexCount}
              onChange={(e) => setComplexCount(e.target.value)}
            />
          </div>
          <div className="price-preview">
            <span>Calculated Price</span>
            <strong>{calc.symbol}{calc.complexPrice.toFixed(2)}</strong>
          </div>
        </div>
      </div>

      <div className="summary-bar">
        <div className="sum-grid">
          <div className="sum-card sum-primary">
            <label>Total billing ({calc.currency})</label>
            <strong>{calc.symbol}{fmt(calc.totalPrice)}</strong>
            <small>
              {calc.extrasPrice > 0 ? `Includes ${calc.symbol}${fmt(calc.extrasPrice)} extras` : 'Before conversion'}
            </small>
          </div>
          {calc.currency !== home && (
            <div className="sum-card sum-inr">
              <label>In {home}</label>
              {effRate ? (
                (() => {
                  const sym = symbolFor(home);
                  const total = calc.totalPrice * effRate;
                  const cost = (Number(costSpent) || 0) * effRate;
                  const net = total - cost;
                  return (
                    <table className="fx-table">
                      <tbody>
                        <tr>
                          <td>Total Billing</td>
                          <td>{sym}{fmt(total)}</td>
                        </tr>
                        <tr>
                          <td>Cost Spent</td>
                          <td>− {sym}{fmt(cost)}</td>
                        </tr>
                        <tr className="fx-net">
                          <td>Net Amount</td>
                          <td style={{ color: net < 0 ? 'var(--danger)' : undefined }}>
                            {net < 0 ? '−' : ''}{sym}{fmt(Math.abs(net))}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  );
                })()
              ) : (
                <div className="fx-missing">
                  Live rate unavailable{fx.error ? ` (${fx.error})` : ''}. Type the rate below.
                </div>
              )}
            </div>
          )}
          {calc.currency !== home && (
            <div className="sum-card">
              <label>Exchange rate</label>
              <div className="fx-rate-row">
                <span>1 {calc.currency} =</span>
                {rateDraft !== null || !effRate ? (
                  <>
                    <input
                      type="number"
                      min="0"
                      step="0.0001"
                      className="fx-rate-input"
                      value={rateDraft ?? ''}
                      placeholder="rate"
                      autoFocus
                      onChange={(e) => setRateDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          applyRate();
                        }
                        if (e.key === 'Escape') setRateDraft(null);
                      }}
                    />
                    <span>{home}</span>
                    <button type="button" className="fx-icon ok" onClick={applyRate} title="Use this rate">
                      <Check size={13} />
                    </button>
                    {effRate && (
                      <button type="button" className="fx-icon" onClick={() => setRateDraft(null)} title="Cancel">
                        <X size={13} />
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    <strong className="fx-rate-text">{effRate.toFixed(2)}</strong>
                    <span>{home}</span>
                    {rateLabel && <span className={`fx-tag ${manualOn ? 'manual' : ''}`}>{rateLabel}</span>}
                    <button
                      type="button"
                      className="fx-icon"
                      onClick={() => setRateDraft(String(Math.round(effRate * 10000) / 10000))}
                      title="Edit the rate (if the live rate is wrong)"
                    >
                      <Pencil size={12} />
                    </button>
                    {manualOn && fx.rate && (
                      <button
                        type="button"
                        className="fx-reset"
                        onClick={() => setManualRate({ value: '', currency: '', note: '' })}
                        title={`Use the live rate (${fx.rate.toFixed(2)})`}
                      >
                        Use live
                      </button>
                    )}
                  </>
                )}
              </div>
              {!manualOn && fx.rate && (
                <span>
                  Updated{' '}
                  {fx.updated?.toLocaleString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                </span>
              )}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', gap: 10 }}>
          {editingJob && (
            <button type="button" className="btn btn-outline" onClick={handleCancel}>
              <X size={16} />
              Cancel
            </button>
          )}
          <button type="submit" className="btn btn-primary">
            {editingJob ? <Save size={16} /> : <PlusCircle size={16} />}
            {editingJob ? 'Save Changes' : 'Add to Planning Sheet'}
          </button>
        </div>
      </div>
    </form>
  );
}
