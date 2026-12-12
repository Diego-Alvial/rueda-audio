// Ventana de configuración: lista de audios, ajustes y motor de audio.
{
  const $ = id => document.getElementById(id);
  let cfg = normalizar({});
  let pg = 0, hover = -1, sonando = new Set(), pendiente = null, grabando = false;

  const pagina = () => cfg.pages[pg];

  /* ---------- guardar ---------- */
  function guardar() {
    clearTimeout(pendiente);
    pendiente = setTimeout(async () => {
      pendiente = null;
      try { await invoke('save_config', { json: JSON.stringify(cfg) }); } catch (e) { console.error(e); }
    }, 300);
  }

  /* ---------- páginas y lista ---------- */
  function pintarPaginas() {
    $('pags').innerHTML = cfg.pages.map((p, i) =>
      `<button class="pag ${i === pg ? 'on' : ''}" data-pg="${i}">${esc(p.name)}</button>`).join('') +
      `<button class="pag" data-pg="nueva" aria-label="Nueva página">+ Página</button>`;
    $('pagNombre').value = pagina().name;
    $('pagBorrar').disabled = cfg.pages.length < 2;
  }

  function pintarLista() {
    const its = pagina().items;
    if (!its.length) {
      $('lista').innerHTML = `<div class="vacio">Esta página no tiene audios.<br>Usa «Agregar audios» o arrastra archivos aquí.</div>`;
      return;
    }
    $('lista').innerHTML = its.map((it, i) => `
      <div class="it ${sonando.has(it.id) ? 'on' : ''}" data-i="${i}">
        <span class="agarre" title="Arrastra para reordenar" aria-label="Arrastra para reordenar ${esc(it.name)}">⋮⋮</span>
        <span class="num">${i + 1}</span>
        <input type="color" data-k="color" value="${it.color}" aria-label="Color">
        <input type="text" data-k="name" value="${esc(it.name)}" maxlength="30" aria-label="Nombre">
        <input type="range" data-k="vol" min="0" max="150" step="5" value="${it.vol}" style="--c:${it.color};--p:${it.vol / 1.5}%" aria-label="Volumen de ${esc(it.name)}">
        <span class="pct">${it.vol}%</span>
        <button class="btn ico" data-a="play" title="Probar" aria-label="Probar">▶</button>
        <span class="acc">
          <button class="btn ico" data-a="up" title="Subir" aria-label="Subir" ${i ? '' : 'disabled'}>↑</button>
          <button class="btn ico" data-a="down" title="Bajar" aria-label="Bajar" ${i < its.length - 1 ? '' : 'disabled'}>↓</button>
          <button class="btn ico" data-a="del" title="Quitar" aria-label="Quitar">✕</button>
        </span>
        <span class="rec">Recortar: inicio <input type="number" data-k="start" min="0" step="0.1" value="${it.start}"> s,
          fin <input type="number" data-k="end" min="0" step="0.1" value="${it.end || ''}" placeholder="final"> s
          <span data-dur></span></span>
      </div>`).join('');
    its.forEach(async (it, i) => {
      const d = await Motor.duracion(it.file);
      const el = $('lista').querySelector(`[data-i="${i}"] [data-dur]`);
      if (el && d) el.textContent = `· dura ${d.toFixed(1)} s`;
    });
  }

  function pintarRueda() {
    $('prev').innerHTML = dibujarRueda({ items: pagina().items, hover, sonando, pagina: pagina().name, pg, paginas: cfg.pages.length });
  }

  function pintarTodo() { pintarPaginas(); pintarLista(); pintarRueda(); pintarAjustes(); }

  $('pags').addEventListener('click', e => {
    const b = e.target.closest('[data-pg]'); if (!b) return;
    if (b.dataset.pg === 'nueva') { cfg.pages.push({ name: `Página ${cfg.pages.length + 1}`, items: [] }); pg = cfg.pages.length - 1; guardar(); }
    else pg = +b.dataset.pg;
    hover = -1; pintarTodo();
  });
  $('pagNombre').addEventListener('input', e => { pagina().name = e.target.value || `Página ${pg + 1}`; pintarPaginas(); pintarRueda(); guardar(); });
  $('pagBorrar').addEventListener('click', async () => {
    if (cfg.pages.length < 2) return;
    for (const it of pagina().items) await borrarArchivo(it.file);
    cfg.pages.splice(pg, 1); pg = Math.max(0, pg - 1); guardar(); pintarTodo();
  });

  $('lista').addEventListener('input', e => {
    const k = e.target.dataset.k, row = e.target.closest('[data-i]'); if (!k || !row) return;
    const it = pagina().items[+row.dataset.i];
    if (k === 'vol') {
      it.vol = +e.target.value;
      e.target.style.setProperty('--p', it.vol / 1.5 + '%');
      row.querySelector('.pct').textContent = it.vol + '%';
    } else if (k === 'color') { it.color = e.target.value; e.target.closest('.it').querySelector('[data-k=vol]').style.setProperty('--c', it.color); }
    else if (k === 'name') it.name = e.target.value || 'Audio';
    else it[k] = Math.max(0, parseFloat(e.target.value) || 0);
    pintarRueda(); guardar();
  });

  $('lista').addEventListener('click', async e => {
    const b = e.target.closest('[data-a]'), row = e.target.closest('[data-i]'); if (!b || !row) return;
    const its = pagina().items, i = +row.dataset.i;
    if (b.dataset.a === 'play') Motor.reproducir(its[i]);
    if (b.dataset.a === 'up' && i > 0) [its[i - 1], its[i]] = [its[i], its[i - 1]];
    if (b.dataset.a === 'down' && i < its.length - 1) [its[i + 1], its[i]] = [its[i], its[i + 1]];
    if (b.dataset.a === 'del') { await borrarArchivo(its[i].file); its.splice(i, 1); }
    if (b.dataset.a !== 'play') { guardar(); pintarLista(); pintarRueda(); }
  });

  async function borrarArchivo(file) {
    Motor.olvidar(file);
    try { await invoke('delete_audio', { file }); } catch (e) { console.warn(e); }
  }

  /* ---------- reordenar arrastrando ---------- */
  let arrastre = null; // { i: origen, j: destino, y0, h, centros, fila, filas }

  $('lista').addEventListener('pointerdown', e => {
    const asa = e.target.closest('.agarre'); if (!asa || arrastre) return;
    e.preventDefault();
    const fila = asa.closest('.it');
    const filas = [...$('lista').querySelectorAll('.it')];
    const rects = filas.map(f => f.getBoundingClientRect());
    const i = +fila.dataset.i;
    arrastre = { i, j: i, y0: e.clientY, h: rects[i].height, centros: rects.map(r => r.top + r.height / 2), fila, filas };
    fila.classList.add('arrastrando');
    document.body.classList.add('reordenando');
    window.addEventListener('pointermove', moverArrastre);
    window.addEventListener('pointerup', () => soltarArrastre(true), { once: true });
    window.addEventListener('pointercancel', () => soltarArrastre(false), { once: true });
  });

  function moverArrastre(e) {
    if (!arrastre) return;
    const { i, y0, h, centros, fila, filas } = arrastre;
    const dy = e.clientY - y0, centro = centros[i] + dy;
    let j = i;
    while (j > 0 && centro < centros[j - 1]) j--;
    while (j < filas.length - 1 && centro > centros[j + 1]) j++;
    arrastre.j = j;
    fila.style.transform = `translateY(${dy}px)`;
    filas.forEach((f, k) => {
      if (k === i) return;
      const d = k > i && k <= j ? -h : (k >= j && k < i ? h : 0);
      f.style.transform = d ? `translateY(${d}px)` : '';
    });
  }

  function soltarArrastre(aplica) {
    window.removeEventListener('pointermove', moverArrastre);
    if (!arrastre) return;
    const { i, j } = arrastre;
    arrastre = null;
    document.body.classList.remove('reordenando');
    if (aplica && j !== i) {
      const its = pagina().items;
      its.splice(j, 0, its.splice(i, 1)[0]);
      guardar();
    }
    pintarLista();
    pintarRueda();
  }

  /* ---------- agregar audios ---------- */
  function paginaConEspacio() {
    if (pagina().items.length < MAX_POR_PAGINA) return pg;
    const i = cfg.pages.findIndex(p => p.items.length < MAX_POR_PAGINA);
    if (i >= 0) return i;
    cfg.pages.push({ name: `Página ${cfg.pages.length + 1}`, items: [] });
    return cfg.pages.length - 1;
  }

  function agregar(file, nombre) {
    const destino = paginaConEspacio(), p = cfg.pages[destino];
    p.items.push({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: nombre.replace(/\.[^.]+$/, '').slice(0, 30) || 'Audio',
      file, vol: 100, color: COLORES[p.items.length % COLORES.length], start: 0, end: 0,
    });
    pg = destino;
  }

  $('agregar').addEventListener('click', () => $('archivos').click());
  $('archivos').addEventListener('change', async e => {
    for (const f of e.target.files) {
      try {
        const ext = (f.name.match(/\.([^.]+)$/) || [, 'mp3'])[1];
        const file = await invoke('save_audio', new Uint8Array(await f.arrayBuffer()), { headers: { 'x-ext': ext } });
        agregar(file, f.name);
      } catch (err) { mostrarEstado(false, `No se pudo agregar «${f.name}»: ${err}`); }
    }
    e.target.value = '';
    guardar(); pintarTodo();
  });

  T.webview.getCurrentWebview().onDragDropEvent(async ev => {
    const t = ev.payload.type;
    document.body.classList.toggle('drop', t === 'enter' || t === 'over');
    if (t !== 'drop') return;
    for (const path of ev.payload.paths) {
      try { agregar(await invoke('import_audio', { path }), path.split(/[\\/]/).pop()); }
      catch (err) { mostrarEstado(false, String(err)); }
    }
    guardar(); pintarTodo();
  });

  /* ---------- vista previa ---------- */
  function puntoPrev(e) {
    const r = $('prev').getBoundingClientRect();
    return [(e.clientX - r.left) * 600 / r.width, (e.clientY - r.top) * 600 / r.height];
  }
  $('prev').addEventListener('pointermove', e => { const h = gajoEn(...puntoPrev(e), pagina().items.length); if (h !== hover) { hover = h; pintarRueda(); } });
  $('prev').addEventListener('pointerleave', () => { hover = -1; pintarRueda(); });
  $('prev').addEventListener('click', e => { const i = gajoEn(...puntoPrev(e), pagina().items.length); if (i >= 0) Motor.reproducir(pagina().items[i]); else Motor.detenerTodo(); });
  $('prev').addEventListener('wheel', e => {
    const it = pagina().items[hover]; if (!it) return;
    e.preventDefault();
    it.vol = clamp(it.vol + (e.deltaY < 0 ? 5 : -5), 0, 150);
    pintarRueda(); pintarLista(); guardar();
  }, { passive: false });

  /* ---------- ajustes ---------- */
  function pintarAjustes() {
    $('atajo').textContent = grabando ? 'Pulsa la combinación…' : atajoLegible(cfg.shortcut);
    $('atajo').classList.toggle('grabando', grabando);
    $('modo').value = cfg.mode;
    $('overlap').checked = cfg.overlap;
    $('toggleSame').checked = cfg.toggleSame;
    $('monitor').checked = cfg.monitor;
    $('denoise').checked = cfg.denoise;
    $('gate').checked = cfg.gate;
    $('gateDb').value = cfg.gateDb;
    $('gateDb').disabled = !cfg.gate;
    $('gateDbV').textContent = cfg.gateDb + ' dB';
    $('gateDb').style.setProperty('--p', ((cfg.gateDb + 80) / 60 * 100) + '%');
    $('marca').style.left = ((cfg.gateDb + 80) / 60 * 100) + '%';
    $('marca').hidden = !cfg.gate;
    for (const k of ['master', 'micVol', 'monVol']) {
      $(k).value = cfg[k];
      $(k).style.setProperty('--p', (cfg[k] / $(k).max * 100) + '%');
      $(k + 'V').textContent = cfg[k] + '%';
    }
  }

  for (const k of ['master', 'micVol', 'monVol']) {
    $(k).addEventListener('input', e => { cfg[k] = +e.target.value; pintarAjustes(); Motor.volumenes(cfg); guardar(); });
  }
  for (const k of ['overlap', 'toggleSame', 'monitor']) {
    $(k).addEventListener('change', e => { cfg[k] = e.target.checked; Motor.volumenes(cfg); guardar(); });
  }
  for (const k of ['denoise', 'gate']) {
    $(k).addEventListener('change', e => { cfg[k] = e.target.checked; pintarAjustes(); Motor.filtros(cfg); guardar(); });
  }
  let umbral = null;
  $('gateDb').addEventListener('input', e => {
    cfg.gateDb = +e.target.value; pintarAjustes(); guardar();
    clearTimeout(umbral); umbral = setTimeout(() => Motor.filtros(cfg), 250);
  });

  // Medidor del micrófono (de -80 a -20 dB, igual que el umbral).
  (function medir() {
    if (!document.hidden) $('nivel').style.width = clamp((Motor.nivelMic() + 80) / 60 * 100, 0, 100) + '%';
    requestAnimationFrame(medir);
  })();

  $('modo').addEventListener('change', async e => { cfg.mode = e.target.value; await aplicarAtajo(cfg.shortcut); guardar(); });

  async function aplicarAtajo(nuevo) {
    try {
      await invoke('set_shortcut', { shortcut: nuevo, mode: cfg.mode });
      cfg.shortcut = nuevo; $('atajoErr').hidden = true; return true;
    } catch (err) {
      $('atajoErr').textContent = String(err); $('atajoErr').hidden = false;
      try { await invoke('set_shortcut', { shortcut: cfg.shortcut, mode: cfg.mode }); } catch {}
      return false;
    }
  }

  $('atajo').addEventListener('click', () => { grabando = true; pintarAjustes(); });
  document.addEventListener('keydown', async e => {
    if (!grabando) return;
    e.preventDefault();
    if (e.key === 'Escape') { grabando = false; return pintarAjustes(); }
    if (['Control', 'Alt', 'Shift', 'Meta', 'OS'].includes(e.key)) return;
    const mods = [e.ctrlKey && 'Control', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Super'].filter(Boolean);
    if (!mods.length && !/^F\d+$/.test(e.code)) {
      $('atajoErr').textContent = 'Usa al menos Ctrl, Alt, Shift o Win, o una tecla F1–F24.'; $('atajoErr').hidden = false; return;
    }
    grabando = false;
    if (await aplicarAtajo([...mods, e.code].join('+'))) guardar();
    pintarAjustes();
  });

  /* ---------- dispositivos ---------- */
  function buscar(lista, id, label) {
    return lista.find(d => d.deviceId === id) || (label && lista.find(d => d.label === label)) || null;
  }

  async function pintarDispositivos() {
    const { entradas, salidas } = await Motor.dispositivos();
    const opts = (lista, vacio) => `<option value="">${vacio}</option>` +
      lista.filter(d => d.deviceId !== 'default' && d.deviceId !== 'communications')
        .map(d => `<option value="${esc(d.deviceId)}">${esc(d.label || 'Dispositivo sin nombre')}</option>`).join('');

    const mic = buscar(entradas, cfg.micId, cfg.micLabel);
    let out = buscar(salidas, cfg.outId, cfg.outLabel);
    const mon = buscar(salidas, cfg.monId, cfg.monLabel);
    if (!out && !cfg.outId) out = salidas.find(d => /CABLE Input/i.test(d.label)) || null;

    cfg.micId = mic ? mic.deviceId : ''; cfg.micLabel = mic ? mic.label : '';
    cfg.outId = out ? out.deviceId : ''; cfg.outLabel = out ? out.label : '';
    cfg.monId = mon ? mon.deviceId : ''; cfg.monLabel = mon ? mon.label : '';

    $('mic').innerHTML = opts(entradas, 'Predeterminado de Windows'); $('mic').value = cfg.micId;
    $('out').innerHTML = opts(salidas, 'Ninguna (no llega a Discord)'); $('out').value = cfg.outId;
    $('mon').innerHTML = opts(salidas, 'Predeterminado de Windows'); $('mon').value = cfg.monId;

    const avisos = [];
    if (!salidas.some(d => /CABLE Input/i.test(d.label))) avisos.push('No encuentro VB-CABLE. Instálalo para que Discord escuche los audios.');
    if (/CABLE/i.test(cfg.micLabel)) avisos.push('Tu micrófono no debe ser un dispositivo CABLE: elige tu micrófono real.');
    if (cfg.outId && cfg.outId === cfg.monId) avisos.push('La salida a Discord y los audífonos son el mismo dispositivo.');
    $('outAviso').textContent = avisos.join(' '); $('outAviso').hidden = !avisos.length;
  }

  async function cambiarDispositivo(k, sel) {
    cfg[k + 'Id'] = sel.value;
    cfg[k + 'Label'] = sel.value ? sel.options[sel.selectedIndex].textContent : '';
    guardar();
    await pintarDispositivos();
    await Motor.iniciar(cfg);
  }
  $('mic').addEventListener('change', e => cambiarDispositivo('mic', e.target));
  $('out').addEventListener('change', e => cambiarDispositivo('out', e.target));
  $('mon').addEventListener('change', e => cambiarDispositivo('mon', e.target));
  $('refrescar').addEventListener('click', async () => { await pintarDispositivos(); await Motor.iniciar(cfg); pintarLista(); });
  navigator.mediaDevices.addEventListener('devicechange', () => pintarDispositivos());

  /* ---------- estado y eventos ---------- */
  function mostrarEstado(ok, texto) {
    $('estado').classList.toggle('ok', ok);
    $('estadoTxt').textContent = texto;
  }
  Motor.alCambiar((est, ids) => {
    mostrarEstado(est.ok, est.texto);
    sonando = ids;
    pintarRueda();
    $('lista').querySelectorAll('[data-i]').forEach(r => r.classList.toggle('on', !!pagina().items[+r.dataset.i] && ids.has(pagina().items[+r.dataset.i].id)));
    T.event.emit('sonando', [...ids]);
  });

  $('detener').addEventListener('click', () => Motor.detenerTodo());
  T.event.listen('detener', () => Motor.detenerTodo());
  T.event.listen('reproducir', e => {
    const { page, index } = e.payload || {};
    const it = cfg.pages[page] && cfg.pages[page].items[index];
    if (it) Motor.reproducir(it);
  });
  // La rueda puede cambiar volúmenes; recargamos si no hay cambios nuestros sin guardar.
  T.event.listen('config-cambiada', async () => {
    if (pendiente) return;
    const nueva = await cargarConfig();
    if (JSON.stringify(nueva.pages) !== JSON.stringify(cfg.pages)) {
      cfg.pages = nueva.pages; pg = Math.min(pg, cfg.pages.length - 1);
      pintarLista(); pintarRueda();
    }
  });

  /* ---------- inicio ---------- */
  (async () => {
    cfg = await cargarConfig();
    pintarTodo();
    await aplicarAtajo(cfg.shortcut);
    try { await pintarDispositivos(); } catch (e) { mostrarEstado(false, 'No se pudo leer los dispositivos de audio: ' + e); }
    await Motor.iniciar(cfg);
    guardar();
    pintarLista();
  })();
}
