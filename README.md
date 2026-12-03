# Rueda de audio

Rueda radial de audios para Discord. Mantienes un atajo de teclado, aparece la rueda donde está el mouse, apuntas a un audio, sueltas y suena por tu micrófono.

## Qué hace

- Atajo global configurable (por defecto `Ctrl + Alt + Q`), en modo «mantener y soltar» o «pulsar y hacer clic».
- Hasta 8 audios por página y varias páginas (en la rueda: ruedita del mouse en el centro, flechas o Tab).
- Volumen por audio (0 a 150 %), volumen maestro, volumen de tu voz y volumen del monitor.
- Monitor: escuchas los audios en tus audífonos (sin tu voz).
- Recorte de inicio y fin, color por audio, orden, arrastrar y soltar archivos.
- Detener todo: botón, clic derecho en la rueda, clic al centro o menú de la bandeja.
- Teclas 1 a 8 con la rueda abierta.

## Cómo llega el audio a Discord

```
micrófono real ─┐
                ├─► app (mezcla) ─► CABLE Input ─► Discord: entrada = CABLE Output
audios ─────────┘
audios ─► tus audífonos (monitor)
```

1. Instala [VB-CABLE](https://vb-audio.com/Cable/) (gratuito) y reinicia.
2. En la app, «Salida a Discord» = **CABLE Input** (se elige solo si lo encuentra) y «Tu micrófono» = tu micrófono real.
3. En Discord, Ajustes de voz y vídeo, Dispositivo de entrada = **CABLE Output**. Si los audios se cortan, desactiva la supresión de ruido de Discord.

## Requisitos para compilar (Windows)

1. [Requisitos de Tauri 2](https://v2.tauri.app/start/prerequisites/): Microsoft C++ Build Tools, WebView2 (ya viene en Windows 10/11) y Rust (`rustup`).
2. [Node.js](https://nodejs.org/) 18 o superior.

```
npm install
npm run dev      # abre la app en modo desarrollo
npm run build    # crea el instalador en src-tauri/target/release/bundle
```

## Estructura

- `src/`: interfaz sin framework ni compilación.
  - `index.html`, `app.js`: ventana de configuración.
  - `engine.js`: motor de audio (Web Audio) que mezcla micrófono y audios y los manda al dispositivo elegido.
  - `rueda.html`, `rueda.js`: ventana superpuesta transparente con la rueda.
  - `shared.js`: configuración y dibujo de la rueda.
- `src-tauri/`: lado Rust: atajo global, ventana superpuesta, bandeja del sistema y archivos.
- `maquetas/`: maquetas iniciales (se eligió la A, rueda clásica).

La configuración se guarda en `%APPDATA%\cl.diegoalvial.rueda-audio\config.json` y los audios importados en `%APPDATA%\cl.diegoalvial.rueda-audio\sonidos\`.

## Limitaciones conocidas

- La rueda no se ve encima de juegos en pantalla completa exclusiva; usa «ventana sin bordes». Los audios suenan igual.
- Cerrar la ventana la manda a la bandeja; para salir del todo usa «Salir» en el icono de la bandeja.

## Instalador

Cada push a `main` y cada PR compilan el instalador en GitHub Actions («Instalador Windows»). Se descarga desde la pestaña Actions, en el apartado Artifacts de la ejecución: `rueda-audio-windows` trae el `.exe` (NSIS) y el `.msi`.

Para publicar una versión con descarga directa, crea una etiqueta: `git tag v0.1.0 && git push origin v0.1.0`. El instalador queda en Releases.

Windows SmartScreen puede advertir que la app no está firmada: «Más información» y «Ejecutar de todas formas».
