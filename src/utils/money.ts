/**
 * Utilitários financeiros em centavos inteiros para eliminar erros de ponto flutuante (IEEE 754).
 * Todos os valores monetários são convertidos para centavos (integer) antes de somas,
 * subtrações, multiplicações e divisões proporcionais.
 */

export function toCents(value: number | string | undefined | null): number {
  if (value === undefined || value === null || value === '') return 0;
  const num = typeof value === 'string' ? Number(value.replace(',', '.')) : Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

export function fromCents(cents: number): number {
  if (!Number.isFinite(cents)) return 0;
  return Math.round(cents) / 100;
}

export function clampCents(cents: number, minCents: number, maxCents: number): number {
  const safeMax = Math.max(minCents, maxCents);
  return Math.min(safeMax, Math.max(minCents, Math.round(cents)));
}

export function calcPercentCents(baseCents: number, percent: number): number {
  if (!Number.isFinite(baseCents) || !Number.isFinite(percent)) return 0;
  return Math.round((baseCents * percent) / 100);
}

/**
 * Distribui um montante inteiro `totalCents` proporcionalmente aos pesos `weightsCents`
 * utilizando o método Largest Remainder (Hamilton), garantindo que a soma dos
 * resultados seja exatamente igual a `totalCents`.
 */
export function distributeProportionalCents(totalCents: number, weightsCents: number[]): number[] {
  if (weightsCents.length === 0) return [];
  const safeTotal = Math.round(totalCents);
  const safeWeights = weightsCents.map((w) => Math.max(0, Math.round(w)));
  const totalWeight = safeWeights.reduce((acc, w) => acc + w, 0);

  if (totalWeight <= 0) {
    // Distribuição igualitária caso todos os pesos sejam 0
    const base = Math.trunc(safeTotal / safeWeights.length);
    let rem = safeTotal - base * safeWeights.length;
    return safeWeights.map(() => {
      if (rem > 0) {
        rem -= 1;
        return base + 1;
      }
      if (rem < 0) {
        rem += 1;
        return base - 1;
      }
      return base;
    });
  }

  const exactShares = safeWeights.map((w) => (safeTotal * w) / totalWeight);
  const floored = exactShares.map((s) => Math.trunc(s));
  let remainder = safeTotal - floored.reduce((acc, v) => acc + v, 0);

  const remainders = exactShares
    .map((s, idx) => ({ idx, frac: Math.abs(s - floored[idx]) }))
    .sort((a, b) => b.frac - a.frac);

  const step = remainder >= 0 ? 1 : -1;
  let i = 0;
  while (remainder !== 0 && i < remainders.length) {
    floored[remainders[i].idx] += step;
    remainder -= step;
    i += 1;
  }

  return floored;
}
