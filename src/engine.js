// Motor de audio. Vive en la ventana de configuración (que se oculta, no se cierra).
//
// Ruta hacia Discord:  micrófono real ─► quitar ruido ─► puerta ─┐
//                                                                ├─► limitador ─► "CABLE Input" ─► Discord usa "CABLE Output"
//                      audios ───────────────────────────────────┘
// Monitor:             audios ─► limitador ─► tus audífonos (sin tu voz, para no oírte a ti mismo)
const Motor = (() => {
  let cfg = null;
  let ctxOut = null, ctxMon = null, outGain = null, monGain = null, micGain = null, micStream = null;
  let micNodos = [], medidor = null, ruidoListo = null;
  const buffers = new Map();   // archivo -> Promise<AudioBuffer>
  const activos = new Map();   // id de audio -> [AudioBufferSourceNode]
  const oyentes = new Set();
  let estado = { ok: false, texto: 'Iniciando…' };

  const avisar = () => oyentes.forEach(f => f(estado, new Set(activos.keys())));
  const ponerEstado = (ok, texto) => { estado = { ok, texto }; avisar(); };

  async function cerrar() {
    detenerTodo();
    soltarMic();
    for (const c of [ctxOut, ctxMon]) if (c) try { await c.close(); } catch {}
    ctxOut = ctxMon = null;
    ruidoListo = null;
  }

  async function elegirSalida(ctx, id) {
    if (!id) return;
    if (typeof ctx.setSinkId !== 'function') throw new Error('Este WebView no permite elegir dispositivo de salida');
    await ctx.setSinkId(id);
  }

  // Limitador al final de cada salida: evita que voz + audios fuertes saturen y se distorsionen.
  function limitador(ctx) {
    const l = ctx.createDynamicsCompressor();
    l.threshold.value = -3; l.knee.value = 0; l.ratio.value = 20;
    l.attack.value = 0.002; l.release.value = 0.12;
    l.connect(ctx.destination);
    return l;
  }

  // Carga RNNoise y la puerta de ruido (archivos locales, sin internet) una sola vez por contexto.
  function cargarFiltros() {
    if (!ruidoListo) {
      const base = new URL('vendor/web-noise-suppressor/', location.href).href;
      ruidoListo = (async () => {
        const lib = await import(base + 'index.js');
        const [wasm] = await Promise.all([
          lib.loadRnnoise({ url: base + 'rnnoise.wasm', simdUrl: base + 'rnnoise_simd.wasm' }),
          ctxOut.audioWorklet.addModule(base + 'rnnoise/workletProcessor.js'),
          ctxOut.audioWorklet.addModule(base + 'noiseGate/workletProcessor.js'),
        ]);
        return { lib, wasm };
      })();
      ruidoListo.catch(() => { ruidoListo = null; });
    }
    return ruidoListo;
  }

  function soltarMic() {
    for (const n of micNodos) try { n.disconnect(); } catch {}
    micNodos = [];
    medidor = null;
    if (micStream) micStream.getTracks().forEach(t => t.stop());
    micStream = null;
  }

  // Cadena del micrófono: mic ─► [RNNoise] ─► [puerta de ruido] ─► medidor ─► volumen de voz ─► mezcla.
  // Los audios no pasan por aquí, así que el filtro nunca los corta.
  async function armarMic() {
    soltarMic();
    if (!ctxOut || !cfg.outId) return;
    micStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: cfg.micId ? { exact: cfg.micId } : undefined,
        channelCount: 1,
        echoCancellation: false, noiseSuppression: false, autoGainControl: false,
      },
    });
    let nodo = ctxOut.createMediaStreamSource(micStream);
    micNodos.push(nodo);
    let antesDePuerta = nodo;
    if (cfg.denoise || cfg.gate) {
      try {
        const { lib, wasm } = await cargarFiltros();
        if (cfg.denoise) {
          const rn = new lib.RnnoiseWorkletNode(ctxOut, { wasmBinary: wasm, maxChannels: 1 });
          nodo.connect(rn); nodo = rn; micNodos.push(rn);
        }
        antesDePuerta = nodo;
        if (cfg.gate) {
          const g = new lib.NoiseGateWorkletNode(ctxOut, {
            openThreshold: cfg.gateDb, closeThreshold: cfg.gateDb - 6, holdMs: 250, maxChannels: 1,
          });
          nodo.connect(g); nodo = g; micNodos.push(g);
        }
      } catch (e) {
        console.error(e);
        ponerEstado(false, 'No se pudo cargar el filtro de ruido: ' + (e && e.message ? e.message : e));
      }
    }
    nodo.connect(micGain);
    // El medidor va antes de la puerta: así se ve tu nivel real para elegir el umbral.
    medidor = ctxOut.createAnalyser(); medidor.fftSize = 1024;
    antesDePuerta.connect(medidor);
    micNodos.push(medidor);
  }

  // Nivel del micrófono en dBFS (tras quitar ruido, antes de la puerta), para ajustar el umbral.
  function nivelMic() {
    if (!medidor) return -100;
    const d = new Float32Array(medidor.fftSize);
    medidor.getFloatTimeDomainData(d);
    let s = 0; for (const v of d) s += v * v;
    return Math.max(-100, 20 * Math.log10(Math.sqrt(s / d.length) || 1e-5));
  }

  // (Re)arranca todo con la configuración actual: dispositivos, micrófono y volúmenes.
  async function iniciar(nueva) {
    cfg = nueva;
    await cerrar();
    buffers.clear();
    try {
      // RNNoise trabaja a 48 kHz.
      ctxOut = new AudioContext({ latencyHint: 'interactive', sampleRate: 48000 });
      await elegirSalida(ctxOut, cfg.outId);
      const finOut = limitador(ctxOut);
      outGain = ctxOut.createGain(); outGain.connect(finOut);
      micGain = ctxOut.createGain(); micGain.connect(finOut);
      await armarMic();

      ctxMon = new AudioContext({ latencyHint: 'interactive' });
      await elegirSalida(ctxMon, cfg.monId);
      monGain = ctxMon.createGain(); monGain.connect(limitador(ctxMon));

      volumenes(cfg);
      await Promise.all([ctxOut.resume(), ctxMon.resume()]);
      if (!estado.texto.startsWith('No se pudo cargar')) {
        ponerEstado(!!cfg.outId, cfg.outId
          ? 'Activo: tu micrófono y los audios van a Discord'
          : 'Falta elegir la salida hacia Discord (CABLE Input). Por ahora solo suena en tus audífonos.');
      }
    } catch (e) {
      console.error(e);
      ponerEstado(false, 'Error de audio: ' + (e && e.message ? e.message : e));
    }
  }

  // Cambiar filtros o umbral solo rehace la cadena del micrófono, sin cortar los audios.
  async function filtros(c) {
    cfg = c;
    try { await armarMic(); } catch (e) { ponerEstado(false, 'Error de micrófono: ' + (e.message || e)); }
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
    iniciar, volumenes, filtros, nivelMic, reproducir, detenerTodo, dispositivos, duracion,
    olvidar: file => buffers.delete(file),
    alCambiar: f => { oyentes.add(f); f(estado, new Set(activos.keys())); },
  };
})();
