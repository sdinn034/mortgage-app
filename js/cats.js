/* ============================================================
   Category look: an icon + a color for every category, so lists
   can be scanned at a glance. Custom categories get a stable
   color from their name.
   ============================================================ */
const MAP = {
  // expenses
  'משכנתא':   ['bank',     '#2563EB'],
  'ארנונה':   ['building', '#7C3AED'],
  'ועד בית':  ['users',    '#0891B2'],
  'ביטוח':    ['shield',   '#0D9488'],
  'חשמל':     ['bolt',     '#D97706'],
  'מים':      ['drop',     '#0284C7'],
  'גז':       ['flame',    '#EA580C'],
  'תחזוקה':   ['wrench',   '#64748B'],
  'שיפוץ':    ['hammer',   '#B45309'],
  // income
  'משכורת':   ['briefcase','#16A34A'],
  'שכירות':   ['key',      '#059669'],
  'בונוס':    ['sparkle',  '#65A30D'],
  // external
  'עזרה מההורים':   ['users',     '#D97706'],
  'הלוואה משפחתית': ['handshake', '#C2410C'],
  'מתנה':           ['gift',      '#DB2777'],
  'החזר להורים':    ['refresh',   '#9A3412'],
  // purchase costs
  'עורך דין':    ['scale',     '#4F46E5'],
  'תיווך':       ['handshake', '#0891B2'],
  'מס רכישה':    ['percent',   '#DC2626'],
  'שמאי':        ['file',      '#7C3AED'],
  'יועץ משכנתא': ['bank',      '#2563EB'],
  'ריהוט':       ['sofa',      '#A16207'],
  'אחר':         ['dots',      '#64748B'],
};
const PALETTE = ['#2563EB', '#7C3AED', '#0891B2', '#0D9488', '#D97706', '#DB2777', '#16A34A', '#EA580C', '#4F46E5', '#65A30D'];
const TYPE_ICON = { income: 'arrowDown', expense: 'tag', external: 'swap' };

function hash(s) { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); }

/** { icon, color } for a category name (type is a fallback for unknown names). */
export function catStyle(name, type) {
  const m = MAP[name];
  if (m) return { icon: m[0], color: m[1] };
  return { icon: TYPE_ICON[type] || 'tag', color: PALETTE[hash(name || type || '') % PALETTE.length] };
}
