# Rueda de audio

Rueda de audios para Discord. Mantienes un atajo de teclado, aparece la rueda donde está el mouse, apuntas a un audio, sueltas y suena por tu micrófono para todos en la llamada.

## Descargar e instalar

1. Descarga la última versión desde [Releases](https://github.com/Diego-Alvial/rueda-audio/releases/latest): el archivo `..._x64-setup.exe`.
2. Ábrelo. Si Windows SmartScreen avisa que la app no es conocida, pulsa «Más información» y «Ejecutar de todas formas».
3. Instala [VB-CABLE](https://vb-audio.com/Cable/) (gratuito) y reinicia el PC. Es el «cable» por el que la app le entrega tu voz y los audios a Discord.

## Configurar

**En la app**
- «Tu micrófono»: tu micrófono real (nunca un dispositivo CABLE).
- «Salida a Discord»: **CABLE Input** (se elige solo si está instalado).
- Deja activado «Quitar el ruido de fondo de mi voz».

**En Discord** (Ajustes de usuario, Voz y vídeo)
- Dispositivo de entrada: **CABLE Output**.
- Supresión de ruido: **ninguna**. Cancelación de eco y control automático de ganancia: **desactivados**. La app ya limpia tu voz; los filtros de Discord no distinguen tu voz de los audios y los cortan.
- Si usas «pulsar para hablar», los audios solo se oyen mientras mantienes esa tecla. Con «detección de voz» suenan siempre.

**En Windows (opcional, mejora la calidad)**
Panel de sonido, pestaña Grabación, CABLE Output, Propiedades, Opciones avanzadas: elige 48000 Hz.

## Usar

- **Atajo** (por defecto `Ctrl + Alt + Q`, se cambia en la app): mantenlo, apunta a un audio y suelta. También hay modo «pulsar y luego hacer clic».
- **Teclas 1 a 8** con la rueda abierta: suenan directo.
- **Ruedita del mouse** sobre un audio: sube o baja su volumen. En el centro: cambia de página.
- **Detener todo**: clic derecho en la rueda, el botón de la app o el icono de la bandeja.
- **Agregar audios**: botón «Agregar audios» o arrastra archivos MP3, WAV, OGG, FLAC o M4A a la ventana. Hasta 8 por página.
- Cada audio tiene color, volumen (hasta 150 %) y recorte de inicio y fin.
- **Reordenar**: arrastra cada audio por su asa «⋮⋮» (o con los botones ↑/↓). El orden de la lista es el de los gajos de la rueda.
- Cerrar la ventana la deja en la bandeja del sistema y el atajo sigue funcionando. Para salir, usa «Salir» en el icono de la bandeja.

## Ruido y calidad de tu voz

- **Quitar el ruido de fondo** (activado por defecto): filtro RNNoise que solo se aplica a tu voz, antes de mezclarla con los audios.
- **Puerta de ruido** (opcional): deja tu micrófono en silencio total cuando no hablas. Ajusta el umbral mirando la barra de nivel: al hablar normal debe pasar la marca y en silencio quedar por debajo.
- Un limitador evita que tu voz y un audio fuerte juntos saturen y se distorsionen.
- Discord comprime la voz (64 kbps por defecto). Si el servidor lo permite, subir la tasa de bits del canal mejora la música.

## Problemas comunes

- **Discord no oye los audios**: revisa que la salida de la app sea CABLE Input y la entrada de Discord sea CABLE Output.
- **Me oigo con eco o los audios se repiten**: tu micrófono en la app no debe ser CABLE Output.
- **La rueda no aparece sobre un juego**: los juegos en pantalla completa exclusiva tapan cualquier ventana; usa «ventana sin bordes». Los audios suenan igual.
- **El atajo no funciona**: otra app puede estar usándolo; elige otro en la app.

¿Quieres compilarla o modificarla? Ver [DESARROLLO.md](DESARROLLO.md).
