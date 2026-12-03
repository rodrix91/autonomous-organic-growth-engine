// Experiment statistics: two-proportion z-test. Significance only declared with enough samples.
export function twoProportion(convA: number, nA: number, convB: number, nB: number, minN = 200) {
  if (nA < minN || nB < minN) return { enough: false, p: null as number | null, lift: null as number | null, note: `Need ≥${minN} exposures per arm (have ${nA}/${nB}). No conclusion.` };
  const pA = convA / nA, pB = convB / nB, pool = (convA + convB) / (nA + nB);
  const se = Math.sqrt(pool * (1 - pool) * (1 / nA + 1 / nB));
  if (!se) return { enough: true, p: 1, lift: 0, note: "No variance." };
  const z = (pB - pA) / se;
  const p = 2 * (1 - phi(Math.abs(z)));
  return { enough: true, p: Math.round(p * 10000) / 10000, lift: pA ? Math.round(((pB - pA) / pA) * 1000) / 10 : null, note: p < 0.05 ? "Statistically significant at α=0.05 (two-sided)." : "Not significant." };
}
function phi(x: number) { // standard normal CDF (Abramowitz-Stegun 26.2.17)
  const t = 1 / (1 + 0.2316419 * x), d = 0.3989423 * Math.exp(-x * x / 2);
  return 1 - d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
}
