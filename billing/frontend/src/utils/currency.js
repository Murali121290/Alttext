export const CURRENCY_SYMBOLS = { USD: '$', GBP: '£', EUR: '€', INR: '₹' };

/** Known currencies always use their own symbol; others fall back to the saved one. */
export function symbolFor(currency, fallback) {
  const cur = String(currency || '').toUpperCase();
  return CURRENCY_SYMBOLS[cur] || fallback || cur || '$';
}

export function normalizeClient(c) {
  return { ...c, symbol: symbolFor(c.currency, c.symbol) };
}
