import { useEffect, useState } from 'react';

let configPromise = null;
const STORE_KEY = 'fx-rates-cache';

export function loadConfig() {
  configPromise ??= fetch('/billing/api/config')
    .then((r) => (r.ok ? r.json() : {}))
    .catch(() => ({}));
  return configPromise;
}

// Cache shared by all tabs and page reloads, so we stay inside the API's request limit.
function readCache() {
  try {
    return JSON.parse(localStorage.getItem(STORE_KEY)) || {};
  } catch {
    return {};
  }
}
function writeCache(cache) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(cache));
  } catch {
    // storage full or blocked: just skip caching
  }
}

async function fetchTable(url, base, maxAgeMs) {
  const fullUrl = url.replace('{base}', encodeURIComponent(base));
  // A URL without {base} returns one table for every currency (e.g. USD-based).
  const cacheKey = url.includes('{base}') ? fullUrl : url;
  const cache = readCache();
  const hit = cache[cacheKey];
  if (hit && Date.now() - hit.fetchedAt < maxAgeMs) return hit;

  const res = await fetch(fullUrl);
  const body = await res.json().catch(() => ({}));
  // Coinbase wraps the result in "data"; most other services don't.
  const data = body.data?.rates ? body.data : body;
  if (!res.ok || !data.rates) {
    throw new Error(body.description || body.message || `Rate service returned ${res.status}`);
  }
  const rates = {};
  for (const [code, value] of Object.entries(data.rates)) rates[code] = Number(value);
  const seconds = data.timestamp || data.time_last_update_unix;
  const table = {
    base: data.base || data.base_code || data.currency || base,
    rates,
    updated: seconds ? seconds * 1000 : Date.now(),
    fetchedAt: Date.now(),
  };
  cache[cacheKey] = table;
  writeCache(cache);
  return table;
}

/** Rate from `from` to `to`, using any table (works when the table's base is a third currency). */
function crossRate(table, from, to) {
  const r = { ...table.rates, [table.base]: 1 };
  if (!r[from] || !r[to]) return null;
  return r[to] / r[from];
}

/**
 * Exchange rate from `base` to the home currency set in .env.
 * Returns { home, rate, updated, error }.
 */
export function useFxRate(base) {
  const [state, setState] = useState({ home: '', rate: null, updated: null, error: '' });

  useEffect(() => {
    let stop = false;
    let timer;
    const run = async () => {
      const cfg = await loadConfig();
      const home = cfg.homeCurrency || '';
      if (!home || !base || base === home) {
        if (!stop) setState({ home, rate: null, updated: null, error: '' });
        return;
      }
      if (!cfg.fxApiUrl) {
        if (!stop) setState({ home, rate: null, updated: null, error: 'rate service not set in .env' });
        return;
      }
      const everyMs = (cfg.fxRefreshMinutes || 60) * 60 * 1000;
      try {
        const table = await fetchTable(cfg.fxApiUrl, base, everyMs);
        const rate = crossRate(table, base, home);
        if (!stop) {
          setState({
            home,
            rate,
            updated: new Date(table.updated),
            error: rate ? '' : `No ${base}→${home} rate`,
          });
        }
      } catch (e) {
        // Never show an old rate: clear it if the live one can't be loaded.
        if (!stop) setState({ home, rate: null, updated: null, error: e.message });
      }
      if (!stop) timer = setTimeout(run, everyMs);
    };
    run();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [base]);

  return state;
}

/** One-off lookup (not a hook): rate from `base` to the home currency, or rate null. */
export async function getFxRate(base) {
  const cfg = await loadConfig();
  const home = cfg.homeCurrency || '';
  if (!home || !base) return { home, rate: null, updated: null };
  if (base === home) return { home, rate: 1, updated: new Date() };
  if (!cfg.fxApiUrl) return { home, rate: null, updated: null };
  const everyMs = (cfg.fxRefreshMinutes || 5) * 60 * 1000;
  const table = await fetchTable(cfg.fxApiUrl, base, everyMs);
  return { home, rate: crossRate(table, base, home), updated: new Date(table.updated) };
}

/**
 * Rate per job: the one saved with the job, else today's live rate for its currency.
 * Returns { home, rates: [{ rate, date }] } in the same order as `jobs`.
 */
export async function resolveRates(jobs) {
  const live = {};
  let home = '';
  for (const j of jobs) {
    const cur = j.currency || 'USD';
    if (!(cur in live)) {
      try {
        live[cur] = await getFxRate(cur);
      } catch {
        live[cur] = { home: '', rate: null, updated: null };
      }
      home ||= live[cur].home;
    }
  }
  if (!home) home = (await loadConfig()).homeCurrency || jobs.find((j) => j.fxHome)?.fxHome || '';
  const rates = jobs.map((j) => {
    if (Number(j.fxRate) > 0 && (!j.fxHome || j.fxHome === home)) {
      return { rate: Number(j.fxRate), date: j.fxDate ? new Date(j.fxDate) : null };
    }
    const l = live[j.currency || 'USD'];
    return { rate: l?.rate || null, date: l?.updated || null };
  });
  return { home, rates };
}

/** Jobs with homeTotal / homeCost / homeNet added (null when no rate is available). */
export async function withHomeAmounts(jobs) {
  const { home, rates } = await resolveRates(jobs);
  const r2 = (v) => Math.round(v * 100) / 100;
  return {
    home,
    jobs: jobs.map((j, i) => {
      const rate = rates[i].rate;
      const total = Number(j.totalPrice) || 0;
      const cost = Number(j.costSpent) || 0;
      return {
        ...j,
        homeRate: rate,
        homeTotal: rate ? r2(total * rate) : null,
        homeCost: rate ? r2(cost * rate) : null,
        homeNet: rate ? r2((total - cost) * rate) : null,
      };
    }),
  };
}
