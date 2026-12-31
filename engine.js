// AltCheck engine: rule-based check of chart alt text against the chart's data. No AI, no network.
const UP = /\b(rose|rises?|rising|increas\w*|grew|grows?|growing|growth|climb\w*|up(?! to\b)|gain\w*|improv\w*|surg\w*|jump\w*)\b/i;
const DOWN = /\b(fell|falls?|falling|decreas\w*|declin\w*|drop\w*|down|shrank|shr[iu]nk\w*|plung\w*|dipp?\w*)\b/i;
const FLAT = /\b(flat|stable|unchanged|constant)\b/i;
const EVERY = /\b(steadily|consistently|continuously|every (?:year|month|quarter|week|day)|each (?:year|month|quarter|week|day)|throughout)\b/i;
const MAX = /\b(peak\w*|highest|maximum|most|largest|best|top(?:ped)?)\b/i;
const MIN = /\b(lowest|minimum|smallest|least|fewest|worst|bottom\w*)\b/i;
const APPROX = /\b(about|around|nearly|almost|roughly|approximately|approx\.?|some)\b|~/i;
const MONTHS = { jan:'january', feb:'february', mar:'march', apr:'april', may:'may', jun:'june', jul:'july', aug:'august', sep:'september', oct:'october', nov:'november', dec:'december' };
const MULT = { k:1e3, thousand:1e3, m:1e6, million:1e6, b:1e9, bn:1e9, billion:1e9 };

export function parseData(text) {
  const rows = [], errors = [];
  let title = '';
  String(text).split(/\r?\n/).map(s => s.trim()).filter(Boolean).forEach((line, i) => {
    const m = line.match(/^(.*?)\s*[,;\t:]\s*(.+)$/);
    const raw = m ? m[2].replace(/[$€£৳%,\s]/g, '') : '';
    if (m && raw !== '' && Number.isFinite(Number(raw))) rows.push({ label: m[1].replace(/^"|"$/g, ''), value: Number(raw) });
    else if (i === 0 && m) title = m[2].replace(/^"|"$/g, '');
    else errors.push(line);
  });
  if (rows.length < 2) throw new Error('Need at least two rows like "2023, 100".');
  if (rows.length > 40) throw new Error('This version checks up to 40 rows.');
  if (new Set(rows.map(r => r.label.toLowerCase())).size !== rows.length) throw new Error('Each label must be unique.');
  if (errors.length) throw new Error('Could not read: ' + errors[0]);
  return { title, rows };
}

export const fmt = v => (Math.round(v * 100) / 100).toLocaleString('en-US');
const pctText = v => `${Math.abs(Math.round(v * 10) / 10)}%`;
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function findLabels(text, rows) {
  const found = [];
  rows.forEach((r, i) => {
    const alts = [r.label];
    const k = r.label.toLowerCase().slice(0, 3);
    if (MONTHS[k] && [k, MONTHS[k]].includes(r.label.toLowerCase())) alts.push(k, MONTHS[k]);
    const re = new RegExp(`(?<![\\w$.,])(?:${[...new Set(alts)].sort((a, b) => b.length - a.length).map(esc).join('|')})(?![\\w%]|[.,]\\d)`, 'gi');
    for (const m of text.matchAll(re)) found.push({ i, pos: m.index, end: m.index + m[0].length });
  });
  return found.sort((a, b) => a.pos - b.pos);
}

function findNumbers(text, labels) {
  const out = [];
  const re = /(?<![\w.])(-)?[$€£৳]?\s?(\d(?:[\d,]*\d)?(?:\.\d+)?)\s?(%|percent\b|thousand\b|million\b|billion\b|bn\b|[kmb]\b)?/gi;
  for (const m of text.matchAll(re)) {
    const pos = m.index, end = pos + m[0].trimEnd().length;
    if (labels.some(l => pos < l.end && end > l.pos)) continue;
    if (/^\s*(?:-\s*)?(years?|months?|quarters?|weeks?|days?|values?|bars?|points?|categories)\b/i.test(text.slice(end))) continue;
    const unit = (m[3] || '').toLowerCase();
    const digits = m[2].replace(/,/g, '');
    out.push({ pos, end, pct: unit === '%' || unit === 'percent', mult: MULT[unit] || 1,
      value: Number(digits) * (m[1] ? -1 : 1), step: Math.pow(10, -((digits.split('.')[1] || '').length)), raw: m[0].trim() });
  }
  return out;
}

