/* ============================================================
   Tiny SVG charts (no library). Time runs left → right.
   ============================================================ */
import { esc, moneyPlain, fmtDate } from './ui.js';

/** Draw at the real pixel width of the content area, so text keeps its true size. */
function chartWidth() {
  const main = typeof document !== 'undefined' && document.getElementById('main');
  const w = main ? main.clientWidth - 70 : 640;
  return Math.max(280, Math.min(1000, w || 640));
}

const short = (n) => {
  const a = Math.abs(n);
  if (a >= 1e6) return (n / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace(/\.0$/, '') + 'M';
  if (a >= 1e3) return Math.round(n / 1e3) + 'K';
  return String(Math.round(n));
};

function niceTicks(min, max, count = 4) {
  if (max === min) { max = min + 1; }
  const span = max - min;
  const step0 = span / count;
  const mag = Math.pow(10, Math.floor(Math.log10(step0)));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= step0) || step0;
  const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step;
  const out = []; for (let v = lo; v <= hi + step / 2; v += step) out.push(v);
  return out;
}

/**
 * series: [{ points:[{x:Date,y:Number}], color:'var(--c1)', dashed?, area? , label }]
 */
export function lineChart(series, { height = 180, yMinZero = false, xFormat, markers = [] } = {}) {
  const all = series.flatMap(s => s.points);
  if (all.length < 2) return '';
  const W = chartWidth(), H = height, L = 46, R = 12, T = 12, B = 26;
  const xs = all.map(p => +p.x), ys = all.map(p => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  let y0 = Math.min(...ys), y1 = Math.max(...ys);
  if (yMinZero) y0 = Math.min(0, y0);
  const pad = (y1 - y0) * 0.08 || Math.abs(y1) * 0.1 || 1;
  if (!yMinZero) y0 -= pad;
  y1 += pad;
  const ticks = niceTicks(y0, y1);
  y0 = ticks[0]; y1 = ticks[ticks.length - 1];
  const X = (v) => L + ((+v - x0) / ((x1 - x0) || 1)) * (W - L - R);
  const Y = (v) => T + (1 - (v - y0) / ((y1 - y0) || 1)) * (H - T - B);
  const fx = xFormat || (d => fmtDate(d, { month: 'short', year: '2-digit' }));

  const grid = ticks.map(t => `<line x1="${L}" x2="${W - R}" y1="${Y(t)}" y2="${Y(t)}" class="grid"/><text x="${L - 6}" y="${Y(t) + 4}" text-anchor="end" class="axis">${short(t)}</text>`).join('');
  const nX = Math.min(W < 400 ? 4 : 6, all.length);
  const xt = Array.from({ length: nX }, (_, i) => x0 + (i * (x1 - x0)) / (nX - 1 || 1));
  const xLabels = xt.map(v => `<text x="${X(v)}" y="${H - 6}" text-anchor="middle" class="axis">${esc(fx(new Date(v)))}</text>`).join('');

  const paths = series.map(s => {
    const pts = [...s.points].sort((a, b) => a.x - b.x);
    if (!pts.length) return '';
    const d = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join('');
    const area = s.area ? `<path d="${d}L${X(pts[pts.length - 1].x).toFixed(1)},${Y(y0)}L${X(pts[0].x).toFixed(1)},${Y(y0)}Z" fill="${s.color}" opacity=".10"/>` : '';
    const dots = s.dots ? pts.map(p => `<circle cx="${X(p.x)}" cy="${Y(p.y)}" r="3.5" fill="var(--surface)" stroke="${s.color}" stroke-width="2"><title>${esc(fmtDate(p.x))}: ${esc(moneyPlain(p.y))}</title></circle>`).join('') : '';
    return `${area}<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" ${s.dashed ? 'stroke-dasharray="5 5"' : ''}/>${dots}`;
  }).join('');
  const mk = markers.map(m => `<line x1="${X(m.x)}" x2="${X(m.x)}" y1="${T}" y2="${H - B}" class="marker"/><text x="${X(m.x) + 4}" y="${T + 10}" class="axis">${esc(m.label)}</text>`).join('');
  const legend = series.filter(s => s.label).length > 1
    ? `<div class="legend">${series.filter(s => s.label).map(s => `<span><i style="background:${s.color}"></i>${esc(s.label)}</span>`).join('')}</div>` : '';
  return `${legend}<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" style="direction:ltr">${grid}${xLabels}${mk}${paths}</svg>`;
}

/**
 * Grouped bars per label. groups: [{label, values:[n1, n2]}], colors: ['var(--pos)','var(--neg)']
 */
export function barChart(groups, { colors, names, height = 170 } = {}) {
  if (!groups.length) return '';
  const W = chartWidth(), H = height, L = 40, R = 8, T = 10, B = 24;
  const maxV = Math.max(1, ...groups.flatMap(g => g.values));
  const ticks = niceTicks(0, maxV, 3);
  const top = ticks[ticks.length - 1];
  const Y = (v) => T + (1 - v / top) * (H - T - B);
  const gw = (W - L - R) / groups.length;
  const k = groups[0].values.length;
  const bw = Math.min(16, (gw * 0.7) / k);
  const grid = ticks.map(t => `<line x1="${L}" x2="${W - R}" y1="${Y(t)}" y2="${Y(t)}" class="grid"/><text x="${L - 6}" y="${Y(t) + 4}" text-anchor="end" class="axis">${short(t)}</text>`).join('');
  const bars = groups.map((g, i) => {
    const cx = L + gw * i + gw / 2;
    const start = cx - (bw * k + 2 * (k - 1)) / 2;
    return g.values.map((v, j) => {
      const h = Math.max(0, (H - T - B) - (Y(v) - T));
      return `<rect class="bar" x="${start + j * (bw + 2)}" y="${Y(v)}" width="${bw}" height="${h}" rx="3" fill="${colors[j]}" style="transform-origin:0 ${H - B}px;animation-delay:${i * 30}ms"><title>${esc(g.label)} · ${esc(names ? names[j] : '')}: ${esc(moneyPlain(v))}</title></rect>`;
    }).join('') + `<text x="${cx}" y="${H - 6}" text-anchor="middle" class="axis${g.current ? ' axis-now' : ''}">${esc(gw < 34 && g.short ? g.short : g.label)}</text>`;
  }).join('');
  const legend = names ? `<div class="legend">${names.map((n, j) => `<span><i style="background:${colors[j]}"></i>${esc(n)}</span>`).join('')}</div>` : '';
  return `${legend}<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" style="direction:ltr">${grid}${bars}</svg>`;
}

/** Progress ring (0–100). */
export function ring(pctValue, { size = 92, stroke = 9, color = 'var(--accent)', label = '' } = {}) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, pctValue || 0));
  return `<div class="ring" style="width:${size}px;height:${size}px">
    <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" style="transform:rotate(-90deg)">
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--ring-bg)" stroke-width="${stroke}"/>
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round"
        class="ring-val" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - v / 100)}" style="--c:${c}"/>
    </svg>
    <div class="ring-label"><b>${Math.round(v)}%</b><span>${esc(label)}</span></div>
  </div>`;
}

