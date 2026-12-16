import React, { useState, useEffect } from 'react';
import { FileSpreadsheet, Users, Receipt, ClipboardList, BarChart3 } from 'lucide-react';
import JobForm from './components/JobForm';
import PlanningTable from './components/PlanningTable';
import RateCardModal from './components/RateCardModal';
import ConfirmDialog from './components/ConfirmDialog';
import ClientManager from './components/ClientManager';
import Dashboard from './components/Dashboard';
import { normalizeClient, symbolFor } from './utils/currency';

export default function App() {
  const [jobs, setJobs] = useState([]);
  const [clients, setClients] = useState([]);
  const [showRates, setShowRates] = useState(false);
  const [showClients, setShowClients] = useState(false);
  const [view, setView] = useState(new URLSearchParams(window.location.search).get('view') === 'reports' ? 'reports' : 'planning');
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

  useEffect(() => {
    loadClients();
    fetch('/billing/api/jobs')
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => setJobs(data.map((j) => ({ ...j, symbol: symbolFor(j.currency, j.symbol) }))))
      .catch(() => {});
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

  const handleAddJob = async (job) => {
    setJobs((prev) => [job, ...prev]);
    try {
      await saveJob('/billing/api/jobs', 'POST', job);
    } catch (e) {
      setJobs((prev) => prev.filter((j) => j.id !== job.id));
      alert(`Job not saved to the database: ${e.message}`);
    }
  };

  const handleUpdateJob = async (job) => {
    const before = jobs.find((j) => j.id === job.id);
    setJobs((prev) => prev.map((j) => (j.id === job.id ? job : j)));
    setEditingJob(null);
    try {
      await saveJob(`/billing/api/jobs/${job.id}`, 'PUT', job);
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
    setJobs((prev) => prev.filter((j) => j.id !== id));
    try {
      await saveJob(`/billing/api/jobs/${id}`, 'DELETE');
    } catch (e) {
      setJobs(before);
      alert(`Job not deleted in the database: ${e.message}`);
    }
  };

  return (
    <div className="container">
      <header className="topbar">
        <div className="brand">
          <span className="brand-icon" aria-hidden="true"><Receipt size={20} /></span>
          <div>
            <h1>Billing &amp; Planning</h1>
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
          <button type="button" className="btn btn-outline" onClick={() => setShowRates(true)}>
            <FileSpreadsheet size={16} />
            Rate Card
          </button>
        </div>
      </header>

      {view === 'reports' ? (
        <Dashboard jobs={jobs} clients={clients} />
      ) : (
        <>
          <JobForm
            clients={clients}
            onAddJob={handleAddJob}
            onUpdateJob={handleUpdateJob}
            editingJob={editingJob}
            onCancelEdit={() => setEditingJob(null)}
          />
          <PlanningTable
            jobs={jobs}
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

      {showClients && (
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
