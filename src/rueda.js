// Ventana superpuesta: transparente, siempre encima, se muestra con el atajo global.
{
  const svg = document.getElementById('svg');
  let cfg = normalizar({}), pg = 0, hover = -1, abierta = false, sonando = new Set(), guardar = null;

  const items = () => (cfg.pages[pg] || cfg.pages[0]).items;

  function dibujar() {
    pg = Math.min(pg, cfg.pages.length - 1);
    const p = cfg.pages[pg];
    svg.innerHTML = dibujarRueda({
      items: p.items, hover, sonando, pagina: p.name, pg, paginas: cfg.pages.length,
      centro: cfg.pages.length > 1 ? `◀ ${pg + 1}/${cfg.pages.length} ▶` : 'clic: detener todo',
    });
    document.body.classList.toggle('abierta', abierta);
  }

  async function recargar() { cfg = await cargarConfig(); dibujar(); }

  function cerrar() {
    abierta = false; hover = -1; dibujar();
    invoke('hide_rueda');
  }
  function elegir(i) {
    const it = items()[i];
    if (it) T.event.emit('reproducir', { page: pg, index: i });
    cerrar();
  }

  // Coordenadas de pantalla -> coordenadas de la rueda (0..600).
  function punto(e) {
    const r = svg.getBoundingClientRect(), k = Math.min(r.width, r.height) / 600;
    return [(e.clientX - (r.left + r.width / 2)) / k + 300, (e.clientY - (r.top + r.height / 2)) / k + 300];
  }

  document.addEventListener('pointermove', e => {
    if (!abierta) return;
    const [x, y] = punto(e), h = gajoEn(x, y, items().length);
    if (h !== hover) { hover = h; dibujar(); }
  });

  document.addEventListener('click', e => {
    if (!abierta) return;
    const [x, y] = punto(e), d = Math.hypot(x - 300, y - 300);
    if (d > 300) return cerrar();
    if (d < 86) {
      if (cfg.pages.length > 1) { cambiarPagina(x < 300 ? -1 : 1); return; }
      T.event.emit('detener'); return cerrar();
    }
    const i = gajoEn(x, y, items().length);
    if (i >= 0) elegir(i);
  });

  document.addEventListener('contextmenu', e => { e.preventDefault(); T.event.emit('detener'); cerrar(); });

  // Ruedita del mouse: sobre un audio cambia su volumen; en el centro cambia de página.
  document.addEventListener('wheel', e => {
    if (!abierta) return;
    e.preventDefault();
    const it = items()[hover];
    if (!it) return cambiarPagina(e.deltaY > 0 ? 1 : -1);
    it.vol = clamp(it.vol + (e.deltaY < 0 ? 5 : -5), 0, 150);
    dibujar();
    clearTimeout(guardar);
    guardar = setTimeout(() => invoke('save_config', { json: JSON.stringify(cfg) }), 400);
  }, { passive: false });

  function cambiarPagina(d) {
    const n = cfg.pages.length;
    pg = (pg + d + n) % n; hover = -1; dibujar();
  }

  document.addEventListener('keydown', e => {
    if (!abierta) return;
    if (e.key === 'Escape') return cerrar();
    if (/^[1-8]$/.test(e.key)) return elegir(+e.key - 1);
    if (e.key === 'ArrowRight' || e.key === 'Tab') { e.preventDefault(); cambiarPagina(e.shiftKey ? -1 : 1); }
    if (e.key === 'ArrowLeft') cambiarPagina(-1);
  });

  window.addEventListener('blur', () => { if (abierta && cfg.mode === 'toggle') cerrar(); });

  T.event.listen('rueda-abrir', async () => { await recargar(); abierta = true; hover = -1; dibujar(); });
  T.event.listen('rueda-soltar', () => { if (!abierta) return; hover >= 0 ? elegir(hover) : cerrar(); });
  T.event.listen('rueda-cerrar', cerrar);
  T.event.listen('config-cambiada', recargar);
  T.event.listen('sonando', e => { sonando = new Set(e.payload || []); if (abierta) dibujar(); });

  recargar();
}