/** Donut chart. segments: [{label, value, color}] */
export function donut(segments, { size = 168, stroke = 22, center = '', sub = '' } = {}) {
  const total = segments.reduce((a, x) => a + x.value, 0) || 1;
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, gap = segments.length > 1 ? 2 : 0;
  let acc = 0;
  const arcs = segments.map((x, i) => {
    const len = Math.max(0, (x.value / total) * c - gap);
    const off = -acc;
    acc += (x.value / total) * c;
    return `<circle class="donut-seg" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${x.color}" stroke-width="${stroke}"
      stroke-dasharray="${len} ${c - len}" stroke-dashoffset="${off}" style="animation-delay:${i * 60}ms"><title>${esc(x.label)}: ${esc(moneyPlain(x.value))}</title></circle>`;
  }).join('');
  return `<div class="donut" style="width:${size}px;height:${size}px">
    <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" style="transform:rotate(-90deg)" role="img">
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--surface-2)" stroke-width="${stroke}"/>${arcs}
    </svg>
    <div class="donut-center"><b>${center}</b><span>${esc(sub)}</span></div>
  </div>`;
}

/** Small trend line without axes. points: [{x:Date|number, y}] */
export function sparkline(points, { width = 280, height = 56, color = 'var(--accent)' } = {}) {
  if (!points || points.length < 2) return '';
  const xs = points.map(p => +p.x), ys = points.map(p => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(0, ...ys), y1 = Math.max(...ys) || 1;
  const X = (v) => 2 + ((v - x0) / ((x1 - x0) || 1)) * (width - 4);
  const Y = (v) => 4 + (1 - (v - y0) / ((y1 - y0) || 1)) * (height - 8);
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${X(+p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join('');
  const last = points[points.length - 1], first = points[0];
  return `<svg class="spark" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" style="direction:ltr" aria-hidden="true">
    <path d="${d}L${X(+last.x)},${height}L${X(+first.x)},${height}Z" fill="${color}" opacity=".12"/>
    <path class="spark-line" d="${d}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
    <circle cx="${X(+first.x)}" cy="${Y(first.y)}" r="3.5" fill="${color}"/>
  </svg>`;
}
