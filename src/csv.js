export function parse(text) {
  const rows = [[]];
  let cell = '', quoted = false;
  const s = String(text).replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoted) { if (ch !== '"') cell += ch; else if (s[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
    else if (ch === '"' && !cell) quoted = true;
    else if (ch === ',') { rows.at(-1).push(cell); cell = ''; }
    else if (ch === '\n') { rows.at(-1).push(cell.replace(/\r$/, '')); cell = ''; rows.push([]); }
    else cell += ch;
  }
  rows.at(-1).push(cell.replace(/\r$/, ''));
  const [head = [], ...rest] = rows.filter((r) => r.some((c) => c.trim()));
  const keys = head.map((h) => h.trim().toLowerCase());
  return rest.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] || '').trim()])));
}
// A leading = + - @ would run as a formula in Excel, so it is neutralised.
const cell = (v) => { let s = String(v ?? ''); if (typeof v !== 'number' && /^[=+\-@\t]/.test(s)) s = `'${s}`; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export const build = (rows) => `\uFEFF${rows.map((r) => r.map(cell).join(',')).join('\r\n')}`;
