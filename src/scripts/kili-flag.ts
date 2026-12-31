// The Hungarian flag with the donors' names, drawn as one SVG so the text bends with the cloth.
// Used at build time and again in the browser when /api/updates brings more names.
const W = 600, STRIPE = 400 / 3;
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const wave = (y: number, w = W) => `M0 ${y} C108 ${y - 24} 192 ${y - 24} 300 ${y} S${w - 108} ${y + 24} ${w} ${y}`;
const back = (y: number, w = W) => `L${w} ${y} C${w - 108} ${y + 24} 408 ${y + 24} 300 ${y} S108 ${y - 24} 0 ${y} Z`;

/** "Anna Ben" is two people: one name per place on the flag. */
export const splitNames = (names: string[]) => names.flatMap(n => n.split(/\s+/)).filter(Boolean);

export function flagSvg(list: string[], label: string): string {
  const names = splitNames(list);
  // k text rows on every stripe: take the k that leaves the biggest writing (6 letters as the usual name)
  let k = 2, size = 0;
  for (let t = 2; t <= 8; t++) {
    const fit = Math.min(38, (STRIPE - 14) / t * .8, ((W - 36) / Math.max(3, Math.ceil(names.length / (3 * t))) - 14) / (6 * .43));
    if (fit > size) { k = t; size = fit; }
  }
  const total = 3 * k, cols = Math.max(3, Math.ceil(names.length / total));
  const rowH = (STRIPE - 14) / k, colW = (W - 36) / cols;
  const ink = (row: number) => Math.floor(row / k) === 1 ? '#2b2622' : '#fffaf0';
  const base = (row: number) => Math.floor(row / k) * STRIPE + 7 + (row % k + .5) * rowH + size * .28;
  let rows = '';
  for (let r = 0; r < total; r++) {
    // spread evenly, so no stripe stays empty
    const row = names.slice(Math.ceil(r * names.length / total), Math.ceil((r + 1) * names.length / total));
    if (!row.length) continue;
    const left = (W - row.length * colW) / 2;
    rows += `<path id="fr${r}" d="${wave(base(r))}" fill="none"/>` + row.map((n, i) =>
      `<text fill="${ink(r)}" font-size="${Math.min(size, (colW - 14) / (n.length * .43)).toFixed(1)}" text-anchor="middle"><textPath href="#fr${r}" startOffset="${((left + (i + .5) * colW) / W * 100).toFixed(1)}%">${esc(n)}</textPath></text>`).join('');
  }
  return `<svg class="flag" viewBox="0 -20 600 440" role="img" aria-label="${esc(`${label}: ${names.join(', ')}`)}">
<defs><linearGradient id="folds"><stop offset="0" stop-opacity=".22"/><stop offset=".1" stop-opacity="0"/><stop offset=".3" stop-opacity=".02"/><stop offset=".46" stop-opacity=".15"/><stop offset=".62" stop-opacity=".02"/><stop offset=".78" stop-opacity="0"/><stop offset=".93" stop-opacity=".13"/><stop offset="1" stop-opacity=".04"/></linearGradient></defs>
<path fill="#c8283c" d="${wave(0)} ${back(STRIPE + 1)}"/><path fill="#fdfaf3" d="${wave(STRIPE)} ${back(2 * STRIPE + 1)}"/><path fill="#3f7a55" d="${wave(2 * STRIPE)} ${back(400)}"/>
<path fill="url(#folds)" d="${wave(0)} ${back(400)}"/>
<g font-family="'Caveat Variable', cursive" font-weight="700">${rows}</g></svg>`;
}
