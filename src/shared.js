// Código compartido entre la ventana de configuración y la rueda.
const T = window.__TAURI__;
const invoke = (cmd, args, opts) => T.core.invoke(cmd, args, opts);

const COLORES = ['#ffb547', '#ff5a4e', '#ff7ac6', '#b68cff', '#8ec5ff', '#5ee0c2', '#c8f169', '#f3efe8'];
const MAX_POR_PAGINA = 8;

const CONFIG_BASE = {
  shortcut: 'Control+Alt+KeyQ',
  mode: 'hold',            // hold: mantener y soltar; toggle: pulsar y hacer clic
  master: 80,
  micVol: 100,
  micId: '', micLabel: '',
  denoise: true,           // RNNoise sobre tu voz (no sobre los audios)
  gate: false,             // puerta de ruido: silencio total cuando no hablas
  gateDb: -50,             // umbral de la puerta en dBFS
  outId: '', outLabel: '', // salida hacia Discord (CABLE Input)
  monitor: true,
  monVol: 70,
  monId: '', monLabel: '',
  overlap: true,           // varios audios a la vez
  toggleSame: true,        // volver a elegir un audio que suena lo corta
  pages: [{ name: 'Página 1', items: [] }],
};

function normalizar(raw) {
  const c = Object.assign({}, CONFIG_BASE, raw || {});
  c.denoise = c.denoise !== false;
  c.gate = !!c.gate;
  c.gateDb = clamp(Math.round(Number(c.gateDb)), -80, -20);
  if (!Array.isArray(c.pages) || !c.pages.length) c.pages = [{ name: 'Página 1', items: [] }];
  c.pages = c.pages.map((p, pi) => ({
    name: String(p.name || `Página ${pi + 1}`),
    items: (Array.isArray(p.items) ? p.items : []).slice(0, MAX_POR_PAGINA).map((it, i) => ({
      id: String(it.id || `${Date.now()}-${pi}-${i}`),
      name: String(it.name || 'Audio'),
      file: String(it.file || ''),
      vol: clamp(Number(it.vol ?? 100), 0, 150),
      color: /^#[0-9a-f]{6}$/i.test(it.color) ? it.color : COLORES[i % COLORES.length],
      start: Math.max(0, Number(it.start) || 0),
      end: Math.max(0, Number(it.end) || 0),
    })),
  }));
  return c;
}

async function cargarConfig() {
  let raw = {};
  try { raw = JSON.parse((await invoke('get_config')) || '{}'); } catch (e) { console.warn(e); }
  return normalizar(raw);
}

function clamp(v, a, b) { return Math.min(b, Math.max(a, isNaN(v) ? a : v)); }

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// "Control+Alt+KeyQ" -> "Ctrl + Alt + Q"
function atajoLegible(s) {
  return String(s).split('+').map(t => t
    .replace(/^Control$/, 'Ctrl').replace(/^Super$/, 'Win')
    .replace(/^Key([A-Z])$/, '$1').replace(/^Digit(\d)$/, '$1').replace(/^Numpad(\d)$/, 'Num $1')
  ).join(' + ');
}

/* ---------- Rueda (diseño A: gajos) ---------- */
const C = 300, R_EXT = 262, R_INT = 96;
const pol = (r, a) => [C + r * Math.cos(a), C + r * Math.sin(a)];

function sector(r0, r1, a0, a1, dx, dy) {
  const [x0, y0] = pol(r1, a0), [x1, y1] = pol(r1, a1), [x2, y2] = pol(r0, a1), [x3, y3] = pol(r0, a0);
  const L = a1 - a0 > Math.PI ? 1 : 0;
  return `M${x0 + dx} ${y0 + dy}A${r1} ${r1} 0 ${L} 1 ${x1 + dx} ${y1 + dy}L${x2 + dx} ${y2 + dy}A${r0} ${r0} 0 ${L} 0 ${x3 + dx} ${y3 + dy}Z`;
}
function arco(r, a0, a1) {
  const [x0, y0] = pol(r, a0), [x1, y1] = pol(r, a1);
  return `M${x0} ${y0}A${r} ${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${x1} ${y1}`;
}

