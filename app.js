import { parseData, check, fmt } from './engine.js';
const $ = id => document.getElementById(id);
const SAMPLES = [
  ['Year, Revenue ($k)\n2021, 80\n2022, 110\n2023, 100\n2024, 150\n2025, 90', 'Revenue grew steadily from 2021 to 2025. It rose 50% in 2024 and finished at its highest point, $150k.'],
  ['Month, Library visits\nJan, 1200\nFeb, 1500\nMar, 900\nApr, 1900\nMay, 2100\nJun, 1100', 'A bar chart showing how library visits changed during the first half of the year.'],
  ['City, Rainy days\nLima, 8\nCairo, 14\nOslo, 110\nLondon, 150', 'Rainy days per city. London had the most, 150, and Lima the fewest, 8. It went from 8 in Lima to 14 in Cairo, 110 in Oslo and 150 in London.'],
];
const NS = 'http://www.w3.org/2000/svg';
const COL = { heard: ['#2ee6c5', '#10a48c', '#8dfbe6'], wrong: ['#ff3d7f', '#b81457', '#ff94b9'], silent: ['rgba(217,198,238,.10)', 'rgba(217,198,238,.05)', 'rgba(217,198,238,.18)'] };
const el = (tag, attrs, parent, text) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text !== undefined) e.textContent = text; parent?.appendChild(e); return e; };
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
let bars = [], rows = [], frame = 0;

function draw(data, state) {
  const svg = $('scene'); cancelAnimationFrame(frame);
  svg.querySelectorAll(':scope > :not(title)').forEach(n => n.remove());
  rows = data.rows;
  const n = rows.length, v = rows.map(r => r.value), top = Math.max(0, ...v), bottom = Math.min(0, ...v), span = top - bottom || 1;
  const small = innerWidth < 700, H = 270, x0 = 50, slot = 830 / n, w = Math.min(96, slot * .62), dx = w * .38, dy = dx * .55, zero = 80 + H * top / span;
  el('polygon', { points: `${x0 - 26},${zero + 16} ${x0 + 40},${zero - 34} ${x0 + 900},${zero - 34} ${x0 + 834},${zero + 16}`, fill: 'rgba(255,194,28,.16)', stroke: 'rgba(255,194,28,.55)' }, svg);
  bars = rows.map((r, i) => {
    const g = el('g', { class: 'bar' }, svg), s = state[i], x = x0 + i * slot + (slot - w) / 2;
    const dash = s === 'silent' ? { stroke: '#d9c6ee', 'stroke-width': 1.6, 'stroke-dasharray': '6 5' } : { stroke: 'rgba(43,15,63,.35)', 'stroke-width': 1 };
    const front = el('polygon', { fill: COL[s][0], ...dash }, g), side = el('polygon', { fill: COL[s][1], ...dash }, g), lid = el('polygon', { fill: COL[s][2], ...dash }, g);
    const val = el('text', { x: x + w / 2 + dx / 2, 'text-anchor': 'middle', fill: s === 'silent' ? '#d9c6ee' : '#fff1c9', 'font-size': n > 12 ? 11 : small ? 32 : 19, 'font-weight': 700 }, g, (s === 'silent' ? '? ' : s === 'wrong' ? '✕ ' : '✓ ') + fmt(r.value));
    el('text', { x: x + w / 2, y: 80 + H * top / span - H * bottom / span + 46, 'text-anchor': 'middle', fill: '#fff1c9', 'font-size': n > 12 ? 10 : small ? 30 : 17 }, g, r.label.length > 12 ? r.label.slice(0, 11) + '…' : r.label);
    el('title', {}, g, `${r.label}: ${fmt(r.value)} (${s === 'silent' ? 'never heard' : s === 'wrong' ? 'told wrongly' : 'told'})`);
    const set = p => {
      const h = H * r.value / span * p, a = Math.min(zero, zero - h), b = Math.max(zero, zero - h);
      front.setAttribute('points', `${x},${a} ${x + w},${a} ${x + w},${b} ${x},${b}`);
      side.setAttribute('points', `${x + w},${a} ${x + w + dx},${a - dy} ${x + w + dx},${b - dy} ${x + w},${b}`);
      lid.setAttribute('points', `${x},${a} ${x + dx},${a - dy} ${x + w + dx},${a - dy} ${x + w},${a}`);
      val.setAttribute('y', a - dy - 10);
    };
    set(still ? 1 : 0);
    return { g, set };
  });
  if (still) return;
  const start = performance.now();
  const tick = t => { let busy = false; bars.forEach((b, i) => { const p = Math.max(0, Math.min(1, (t - start - i * 45) / 600)); b.set(1 - (1 - p) ** 3); if (p < 1) busy = true; }); if (busy) frame = requestAnimationFrame(tick); };
  frame = requestAnimationFrame(tick);
  setTimeout(() => bars.forEach(b => b.set(1)), 600 + n * 45 + 100);
}

const li = (cls, parts) => { const e = document.createElement('li'); e.className = cls; parts.forEach(([tag, c, t]) => { const x = document.createElement(tag); x.className = c; x.textContent = t; e.append(x, ' '); }); return e; };

function run() {
  speechSynthesis?.cancel();
  let data;
  try { data = parseData($('data').value); } catch (e) { $('error').textContent = e.message; return; }
  $('error').textContent = '';
  const r = check(data, $('alt').value);
  draw(data, r.state);
  $('told').textContent = `${r.told}/${r.total}`;
  const tag = { right: '✓ TRUE', wrong: '✕ WRONG', unchecked: '? CHECK BY HAND' };
  $('claims').replaceChildren(...r.claims.map(c => li(c.verdict, [['span', 'tag', tag[c.verdict]], ['q', '', c.text], ['p', '', c.why]])));
  if (!r.claims.length) $('claims').append(li('unchecked', [['p', '', 'This description makes no statement about the numbers.']]));
  const lost = r.key.filter(k => !k.ok);
  $('missing').replaceChildren(...lost.map(k => li('lost', [['span', 'tag', k.label.toUpperCase()], ['p', '', k.missing]])));
  if (!lost.length) $('missing').append(li('right', [['p', '', 'All key facts are in the description.']]));
  $('suggestion').textContent = r.suggestion;
}

$('run').onclick = run;
$('use').onclick = () => { $('alt').value = $('suggestion').textContent; run(); $('scene').scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'center' }); };
$('copy').onclick = async e => { try { await navigator.clipboard.writeText($('suggestion').textContent); e.target.textContent = 'Copied'; } catch { e.target.textContent = 'Select the text to copy'; } setTimeout(() => e.target.textContent = 'Copy', 1500); };
$('hear').onclick = () => {
  if (!window.speechSynthesis) { $('error').textContent = 'This browser cannot speak text aloud.'; return; }
  speechSynthesis.cancel();
  const text = $('alt').value, u = new SpeechSynthesisUtterance(text);
  u.lang = 'en-US';
  u.onboundary = e => { const rest = text.slice(e.charIndex).toLowerCase(); rows.forEach((r, i) => bars[i].g.classList.toggle('speaking', rest.startsWith(r.label.toLowerCase()))); };
  u.onend = () => bars.forEach(b => b.g.classList.remove('speaking'));
  $('scene').scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'center' });
  speechSynthesis.speak(u);
};
const load = i => { [$('data').value, $('alt').value] = SAMPLES[i]; run(); };
document.querySelectorAll('[data-s]').forEach(b => b.onclick = () => load(+b.dataset.s));
load(0);
