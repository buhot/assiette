// Courbe de poids en SVG, sans bibliothèque.
// points : [{ date: 'YYYY-MM-DD', kg }] triés par date.
const W = 340, H = 180, PAD = { t: 12, r: 12, b: 24, l: 36 };

const time = (d) => new Date(d + 'T12:00').getTime();
const shortDate = (d) => new Date(d + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });

export function weightChart(points, goal) {
  if (points.length < 2) return '<p class="empty">La courbe apparaît dès la deuxième pesée.</p>';

  const kgs = points.map((p) => p.kg);
  let lo = Math.min(...kgs), hi = Math.max(...kgs);
  // L'objectif n'entre dans l'échelle que s'il est proche, sinon il écraserait la courbe.
  const showGoal = goal && Math.abs(goal - (lo + hi) / 2) < Math.max(5, (hi - lo) * 2);
  if (showGoal) { lo = Math.min(lo, goal); hi = Math.max(hi, goal); }
  const span = Math.max(hi - lo, 1);
  lo -= span * 0.1; hi += span * 0.1;

  const t0 = time(points[0].date), t1 = time(points.at(-1).date);
  const x = (d) => PAD.l + ((time(d) - t0) / Math.max(t1 - t0, 1)) * (W - PAD.l - PAD.r);
  const y = (kg) => PAD.t + (1 - (kg - lo) / (hi - lo)) * (H - PAD.t - PAD.b);

  const ticks = [lo + (hi - lo) * 0.1, (lo + hi) / 2, hi - (hi - lo) * 0.1];
  const grid = ticks.map((v) => `<line class="grid" x1="${PAD.l}" x2="${W - PAD.r}" y1="${y(v)}" y2="${y(v)}"/>
    <text x="${PAD.l - 6}" y="${y(v) + 4}" text-anchor="end">${v.toFixed(1)}</text>`).join('');

  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.date).toFixed(1)},${y(p.kg).toFixed(1)}`).join('');
  const area = `${path}L${x(points.at(-1).date)},${H - PAD.b}L${x(points[0].date)},${H - PAD.b}Z`;
  const dots = points.length <= 40
    ? points.map((p) => `<circle class="dot" r="3" cx="${x(p.date)}" cy="${y(p.kg)}"><title>${shortDate(p.date)} : ${p.kg} kg</title></circle>`).join('')
    : '';
  const goalLine = showGoal
    ? `<line class="goal" x1="${PAD.l}" x2="${W - PAD.r}" y1="${y(goal)}" y2="${y(goal)}"/><text x="${W - PAD.r}" y="${y(goal) - 4}" text-anchor="end">objectif</text>`
    : '';

  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Courbe de poids du ${shortDate(points[0].date)} au ${shortDate(points.at(-1).date)}">
    ${grid}${goalLine}
    <path class="area" d="${area}"/><path class="line" d="${path}"/>${dots}
    <text x="${PAD.l}" y="${H - 6}">${shortDate(points[0].date)}</text>
    <text x="${W - PAD.r}" y="${H - 6}" text-anchor="end">${shortDate(points.at(-1).date)}</text>
  </svg>`;
}
