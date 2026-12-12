# Desarrollo

## Requisitos (Windows)

1. [Requisitos de Tauri 2](https://v2.tauri.app/start/prerequisites/): Microsoft C++ Build Tools, WebView2 (viene con Windows 10/11) y Rust (`rustup`).
2. [Node.js](https://nodejs.org/) 18 o superior.

```
npm install
npm run dev      # abre la app en modo desarrollo
npm run build    # crea el instalador en src-tauri/target/release/bundle
```

## Estructura

- `src/`: interfaz sin framework ni paso de compilación.
  - `index.html`, `app.js`: ventana de configuración.
  - `engine.js`: motor de audio (Web Audio). Cadena del micrófono: RNNoise, puerta de ruido, volumen; se mezcla con los audios, pasa por un limitador y sale al dispositivo elegido (CABLE Input). Los audios también van al monitor.
  - `rueda.html`, `rueda.js`: ventana superpuesta transparente con la rueda.
  - `shared.js`: configuración y dibujo de la rueda.
  - `vendor/web-noise-suppressor/`: copia de [@sapphi-red/web-noise-suppressor](https://github.com/sapphi-red/web-noise-suppressor) 0.4.2 (MIT): RNNoise en WebAssembly y la puerta de ruido.
- `src-tauri/`: lado Rust: atajo global, ventana superpuesta, bandeja del sistema y archivos.
- `maquetas/`: maquetas iniciales (se eligió la A, rueda clásica).

La configuración se guarda en `%APPDATA%\cl.diegoalvial.rueda-audio\config.json` y los audios importados en `%APPDATA%\cl.diegoalvial.rueda-audio\sonidos\`.

## Publicar una versión

1. Sube la versión en `package.json`, `src-tauri/tauri.conf.json` y `src-tauri/Cargo.toml`.
2. Fusiona en `main`.
3. Crea una release en GitHub con una etiqueta nueva (`v0.2.0`, etc.) sobre `main`.
4. El flujo «Instalador Windows» compila y adjunta el `.exe` y el `.msi` a esa release en unos 10 minutos.

Cada push a `main` y cada PR también compilan el instalador; queda en la pestaña Actions, apartado Artifacts.
