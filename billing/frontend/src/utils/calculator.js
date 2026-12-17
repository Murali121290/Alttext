/**
 * Calculate line-item prices, total, and utilisation (%) for a job entry.
 */
export function calculateJobBilling({
  client,
  writingNature,
  simpleCount,
  mediumCount,
  complexCount,
  costSpent,
  selectedExtras = [],
}) {
  if (!client) {
    return {
      unitRates: { simple: 0, medium: 0, complex: 0 },
      simplePrice: 0,
      mediumPrice: 0,
      complexPrice: 0,
      extrasPrice: 0,
      totalPrice: 0,
      utilisation: 0,
      symbol: '$',
      currency: 'USD',
    };
  }

  const { manual, ai } = natureFlags(writingNature);
  const zero = { simple: 0, medium: 0, complex: 0 };
  const m = manual ? client.rates.manual : zero;
  const a = ai ? client.rates.ai || client.rates.manual : zero;
  const unitRates = {
    simple: round2(m.simple + a.simple),
    medium: round2(m.medium + a.medium),
    complex: round2(m.complex + a.complex),
  };

  const sCount = Math.max(0, Number(simpleCount) || 0);
  const mCount = Math.max(0, Number(mediumCount) || 0);
  const cCount = Math.max(0, Number(complexCount) || 0);

  const simplePrice = round2(sCount * unitRates.simple);
  const mediumPrice = round2(mCount * unitRates.medium);
  const complexPrice = round2(cCount * unitRates.complex);

  // Extras come from the client's data: each has an amount charged
  // once per project or once per image.
  const totalImages = sCount + mCount + cCount;
  let extrasPrice = 0;
  for (const extra of client.extras || []) {
    if (!selectedExtras.includes(extra.id)) continue;
    const amount = Number(extra.amount) || 0;
    extrasPrice += extra.per === 'image' ? amount * totalImages : amount;
  }
  extrasPrice = round2(extrasPrice);

  const totalPrice = round2(simplePrice + mediumPrice + complexPrice + extrasPrice);

  const cost = Math.max(0, Number(costSpent) || 0);
  const utilisation =
    totalPrice > 0 && cost > 0 ? round2(((totalPrice - cost) / totalPrice) * 100) : 0;

  return {
    unitRates,
    simplePrice,
    mediumPrice,
    complexPrice,
    extrasPrice,
    totalPrice,
    utilisation,
    symbol: client.symbol || '$',
    currency: client.currency || 'USD',
  };
}

function round2(num) {
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

/** writingNature is stored as 'manual' | 'ai' | 'both' | 'none'. */
export function natureFlags(writingNature) {
  const n = writingNature || 'manual';
  return { manual: n === 'manual' || n === 'both', ai: n === 'ai' || n === 'both' };
}

export function natureFrom(manual, ai) {
  if (manual && ai) return 'both';
  if (ai) return 'ai';
  if (manual) return 'manual';
  return 'none';
}