// A claimed number matches if it equals the value at the precision written (5% slack after "about", "nearly"...).
function same(n, actual, approx) {
  return [[n.value, n.step], [n.value * n.mult, n.step * n.mult]].some(([v, step]) => {
    const tol = approx ? Math.max(Math.abs(actual) * 0.05, step / 2) : (step < 1 || n.mult > 1 ? step / 2 : 1e-9);
    return Math.abs(v - actual) <= tol + 1e-9;
  });
}

export function splitClaims(alt) {
  const claimy = s => /\d/.test(s) || [UP, DOWN, FLAT, MAX, MIN, /\b(twice|double[ds]?|triple[ds]?|(?<!first |second )half|halved|higher|lower|more than|less than|fewer|above|below|exceed\w*|average|total)\b/i].some(r => r.test(s));
  const out = [];
  for (const sentence of String(alt).split(/(?<=[.!?;])\s+/)) {
    const parts = sentence.split(/,?\s+(?:but|then|while|before|whereas|although|followed by)\s+|,\s+and\s+|,\s+|\s+and\s+(?=(?:it\s+)?(?:then\s+)?(?:rose|fell|increas|decreas|drop|declin|grew|climb|peak|finish|end|start|beg[au]n|reach|hit))/i);
    let carry = '';
    for (const p of parts) {
      const t = (carry ? carry + ', ' : '') + p.trim().replace(/[.!?;]+$/, '');
      // a bare lead-in such as "In 2025" belongs to the clause after it
      if (/^(in|by|during|for|since|from)\b/i.test(t) && !UP.test(t) && !DOWN.test(t) && !MAX.test(t) && !MIN.test(t) && t.split(/\s+/).length <= 3) { carry = t; continue; }
      carry = '';
      // a bare figure ("..., 2.1k") belongs to the clause before it
      if (out.length && /^[$€£৳]?-?[\d.,]+\s?(%|k|m|b|bn|thousand|million|billion)?$/i.test(t)) { out[out.length - 1] += ', ' + t; continue; }
      if (t && claimy(t)) out.push(t);
    }
    if (carry) out.push(carry);
  }
  return out;
}

