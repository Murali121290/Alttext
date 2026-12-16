import React, { useState } from 'react';
import { X, Search } from 'lucide-react';

const LEVELS = ['simple', 'medium', 'complex'];
const price = (sym, v) => `${sym}${(Number(v) || 0).toFixed(2)}`;
const sameRates = (a = {}, b = {}) => LEVELS.every((k) => Number(a[k]) === Number(b[k]));

export default function RateCardModal({ clients, onClose }) {
  const [q, setQ] = useState('');
  const list = clients.filter((c) => `${c.name} ${c.currency}`.toLowerCase().includes(q.trim().toLowerCase()));

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal rate-modal" onClick={(e) => e.stopPropagation()}>
        <div className="rate-head">
          <div>
            <h3>Client rate card</h3>
            <small>Price per image · {clients.length} clients</small>
          </div>
          <div className="rate-search">
            <Search size={14} />
            <input type="text" placeholder="Search client…" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
          </div>
          <button type="button" className="icon-btn" onClick={onClose} title="Close">
            <X size={18} />
          </button>
        </div>

        <div className="rate-scroll">
          <table className="rate-table">
            <thead>
              <tr>
                <th rowSpan={2}>Client</th>
                <th colSpan={3} className="grp manual">Manual</th>
                <th colSpan={3} className="grp ai">AI generated</th>
                <th rowSpan={2}>Extras</th>
              </tr>
              <tr>
                {['Simple', 'Medium', 'Complex', 'Simple', 'Medium', 'Complex'].map((l, i) => (
                  <th key={i} className={`num sub ${i === 3 ? 'split' : ''}`}>{l}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {list.length === 0 && (
                <tr><td colSpan={8} className="rate-empty">No clients match “{q}”.</td></tr>
              )}
              {list.map((c) => {
                const same = sameRates(c.rates.manual, c.rates.ai);
                return (
                  <tr key={c.id}>
                    <td className="rate-client">
                      <div>
                        <strong>{c.name}</strong>
                        <span className="cur-chip">{c.currency}</span>
                      </div>
                      {c.notes && <p title={c.notes}>{c.notes}</p>}
                    </td>
                    {LEVELS.map((k) => (
                      <td key={`m${k}`} className="num">{price(c.symbol, c.rates.manual[k])}</td>
                    ))}
                    {same ? (
                      <td colSpan={3} className="split same">Same as manual</td>
                    ) : (
                      LEVELS.map((k, i) => (
                        <td key={`a${k}`} className={`num ${i === 0 ? 'split' : ''}`}>{price(c.symbol, c.rates.ai[k])}</td>
                      ))
                    )}
                    <td>
                      {c.extras?.length ? (
                        <div className="chips">
                          {c.extras.map((x) => (
                            <span key={x.id || x.name} className="chip">
                              {x.name} {price(c.symbol, x.amount)}/{x.per}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="cell-sub">–</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
