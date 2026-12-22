import { html, raw } from './html.js';

// Cover pictures: ribbons and dots taken from the SocioMatrix symbol. The same number always gives the same picture.
const LOOKS = [['#3D1F63', '#7B52A6', '#B79AD6'], ['#7B52A6', '#3D1F63', '#D3BFE8'], ['#E6DAF2', '#7B52A6', '#3D1F63'], ['#55308A', '#B79AD6', '#3D1F63']];
export function cover(seed, cols = 6, rows = 3) {
  let s = (seed * 2654435761 + 97) >>> 0;
  const rnd = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const [bg, a, b] = LOOKS[seed % LOOKS.length], arcs = { [a]: '', [b]: '' };
  let dots = '';
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const X = x * 100, Y = y * 100, c = rnd() < 0.5 ? a : b, k = rnd();
    if (k < 0.42) arcs[c] += `M${X + 50} ${Y}A50 50 0 0 1 ${X} ${Y + 50}M${X + 100} ${Y + 50}A50 50 0 0 0 ${X + 50} ${Y + 100}`;
    else if (k < 0.84) arcs[c] += `M${X + 50} ${Y}A50 50 0 0 0 ${X + 100} ${Y + 50}M${X} ${Y + 50}A50 50 0 0 1 ${X + 50} ${Y + 100}`;
    else dots += `<circle cx="${X + 50}" cy="${Y + 50}" r="21" fill="${k < 0.92 ? '#E3B85C' : c}"/>`;
  }
  return raw(`<svg class="cover" viewBox="0 0 ${cols * 100} ${rows * 100}" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="100%" height="100%" fill="${bg}"/><g fill="none" stroke-width="34" stroke-linecap="round">${Object.entries(arcs).map(([c, d]) => `<path stroke="${c}" d="${d}"/>`).join('')}</g>${dots}</svg>`);
}

const pct = (n, of) => of > 0 ? Math.max(0, Math.min(100, Math.round(n / of * 100))) : 0;
export const bar = (n, of, label) => html`<span class="bar" role="img" aria-label="${label || `${n} of ${of}`}"><i style="width:${pct(n, of)}%"></i></span>`;
export const ring = (n, of) => html`<svg class="ring" viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="50"/><circle class="v" cx="60" cy="60" r="50" pathLength="100" stroke-dasharray="${pct(n, of)} 100"/></svg>`;
export { pct };
