import React, { useState, useEffect } from 'react';
import { Calculator, PlusCircle, Save, X } from 'lucide-react';
import { STAGES, WORK_STATUSES, STATUSES } from '../utils/indexers';

const today = () => new Date().toISOString().slice(0, 10);
const rs = (v) => `₹${(Number(v) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const OTHER = '__other__';
const TYPED = '__typed__';

const EMPTY = {
  jobId: '',
  clientId: '',
  pages: '',
  stage: STAGES[0],
  receivedDate: today(),
  dueDate: '',
  indexer: '',
  indexerRate: '',
  workStatus: WORK_STATUSES[0],
  dispatchDate: '',
  status: STATUSES[0],
  pe: '',
};

export default function IndexJobForm({ clients, indexers = [], jobs = [], onAddJob, onUpdateJob, editingJob, onCancelEdit }) {
  const [f, setF] = useState({ ...EMPTY, clientId: clients[0]?.id || '' });
  const [error, setError] = useState('');
  const [filledFrom, setFilledFrom] = useState('');
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }));

  useEffect(() => {
    if (!f.clientId && clients[0] && !editingJob) set('clientId', clients[0].id);
  }, [clients]);

  const norm = (s) => String(s || '').trim().toLowerCase();

  // Client + Indexer chosen: fill Title Code, Pages, Stage and PE from the latest
  // entry for that pair (jobs come sorted newest first).
  const fillFromPair = (clientId, indexer) => {
    if (editingJob || !clientId || !norm(indexer)) return false;
    const prev = jobs.find((j) => j.clientId === clientId && norm(j.indexer) === norm(indexer));
    if (!prev) return false;
    setF((p) => ({
      ...p,
      jobId: prev.jobId || p.jobId,
      pages: prev.pages ? String(prev.pages) : p.pages,
      stage: prev.stage || p.stage,
      pe: prev.pe || p.pe,
      indexerRate: prev.indexerRate ? String(prev.indexerRate) : p.indexerRate,
    }));
    setFilledFrom(`Filled from ${prev.jobId} (${prev.stage || '-'}). Change anything that's different.`);
    return true;
  };

  // Picking an indexer from the list fills in their rate per page.
  const setIndexer = (name) => {
    const ix = indexers.find((x) => norm(x.name) === norm(name));
    setF((p) => ({ ...p, indexer: name, indexerRate: ix ? String(ix.rate ?? '') : p.indexerRate }));
    if (ix || jobs.some((j) => norm(j.indexer) === norm(name))) fillFromPair(f.clientId, name);
  };

  // Indexer dropdown: 'list' = only indexers who have worked for this client,
  // 'all' = every indexer (after choosing "+ Other indexer…").
  const [indexerMode, setIndexerMode] = useState('list');
  const isListed = (name) => indexers.some((i) => norm(i.name) === norm(name));
  const clientName = clients.find((c) => c.id === f.clientId)?.name || 'this client';
  const clientIndexers = [];
  for (const j of jobs) {
    if (j.clientId !== f.clientId || !norm(j.indexer)) continue;
    if (clientIndexers.some((x) => norm(x.name) === norm(j.indexer))) continue;
    const listed = indexers.find((i) => norm(i.name) === norm(j.indexer));
    clientIndexers.push({ name: listed?.name || j.indexer.trim(), rate: listed?.rate ?? j.indexerRate ?? 0 });
  }
  // A client with no history yet: go straight to the full list.
  useEffect(() => {
    setIndexerMode(clientIndexers.length || editingJob ? 'list' : 'all');
  }, [f.clientId, jobs.length]);

  const setClient = (id) => {
    setF((p) => ({ ...p, clientId: id, indexer: '' }));
    setFilledFrom('');
  };

  // Title suggestions: the selected client's titles (and indexer's, if chosen), newest first.
  const clientTitles = [
    ...new Set(
      jobs
        .filter((j) => j.clientId === f.clientId && (!norm(f.indexer) || norm(j.indexer) === norm(f.indexer)))
        .map((j) => j.jobId)
        .filter(Boolean)
    ),
  ];

  // Runs as soon as the typed/picked code matches an earlier entry: no need to leave the field.
  const onTitleChange = (value) => {
    set('jobId', value);
    fillFromTitle(value);
  };

  const fillFromTitle = (value = f.jobId) => {
    if (editingJob) return;
    const code = value.trim().toLowerCase();
    if (!code) return setFilledFrom('');
    const same = (j) => (j.jobId || '').trim().toLowerCase() === code;
    // Prefer an entry for the selected client, else any client.
    const prev = jobs.find((j) => same(j) && j.clientId === f.clientId) || jobs.find(same);
    if (!prev) return setFilledFrom('');
    setF((p) => ({
      ...p,
      clientId: clients.some((c) => c.id === prev.clientId) ? prev.clientId : p.clientId,
      pages: prev.pages ? String(prev.pages) : p.pages,
      indexer: prev.indexer || p.indexer,
      indexerRate: prev.indexerRate ? String(prev.indexerRate) : p.indexerRate,
      pe: prev.pe || p.pe,
    }));
    setFilledFrom(`Filled from earlier entry (${prev.stage || 'previous stage'}). Check Stage and dates.`);
  };

  useEffect(() => {
    if (!editingJob) return;
    const j = editingJob;
    setF({
      jobId: j.jobId || '',
      clientId: j.clientId || '',
      pages: j.pages ? String(j.pages) : '',
      stage: j.stage || STAGES[0],
      receivedDate: j.receivedDate || '',
      dueDate: j.dueDate || '',
      indexer: j.indexer || '',
      indexerRate: j.indexerRate ? String(j.indexerRate) : '',
      workStatus: j.workStatus || WORK_STATUSES[0],
      dispatchDate: j.dispatchDate || '',
      status: j.status || STATUSES[0],
      pe: j.pe || '',
    });
    setError('');
  }, [editingJob]);


  const pages = Math.max(0, parseInt(f.pages, 10) || 0);
  const rate = Math.max(0, Number(f.indexerRate) || 0);
  const amount = Math.round(pages * rate * 100) / 100;

  const reset = () => {
    setF({ ...EMPTY, clientId: clients[0]?.id || '' });
    setFilledFrom('');
  };

  const submit = (e) => {
    e.preventDefault();
    const client = clients.find((c) => c.id === f.clientId);
    if (!f.jobId.trim()) return setError('Title Code is required.');
    if (!client) return setError('Choose a client.');
    if (!f.dispatchDate) return setError('Dispatched Date is required.');
    if (f.receivedDate && f.dispatchDate < f.receivedDate) return setError("Dispatched Date can't be before In Date.");
    setError('');
    const job = {
      ...(editingJob || {}),
      id: editingJob ? editingJob.id : `idx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      service: 'index',
      jobId: f.jobId.trim(),
      clientId: client.id,
      clientName: client.name,
      pages,
      stage: f.stage,
      receivedDate: f.receivedDate,
      dueDate: f.dueDate,
      indexer: f.indexer.trim(),
      indexerRate: rate,
      workStatus: f.workStatus,
      dispatchDate: f.dispatchDate,
      status: f.status,
      pe: f.pe.trim(),
      // Amount = pages × indexer rate (INR).
      costSpent: amount,
      totalPrice: 0,
      currency: 'INR',
      symbol: '₹',
      fxRate: 1,
      fxHome: 'INR',
      homeTotal: 0,
      writingNature: 'manual',
    };
    if (editingJob) onUpdateJob(job);
    else {
      onAddJob(job);
      reset();
    }
  };

  return (
    <form className="card" onSubmit={submit} style={{ marginBottom: 20 }}>
      <div className="card-title">
        <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Calculator size={18} color="#d97706" />
          {editingJob ? `Editing Job: ${editingJob.jobId}` : 'New Index Job Entry'}
        </span>
      </div>

      <div className="grid-4" style={{ marginBottom: 16 }}>
        <div className="field">
          <label>Client *</label>
          <select value={f.clientId} onChange={(e) => setClient(e.target.value)}>
            {clients.length === 0 && <option value="">No index clients – add them in Manage Clients</option>}
            {clients.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label>Indexer</label>
          {indexerMode === 'list' ? (
            <select
              value={f.indexer}
              onChange={(e) => {
                const v = e.target.value;
                if (v === OTHER) {
                  setIndexerMode('all');
                  setIndexer('');
                } else setIndexer(v);
              }}
            >
              <option value="">
                {clientIndexers.length ? `Select indexer (${clientIndexers.length} for ${clientName})` : `No indexer yet for ${clientName}`}
              </option>
              {clientIndexers.map((i) => (
                <option key={i.name} value={i.name}>{i.rate ? `${i.name} — Rs ${i.rate}/-` : i.name}</option>
              ))}
              <option value={OTHER}>+ Other indexer…</option>
            </select>
          ) : (
            <div style={{ display: 'flex', gap: 6 }}>
              <select value={isListed(f.indexer) ? f.indexer : f.indexer ? TYPED : ''} onChange={(e) => {
                const v = e.target.value;
                if (v === TYPED) setIndexer(' ');
                else setIndexer(v);
              }} style={{ flex: 1 }}>
                <option value="">All indexers…</option>
                {indexers.map((i) => (
                  <option key={i.id} value={i.name}>{`${i.name} — Rs ${i.rate}/-`}</option>
                ))}
                <option value={TYPED}>In-house (type name)</option>
              </select>
              <button type="button" className="btn btn-outline" title="Back to this client's indexers"
                onClick={() => { setIndexerMode('list'); setIndexer(''); }}>
                <X size={14} />
              </button>
            </div>
          )}
          {indexerMode === 'all' && f.indexer !== '' && !isListed(f.indexer) && (
            <input type="text" placeholder="In-house indexer name" value={f.indexer.trimStart()}
              onChange={(e) => setIndexer(e.target.value || ' ')} style={{ marginTop: 6 }} autoFocus />
          )}
        </div>
        <div className="field">
          <label>Title Code *</label>
          <input
            type="text"
            list="index-title-list"
            placeholder={clientTitles.length ? 'Pick a title or type a new one' : 'e.g. Carla_190165'}
            value={f.jobId}
            onChange={(e) => onTitleChange(e.target.value)}
          />
          <datalist id="index-title-list">
            {clientTitles.map((t) => <option key={t} value={t} />)}
          </datalist>
          {filledFrom && <span className="cell-sub" style={{ color: '#b45309' }}>{filledFrom}</span>}
        </div>
        <div className="field">
          <label>Pages</label>
          <input type="number" min="0" placeholder="e.g. 200" value={f.pages} onChange={(e) => set('pages', e.target.value)} />
        </div>
      </div>

      <div className="grid-4" style={{ marginBottom: 16 }}>
        <div className="field">
          <label>Stage</label>
          <select value={f.stage} onChange={(e) => set('stage', e.target.value)}>
            {STAGES.map((s) => <option key={s}>{s}</option>)}
          </select>
        </div>
        <div className="field">
          <label>In Date</label>
          <input type="date" value={f.receivedDate} onChange={(e) => set('receivedDate', e.target.value)} />
        </div>
        <div className="field">
          <label>Due Date</label>
          <input type="date" value={f.dueDate} onChange={(e) => set('dueDate', e.target.value)} />
        </div>
        <div className="field">
          <label>Rate per Page (₹)</label>
          <input type="number" min="0" step="0.01" placeholder="0" value={f.indexerRate} onChange={(e) => set('indexerRate', e.target.value)} />
        </div>
      </div>

      <div className="grid-4" style={{ marginBottom: 16 }}>
        <div className="field">
          <label>Work Progress Status</label>
          <select value={f.workStatus} onChange={(e) => set('workStatus', e.target.value)}>
            {WORK_STATUSES.map((s) => <option key={s}>{s}</option>)}
          </select>
        </div>
        <div className="field">
          <label>Dispatched Date *</label>
          <input type="date" value={f.dispatchDate} onChange={(e) => set('dispatchDate', e.target.value)} />
        </div>
        <div className="field">
          <label>Status</label>
          <select value={f.status} onChange={(e) => set('status', e.target.value)}>
            {STATUSES.map((s) => <option key={s}>{s}</option>)}
          </select>
        </div>
        <div className="field">
          <label>PE</label>
          <input type="text" placeholder="PE name" value={f.pe} onChange={(e) => set('pe', e.target.value)} />
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 16, justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <div>
          <div className="cell-sub">Amount ({pages} pages × ₹{rate})</div>
          <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#15803d' }}>{rs(amount)}</div>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          {error && <span style={{ color: '#dc2626', fontSize: '0.85rem' }}>{error}</span>}
          {editingJob && (
            <button type="button" className="btn btn-outline" onClick={onCancelEdit}>
              <X size={16} /> Cancel
            </button>
          )}
          <button type="submit" className="btn btn-primary">
            {editingJob ? <Save size={16} /> : <PlusCircle size={16} />}
            {editingJob ? 'Save Changes' : 'Add to Index Sheet'}
          </button>
        </div>
      </div>
    </form>
  );
}
