// Motor de audio. Vive en la ventana de configuración (que se oculta, no se cierra).
//
// Ruta hacia Discord:  micrófono real ─┐
//                                      ├─► ctxOut ─► "CABLE Input" ─► Discord usa "CABLE Output"
//                      audios ─────────┘
// Monitor:             audios ─► ctxMon ─► tus audífonos (sin tu voz, para no oírte a ti mismo)
const Motor = (() => {
  let cfg = null;
  let ctxOut = null, ctxMon = null, outGain = null, monGain = null, micGain = null, micStream = null;
  const buffers = new Map();   // archivo -> Promise<AudioBuffer>
  const activos = new Map();   // id de audio -> [AudioBufferSourceNode]
  const oyentes = new Set();
  let estado = { ok: false, texto: 'Iniciando…' };

  const avisar = () => oyentes.forEach(f => f(estado, new Set(activos.keys())));
  const ponerEstado = (ok, texto) => { estado = { ok, texto }; avisar(); };

  async function cerrar() {
    detenerTodo();
    if (micStream) micStream.getTracks().forEach(t => t.stop());
    micStream = null;
    for (const c of [ctxOut, ctxMon]) if (c) try { await c.close(); } catch {}
    ctxOut = ctxMon = null;
  }

  async function elegirSalida(ctx, id) {
    if (!id) return;
    if (typeof ctx.setSinkId !== 'function') throw new Error('Este WebView no permite elegir dispositivo de salida');
    await ctx.setSinkId(id);
  }

  // (Re)arranca todo con la configuración actual: dispositivos, micrófono y volúmenes.
  async function iniciar(nueva) {
    cfg = nueva;
    await cerrar();
    buffers.clear();
    try {
      ctxOut = new AudioContext({ latencyHint: 'interactive' });
      await elegirSalida(ctxOut, cfg.outId);
      outGain = ctxOut.createGain(); outGain.connect(ctxOut.destination);
      micGain = ctxOut.createGain(); micGain.connect(ctxOut.destination);

      if (cfg.outId) {
        // Sin efectos del navegador: Discord ya aplica los suyos.
        micStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            deviceId: cfg.micId ? { exact: cfg.micId } : undefined,
            echoCancellation: false, noiseSuppression: false, autoGainControl: false,
          },
        });
        ctxOut.createMediaStreamSource(micStream).connect(micGain);
      }

      ctxMon = new AudioContext({ latencyHint: 'interactive' });
      await elegirSalida(ctxMon, cfg.monId);
      monGain = ctxMon.createGain(); monGain.connect(ctxMon.destination);

      volumenes(cfg);
      await Promise.all([ctxOut.resume(), ctxMon.resume()]);
      ponerEstado(!!cfg.outId, cfg.outId
        ? 'Activo: tu micrófono y los audios van a Discord'
        : 'Falta elegir la salida hacia Discord (CABLE Input). Por ahora solo suena en tus audífonos.');
    } catch (e) {
      console.error(e);
      ponerEstado(false, 'Error de audio: ' + (e && e.message ? e.message : e));
    }
  }

  function volumenes(c) {
    cfg = c;
    if (outGain) outGain.gain.value = c.master / 100;
    if (micGain) micGain.gain.value = c.micVol / 100;
    if (monGain) monGain.gain.value = (c.monitor ? c.monVol / 100 : 0) * (c.master / 100);
  }

  function buffer(file) {
    if (!buffers.has(file)) {
      const p = invoke('read_audio', { file })
        .then(ab => ctxOut.decodeAudioData(ab instanceof ArrayBuffer ? ab : new Uint8Array(ab).buffer));
      p.catch(() => buffers.delete(file));
      buffers.set(file, p);
    }
    return buffers.get(file);
  }

  async function duracion(file) {
    if (!ctxOut) return 0;
    try { return (await buffer(file)).duration; } catch { return 0; }
  }

  function detener(id) {
    for (const s of activos.get(id) || []) try { s.stop(); } catch {}
    activos.delete(id);
  }
  function detenerTodo() {
    for (const id of [...activos.keys()]) detener(id);
    avisar();
  }

  async function reproducir(it) {
    if (!ctxOut || !it || !it.file) return;
    if (cfg.toggleSame && activos.has(it.id)) { detener(it.id); avisar(); return; }
    if (!cfg.overlap) detenerTodo();
    let buf;
    try { buf = await buffer(it.file); } catch (e) { ponerEstado(false, `No se pudo leer «${it.name}»: ${e.message || e}`); return; }
    await Promise.all([ctxOut.resume(), ctxMon.resume()]);

    const ini = Math.min(it.start || 0, Math.max(0, buf.duration - .05));
    const dur = it.end > ini ? Math.min(it.end, buf.duration) - ini : undefined;
    // Si no hay salida a Discord, ctxOut es el altavoz por defecto: no lo dupliquemos con el monitor.
    const destinos = [[ctxOut, outGain]];
    if (cfg.outId && cfg.monitor) destinos.push([ctxMon, monGain]);

    const fuentes = destinos.map(([ctx, dest]) => {
      const src = ctx.createBufferSource(), g = ctx.createGain();
      src.buffer = buf;
      g.gain.value = it.vol / 100;
      src.connect(g); g.connect(dest);
      src.start(0, ini, dur);
      return src;
    });
    detener(it.id);
    activos.set(it.id, fuentes);
    fuentes[0].onended = () => { if (activos.get(it.id) === fuentes) { activos.delete(it.id); avisar(); } };
    avisar();
  }

  async function dispositivos() {
    // Las etiquetas solo aparecen después de dar permiso al micrófono.
    try { (await navigator.mediaDevices.getUserMedia({ audio: true })).getTracks().forEach(t => t.stop()); } catch {}
    const todos = await navigator.mediaDevices.enumerateDevices();
    return {
      entradas: todos.filter(d => d.kind === 'audioinput'),
      salidas: todos.filter(d => d.kind === 'audiooutput'),
    };
  }

  return {
    iniciar, volumenes, reproducir, detenerTodo, dispositivos, duracion,
    olvidar: file => buffers.delete(file),
    alCambiar: f => { oyentes.add(f); f(estado, new Set(activos.keys())); },
  };
})();
