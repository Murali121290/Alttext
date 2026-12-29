import React, { useState, useEffect } from 'react';
import { FileSpreadsheet, Users, Receipt, ClipboardList, BarChart3, Image, ListOrdered, UserCog } from 'lucide-react';
import JobForm from './components/JobForm';
import PlanningTable from './components/PlanningTable';
import RateCardModal from './components/RateCardModal';
import ConfirmDialog from './components/ConfirmDialog';
import ClientManager from './components/ClientManager';
import Dashboard from './components/Dashboard';
import IndexJobForm from './components/IndexJobForm';
import IndexTable from './components/IndexTable';
import IndexReport from './components/IndexReport';
import IndexClientManager from './components/IndexClientManager';
import { normalizeClient, symbolFor } from './utils/currency';

export default function App() {
  const [jobs, setJobs] = useState([]);
  const [clients, setClients] = useState([]);
  const [showRates, setShowRates] = useState(false);
  const [showClients, setShowClients] = useState(false);
  const [view, setView] = useState(new URLSearchParams(window.location.search).get('view') === 'reports' ? 'reports' : 'planning');
  // Sub-tab inside Planning / Billing Reports: 'alttext' or 'index'.
  const [service, setService] = useState(new URLSearchParams(window.location.search).get('service') === 'index' ? 'index' : 'alttext');
  const [editingJob, setEditingJob] = useState(null);
  const [pendingDelete, setPendingDelete] = useState(null);

  const loadClients = () =>
    fetch('/billing/api/clients')
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => setClients(data.map(normalizeClient)))
      .catch(() => {});

  const handleSaveClient = async (client, id) => {
    const res = await fetch(id ? `/billing/api/clients/${id}` : '/billing/api/clients', {
      method: id ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(client),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || 'Could not save client.');
    await loadClients();
  };

  const handleDeleteClient = async (id) => {
    await fetch(`/billing/api/clients/${id}`, { method: 'DELETE' });
    await loadClients();
  };

  // Index tab lists, both stored in the database:
  //   clients  = publishers (BEP, Aspen, ...)
  //   indexers = people + rate per page (INR)
  const [indexClients, setIndexClients] = useState([]);
  const [indexers, setIndexers] = useState([]);
  const [showIndexers, setShowIndexers] = useState(false);
  const setters = { clients: setIndexClients, indexers: setIndexers };

  const loadIndexList = (kind) =>
    fetch(`/billing/api/index-${kind}`)
      .then((res) => (res.ok ? res.json() : []))
      .then(setters[kind])
      .catch(() => {});

  const saveIndexItem = (kind) => async (item, id) => {
    const res = await fetch(id ? `/billing/api/index-${kind}/${id}` : `/billing/api/index-${kind}`, {
      method: id ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(item),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || 'Could not save.');
    await loadIndexList(kind);
  };

  const deleteIndexItem = (kind) => async (id) => {
    await fetch(`/billing/api/index-${kind}/${id}`, { method: 'DELETE' });
    await loadIndexList(kind);
  };

  useEffect(() => {
    loadClients();
    loadIndexList('clients');
    loadIndexList('indexers');
    // Alt Text jobs and Index jobs live in separate tables; load both.
    const get = (url) => fetch(url).then((res) => (res.ok ? res.json() : [])).catch(() => []);
    Promise.all([get('/billing/api/jobs'), get('/billing/api/index-jobs')]).then(([alt, idx]) =>
      setJobs([
        ...alt.map((j) => ({ ...j, service: j.service || 'alttext', symbol: symbolFor(j.currency, j.symbol) })),
        ...idx.map((j) => ({ ...j, service: 'index' })),
      ])
    );
  }, []);

  // Every change is saved to the database; if the save fails, undo it on screen and say so.
  const saveJob = async (url, method, body) => {
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `Save failed (${res.status})`);
    }
  };

  // Each tab saves to its own table.
  const jobsApi = (s) => (s === 'index' ? '/billing/api/index-jobs' : '/billing/api/jobs');

  const handleAddJob = async (job) => {
    job = { ...job, service };
    setJobs((prev) => [job, ...prev]);
    try {
      await saveJob(jobsApi(job.service), 'POST', job);
    } catch (e) {
      setJobs((prev) => prev.filter((j) => j.id !== job.id));
      alert(`Job not saved to the database: ${e.message}`);
    }
  };

  const handleUpdateJob = async (job) => {
    const before = jobs.find((j) => j.id === job.id);
    job = { ...job, service: before?.service || service };
    setJobs((prev) => prev.map((j) => (j.id === job.id ? job : j)));
    setEditingJob(null);
    try {
      await saveJob(`${jobsApi(job.service)}/${job.id}`, 'PUT', job);
    } catch (e) {
      if (before) setJobs((prev) => prev.map((j) => (j.id === job.id ? before : j)));
      alert(`Changes not saved to the database: ${e.message}`);
    }
  };

  const handleEditJob = (job) => {
    setEditingJob(job);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDeleteJob = async (id) => {
    if (editingJob?.id === id) setEditingJob(null);
    const before = jobs;
    const target = jobs.find((j) => j.id === id);
    setJobs((prev) => prev.filter((j) => j.id !== id));
    try {
      await saveJob(`${jobsApi(target?.service)}/${id}`, 'DELETE');
    } catch (e) {
      setJobs(before);
      alert(`Job not deleted in the database: ${e.message}`);
    }
  };

  const serviceJobs = jobs.filter((j) => (j.service || 'alttext') === service);
  const switchService = (s) => {
    setService(s);
    setEditingJob(null);
  };

  return (
    <div className="container">
      <header className="topbar">
        <div className="brand">
          <span className="brand-icon" aria-hidden="true"><Receipt size={20} /></span>
          <div>
            <h1>Billing &amp; Planning · {service === 'index' ? 'Index' : 'Alt Text'}</h1>
            <p>Plan jobs, calculate billing and track clients.</p>
          </div>
        </div>
        <nav className="seg-tabs">
          <button type="button" className={view === 'planning' ? 'active' : ''} onClick={() => setView('planning')}>
            <ClipboardList size={15} />
            Planning
          </button>
          <button type="button" className={view === 'reports' ? 'active' : ''} onClick={() => setView('reports')}>
            <BarChart3 size={15} />
            Billing Reports
          </button>
        </nav>
        <div className="header-actions">
          <button type="button" className="btn btn-outline" onClick={() => setShowClients(true)}>
            <Users size={16} />
            Manage Clients
          </button>
          {service === 'index' && (
            <button type="button" className="btn btn-outline" onClick={() => setShowIndexers(true)}>
              <UserCog size={16} />
              Manage Indexers
            </button>
          )}
          {service !== 'index' && (
            <button type="button" className="btn btn-outline" onClick={() => setShowRates(true)}>
              <FileSpreadsheet size={16} />
              Rate Card
            </button>
          )}
        </div>
      </header>

      {/* Inside the main site the sidebar's Billing & Planning dropdown picks Alt Text / Index,
          so these tabs only show when the app is opened on its own. */}
      {window.self === window.top && <nav className="seg-tabs service-tabs">
        <button type="button" className={service === 'alttext' ? 'active' : ''} onClick={() => switchService('alttext')}>
          <Image size={15} />
          Alt Text
        </button>
        <button type="button" className={service === 'index' ? 'active' : ''} onClick={() => switchService('index')}>
          <ListOrdered size={15} />
          Index
        </button>
      </nav>}

      {service === 'index' ? (
        view === 'reports' ? (
          <IndexReport jobs={serviceJobs} indexers={indexers} />
        ) : (
          <>
            <IndexJobForm
              clients={indexClients}
              indexers={indexers}
              jobs={serviceJobs}
              onAddJob={handleAddJob}
              onUpdateJob={handleUpdateJob}
              editingJob={editingJob}
              onCancelEdit={() => setEditingJob(null)}
            />
            <IndexTable
              jobs={serviceJobs}
              indexers={indexers}
              onDeleteJob={(id) => setPendingDelete(jobs.find((j) => j.id === id))}
              onEditJob={handleEditJob}
              editingId={editingJob?.id}
            />
          </>
        )
      ) : view === 'reports' ? (
        <Dashboard key={service} jobs={serviceJobs} clients={clients} />
      ) : (
        <>
          <JobForm
            key={service}
            service={service}
            clients={clients}
            onAddJob={handleAddJob}
            onUpdateJob={handleUpdateJob}
            editingJob={editingJob}
            onCancelEdit={() => setEditingJob(null)}
          />
          <PlanningTable
            jobs={serviceJobs}
            onDeleteJob={(id) => setPendingDelete(jobs.find((j) => j.id === id))}
            onEditJob={handleEditJob}
            editingId={editingJob?.id}
          />
        </>
      )}

      {pendingDelete && (
        <ConfirmDialog
          title="Delete this job?"
          message={`Job "${pendingDelete.jobId}" (${pendingDelete.clientName}) will be removed from the planning sheet.`}
          onCancel={() => setPendingDelete(null)}
          onConfirm={() => {
            handleDeleteJob(pendingDelete.id);
            setPendingDelete(null);
          }}
        />
      )}

      {showClients && service === 'index' && (
        <IndexClientManager
          title="Index Clients"
          itemLabel="Client Name"
          placeholder="e.g. Aspen"
          showRate={false}
          clients={indexClients}
          onSave={saveIndexItem('clients')}
          onDelete={deleteIndexItem('clients')}
          onClose={() => setShowClients(false)}
        />
      )}

      {showIndexers && (
        <IndexClientManager
          title="Indexers"
          itemLabel="Indexer Name"
          placeholder="e.g. Sampath"
          showRate
          clients={indexers}
          onSave={saveIndexItem('indexers')}
          onDelete={deleteIndexItem('indexers')}
          onClose={() => setShowIndexers(false)}
        />
      )}

      {showClients && service !== 'index' && (
        <ClientManager
          clients={clients}
          onSave={handleSaveClient}
          onDelete={handleDeleteClient}
          onClose={() => setShowClients(false)}
        />
      )}

      {showRates && (
        <RateCardModal
          clients={clients}
          onClose={() => setShowRates(false)}
        />
      )}
    </div>
  );
}