// Índice del gajo bajo el punto (coordenadas de la rueda, 0..600) o -1 en el centro.
function gajoEn(x, y, n) {
  if (!n) return -1;
  const dx = x - C, dy = y - C;
  if (Math.hypot(dx, dy) < R_INT) return -1;
  const paso = 2 * Math.PI / n;
  let a = Math.atan2(dy, dx) + Math.PI / 2 + paso / 2;
  a = ((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  return Math.floor(a / paso) % n;
}

function dibujarRueda({ items, hover = -1, sonando = new Set(), pagina = '', pg = 0, paginas = 1, centro = '' }) {
  const n = items.length;
  let s = `<circle cx="${C}" cy="${C}" r="${R_EXT + 30}" fill="#131317" fill-opacity=".72"/>`;
  if (!n) {
    s += `<text x="${C}" y="${C - 6}" text-anchor="middle" font-size="22" font-weight="700">Sin audios</text>`;
    s += `<text x="${C}" y="${C + 22}" text-anchor="middle" font-size="16" opacity=".7">Agrégalos en la configuración</text>`;
    return s;
  }
  const paso = 2 * Math.PI / n;
  items.forEach((it, i) => {
    const a0 = -Math.PI / 2 - paso / 2 + i * paso + (n > 1 ? .012 : 0), a1 = a0 + paso - (n > 1 ? .024 : 0);
    const m = (a0 + a1) / 2, h = hover === i, p = sonando.has(it.id), lleno = h || p;
    const dx = h ? Math.cos(m) * 10 : 0, dy = h ? Math.sin(m) * 10 : 0;
    const tinta = lleno ? 'style="fill:#17120f"' : '';
    const d = n === 1
      ? `M${C} ${C - R_EXT}A${R_EXT} ${R_EXT} 0 1 1 ${C - .01} ${C - R_EXT}ZM${C} ${C - R_INT}A${R_INT} ${R_INT} 0 1 0 ${C + .01} ${C - R_INT}Z`
      : sector(R_INT, R_EXT, a0, a1, dx, dy);
    s += `<g data-i="${i}"><path d="${d}" fill="${it.color}" fill-opacity="${lleno ? .92 : .24}" stroke="${it.color}" stroke-opacity=".85" stroke-width="2" fill-rule="evenodd"/>`;
    const [lx, ly] = n === 1 ? [C, C - (R_INT + R_EXT) / 2] : pol((R_INT + R_EXT) / 2 + 8, m);
    const nombre = it.name.length > 14 ? it.name.slice(0, 13) + '…' : it.name;
    s += `<text x="${lx + dx}" y="${ly + dy - 6}" text-anchor="middle" font-size="22" font-weight="700" ${tinta}>${esc(nombre)}</text>`;
    s += `<text x="${lx + dx}" y="${ly + dy + 20}" text-anchor="middle" font-size="16" opacity=".75" ${tinta}>${i + 1} · ${it.vol}%</text>`;
    const fin = a0 + (a1 - a0) * Math.min(it.vol, 150) / 150;
    if (n > 1 && fin > a0 + .01) s += `<path d="${arco(R_EXT + 16, a0, fin)}" stroke="${it.color}" stroke-width="6" stroke-linecap="round" fill="none" transform="translate(${dx} ${dy})"/>`;
    s += `</g>`;
  });
  const it = items[hover];
  s += `<circle data-centro="1" cx="${C}" cy="${C}" r="${R_INT - 10}" fill="#17171d" stroke="#3a3a46"/>`;
  if (it) {
    s += `<text x="${C}" y="${C - 4}" text-anchor="middle" font-size="22" font-weight="700">${esc(it.name.length > 10 ? it.name.slice(0, 9) + '…' : it.name)}</text>`;
    s += `<text x="${C}" y="${C + 22}" text-anchor="middle" font-size="15" opacity=".7">volumen ${it.vol}%</text>`;
  } else {
    s += `<text x="${C}" y="${C - 4}" text-anchor="middle" font-size="19" font-weight="700">${esc(pagina.length > 11 ? pagina.slice(0, 10) + '…' : pagina)}</text>`;
    s += `<text x="${C}" y="${C + 20}" text-anchor="middle" font-size="14" opacity=".7">${esc(centro || (paginas > 1 ? `página ${pg + 1} de ${paginas}` : ''))}</text>`;
  }
  return s;
}