function judge(text, rows) {
  const v = rows.map(r => r.value), n = v.length, L = i => rows[i].label;
  const hi = Math.max(...v), lo = Math.min(...v);
  const his = v.flatMap((x, i) => x === hi ? [i] : []), los = v.flatMap((x, i) => x === lo ? [i] : []);
  const labels = findLabels(text, rows), nums = findNumbers(text, labels);
  const ids = [...new Set(labels.map(l => l.i))];
  const approx = APPROX.test(text);
  const res = { text, verdict: 'unchecked', why: 'No rule for this kind of statement. Check it by hand.', bars: ids, values: [], facts: [] };
  const done = (ok, why, extra = {}) => Object.assign(res, { verdict: ok ? 'right' : 'wrong', why }, extra);
  const pair = i => `${L(i)} is ${fmt(v[i])}`;
  const up = UP.test(text), down = DOWN.test(text), flat = FLAT.test(text);
  const plain = nums.filter(x => !x.pct), pct = nums.find(x => x.pct);
  const nearestLabel = num => labels.length ? labels.reduce((a, b) => Math.abs(a.pos - num.pos) <= Math.abs(b.pos - num.pos) ? a : b).i : null;

  const ratio = text.match(/\b(twice|double[ds]?|triple[ds]?|three times|half|halved)\b/i);
  if (ratio && ids.length === 2 && !plain.length) {
    const w = ratio[1].toLowerCase(), k = /half|halved/.test(w) ? 0.5 : /tri|three/.test(w) ? 3 : 2;
    let [a, b] = [labels[0].i, labels.find(l => l.i !== labels[0].i).i];
    if (/(doubled|tripled|halved)/.test(w)) [a, b] = [Math.max(a, b), Math.min(a, b)];
    const real = v[a] / v[b];
    return done(Math.abs(real - k) <= k * 0.05, `${pair(a)}, ${pair(b)}: that is ${fmt(real)} times.`, { bars: [a, b] });
  }

  const cmp = text.match(/\b(higher|more|greater|larger|above|lower|less|fewer|smaller|below)\b.*\bthan\b|\b(above|below|exceed\w*)\b/i);
  if (cmp && ids.length === 2 && !plain.length) {
    const a = labels[0].i, b = labels.find(l => l.i !== a).i;
    const wantMore = !/lower|less|fewer|smaller|below/i.test(cmp[0]);
    return done(wantMore ? v[a] > v[b] : v[a] < v[b], `${pair(a)}, ${pair(b)}.`, { bars: [a, b] });
  }

  const agg = text.match(/\b(average|mean|total|sum)\b/i);
  if (agg && plain.length) {
    const total = v.reduce((a, b) => a + b, 0), real = /aver|mean/i.test(agg[1]) ? total / n : total;
    return done(same(plain[0], real, approx), `The ${agg[1].toLowerCase()} is ${fmt(real)}.`);
  }

  const max = MAX.test(text), min = MIN.test(text);
  if ((max || min) && pct) return res;
  if (max || min) {
    const set = max ? his : los, val = max ? hi : lo, word = max ? 'highest' : 'lowest';
    // "finished at its highest" or "started lowest" also says which end it happens at
    const at = !ids.length && /\b(finish\w*|end(?:s|ed|ing)?)\b/i.test(text) ? n - 1 : !ids.length && /\b(start\w*|beg[aiu]n\w*|open(?:s|ed))\b/i.test(text) ? 0 : null;
    if (!ids.length && !plain.length && at === null) return res;
    const labelOk = !ids.length || ids.some(i => set.includes(i));
    const numOk = !plain.length || same(plain[0], val, approx);
    const ok = labelOk && numOk && (at === null || set.includes(at));
    const where = at !== null && !set.includes(at) ? ` ${L(at)} is ${fmt(v[at])}.` : '';
    return done(ok, `The ${word} is ${fmt(val)} (${set.map(L).join(', ')}).${where}`, {
      bars: ok ? set : at !== null ? [at] : [...new Set([...ids, ...set])], values: ok && plain.length ? set : [], facts: ok ? [max ? 'peak' : 'low'] : [] });
  }

  if (/\b(rang\w*|between)\b/i.test(text) && plain.length >= 2 && !up && !down) {
    const [a, b] = [plain[0], plain[1]];
    const ok = same(a, lo, approx) && same(b, hi, approx);
    return done(ok, `The data runs from ${fmt(lo)} to ${fmt(hi)}.`, { values: ok ? [...los, ...his] : [], facts: ok ? ['low', 'peak'] : [] });
  }

  if (up || down || flat) {
    let a = 0, b = n - 1;
    const since = text.match(/\b(since|from)\s+/i);
    if (ids.length >= 2) [a, b] = [Math.min(...ids), Math.max(...ids)];
    else if (ids.length === 1) {
      if (since && labels[0].pos >= since.index && !plain.length) a = ids[0];
      else { b = ids[0]; a = b - 1; }
    }
    const sign = up && !down ? 1 : down && !up ? -1 : flat ? 0 : null;
    if (sign === null) return res;
    if (a < 0) return Object.assign(res, { why: `${L(b)} is the first value, so there is nothing before it to compare with.` });

    // "rose to 150": one number and no label
    if (!ids.length && plain.length === 1) {
      const to = /\bto\b/i.test(text);
      const hit = v.findIndex((x, i) => i > 0 && same(plain[0], x, approx) && Math.sign(x - v[i - 1]) === sign);
      if (to) return hit > 0 ? done(true, `${L(hit)} is ${fmt(v[hit])}.`, { bars: [hit - 1, hit], values: [hit] })
        : done(false, `No ${sign > 0 ? 'rise' : 'fall'} in the data ends at ${plain[0].raw}.`);
      const d = v[n - 1] - v[0];
      return done(same(plain[0], Math.abs(d), approx) && Math.sign(d) === sign, `From ${L(0)} to ${L(n - 1)} the change is ${d > 0 ? '+' : ''}${fmt(d)}.`, { bars: [0, n - 1] });
    }
    // "from 100 to 150" with no labels: find where those values sit
    if (!ids.length && plain.length >= 2) {
      const i = v.findIndex(x => same(plain[0], x, approx));
      const j = v.findIndex((x, k) => k > i && same(plain[1], x, approx));
      if (i < 0 || j < 0) return done(false, `The data does not go from ${plain[0].raw} to ${plain[1].raw}. ${pair(0)}, ${pair(n - 1)}.`, { bars: [0, n - 1] });
      [a, b] = [i, j];
    }

    const diff = v[b] - v[a], change = v[a] ? diff / Math.abs(v[a]) * 100 : null;
    const real = `${L(a)} to ${L(b)}: ${fmt(v[a])} to ${fmt(v[b])}` + (change === null ? '' : ` (${diff > 0 ? 'up' : diff < 0 ? 'down' : 'no change,'} ${pctText(change)})`);
    let ok = sign === 0 ? v.slice(a, b + 1).every(x => Math.abs(x - v[a]) <= Math.abs(v[a]) * 0.05) : Math.sign(diff) === sign;
    let why = real + '.';
    if (ok && sign && EVERY.test(text)) {
      for (let i = a + 1; i <= b; i++) if (Math.sign(v[i] - v[i - 1]) !== sign) { ok = false; why = `Not every step: ${L(i - 1)} to ${L(i)} goes ${fmt(v[i - 1])} to ${fmt(v[i])}.`; res.bars = [i - 1, i]; return done(false, why); }
    }
    if (ok && pct) ok = change !== null && Math.abs(Math.abs(change) - pct.value) <= (approx ? 3 : Math.max(pct.step / 2, 0.5));
    const values = [];
    for (const x of plain) {
      const lab = ids.length ? nearestLabel(x) : null;
      const cands = lab !== null && ids.length === 1 ? [lab, a, b] : [a, b];
      const at = cands.find(i => same(x, v[i], approx));
      if (at === undefined) { ok = false; why = `${x.raw} does not match. ${real}.`; } else values.push(at);
    }
    const whole = ok && a === 0 && b === n - 1;
    return done(ok, why, { bars: [a, b], values: ok ? values : [], facts: whole ? ['net'] : [] });
  }

  if (plain.length && ids.length) {
    const bad = [], good = [], used = new Set();
    for (const x of plain) {
      const free = labels.filter(l => !used.has(l.pos));
      if (!free.length) break;
      const l = free.reduce((p, q) => Math.abs(p.pos - x.pos) <= Math.abs(q.pos - x.pos) ? p : q);
      used.add(l.pos);
      (same(x, v[l.i], approx) ? good : bad).push({ i: l.i, x });
    }
    return bad.length ? done(false, bad.map(o => `${pair(o.i)}, not ${o.x.raw}`).join('; ') + '.', { bars: bad.map(o => o.i) })
      : done(true, good.map(o => pair(o.i)).join('; ') + '.', { bars: good.map(o => o.i), values: good.map(o => o.i) });
  }
  return res;
}

export function check(data, alt) {
  const { rows, title } = data, v = rows.map(r => r.value), n = v.length, L = i => rows[i].label;
  const claims = splitClaims(alt).map(t => judge(t, rows));
  const heard = new Set(), facts = new Set(), wrong = new Set();
  for (const c of claims) {
    if (c.verdict === 'right') { c.values.forEach(i => heard.add(i)); c.facts.forEach(f => facts.add(f)); }
    if (c.verdict === 'wrong') c.bars.forEach(i => wrong.add(i));
  }
  const hi = Math.max(...v), lo = Math.min(...v), iHi = v.indexOf(hi), iLo = v.indexOf(lo);
  const named = i => claims.some(c => c.verdict === 'right' && (c.values.includes(i) || findLabels(c.text, rows).some(l => l.i === i)));
  const turns = [];
  for (let i = 1; i < n - 1; i++) if ((v[i] - v[i - 1]) * (v[i + 1] - v[i]) < 0) turns.push(i);
  const net = v[n - 1] - v[0];
  const key = [];
  const add = (id, label, ok, missing, bars) => key.push({ id, label, ok, missing, bars });
  if (hi !== lo) {
    add('peak', 'Highest point', facts.has('peak') || heard.has(iHi), `${L(iHi)} is the highest, at ${fmt(hi)}.`, [iHi]);
    add('low', 'Lowest point', facts.has('low') || heard.has(iLo), `${L(iLo)} is the lowest, at ${fmt(lo)}.`, [iLo]);
  }
  add('ends', 'Start and end values', heard.has(0) && heard.has(n - 1), `It starts at ${fmt(v[0])} (${L(0)}) and ends at ${fmt(v[n - 1])} (${L(n - 1)}).`, [0, n - 1]);
  add('net', 'Overall direction', facts.has('net') || (heard.has(0) && heard.has(n - 1)),
    `Overall it ${net > 0 ? 'rises' : net < 0 ? 'falls' : 'ends where it began'}${net && v[0] ? ' by ' + pctText(net / Math.abs(v[0]) * 100) : ''}.`, [0, n - 1]);
  if (turns.length) {
    const lost = turns.filter(i => !named(i));
    add('turns', 'Changes of direction', !lost.length, `The line turns at ${lost.map(L).join(', ')}.`, lost);
  }
  const state = rows.map((_, i) => wrong.has(i) ? 'wrong' : (heard.has(i) || (facts.has('peak') && v[i] === hi) || (facts.has('low') && v[i] === lo)) ? 'heard' : 'silent');
  return { claims, key, state,
    wrong: claims.filter(c => c.verdict === 'wrong').length,
    unchecked: claims.filter(c => c.verdict === 'unchecked').length,
    told: key.filter(k => k.ok).length, total: key.length,
    suggestion: suggest(title, rows) };
}

export function suggest(title, rows) {
  const v = rows.map(r => r.value), n = v.length, L = i => rows[i].label;
  const hi = Math.max(...v), lo = Math.min(...v), net = v[n - 1] - v[0];
  let s = `Chart of ${title || 'values'} from ${L(0)} to ${L(n - 1)}. `;
  if (hi === lo) return s + `Every value is ${fmt(hi)}.`;
  s += `Highest: ${L(v.indexOf(hi))}, ${fmt(hi)}. Lowest: ${L(v.indexOf(lo))}, ${fmt(lo)}. `;
  s = s.replace(/(Highest|Lowest): ([^,]+), ([^.]+(?:\.\d+)?)\. /g, '$1 was $3 in $2. ');
  if (net && v[0]) s += `Overall ${net > 0 ? 'up' : 'down'} ${pctText(net / Math.abs(v[0]) * 100)} from ${fmt(v[0])} to ${fmt(v[n - 1])}. `;
  else s += `It starts at ${L(0)} with ${fmt(v[0])} and ends at ${L(n - 1)} with ${fmt(v[n - 1])}. `;
  if (n <= 12) s += `All values: ${rows.map(r => `${r.label} ${fmt(r.value)}`).join('; ')}.`;
  return s.trim();
}
