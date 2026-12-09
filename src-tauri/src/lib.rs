use std::{
    fs,
    path::{Path, PathBuf},
    sync::Mutex,
    time::{SystemTime, UNIX_EPOCH},
};

use tauri::{
    ipc::{InvokeBody, Request, Response},
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    AppHandle, Emitter, Manager, PhysicalPosition, WebviewWindow, WindowEvent,
};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

const ATAJO_POR_DEFECTO: &str = "Control+Alt+KeyQ";
const EXTENSIONES: [&str; 7] = ["mp3", "wav", "ogg", "oga", "flac", "m4a", "webm"];

/// "hold" = mantener el atajo y soltar para elegir; "toggle" = pulsar para abrir y hacer clic.
struct Modo(Mutex<String>);

fn err<E: ToString>(e: E) -> String {
    e.to_string()
}

fn ruta_config(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_config_dir().map_err(err)?;
    fs::create_dir_all(&dir).map_err(err)?;
    Ok(dir.join("config.json"))
}

fn carpeta_sonidos(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(err)?.join("sonidos");
    fs::create_dir_all(&dir).map_err(err)?;
    Ok(dir)
}

/// Solo aceptamos nombres generados por la app (dígitos, letras y un punto), nunca rutas.
fn nombre_valido(nombre: &str) -> Result<(), String> {
    let ok = !nombre.is_empty()
        && nombre.len() < 64
        && nombre.chars().all(|c| c.is_ascii_alphanumeric() || c == '.')
        && !nombre.starts_with('.');
    if ok {
        Ok(())
    } else {
        Err("Nombre de archivo no válido".into())
    }
}

fn extension_valida(ext: &str) -> Result<String, String> {
    let ext = ext.trim_start_matches('.').to_ascii_lowercase();
    if EXTENSIONES.contains(&ext.as_str()) {
        Ok(ext)
    } else {
        Err(format!(
            "Formato no soportado: {ext}. Usa {}",
            EXTENSIONES.join(", ")
        ))
    }
}

fn nombre_nuevo(ext: &str) -> String {
    let n = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    format!("{n}.{ext}")
}

#[tauri::command]
fn get_config(app: AppHandle) -> Result<String, String> {
    Ok(fs::read_to_string(ruta_config(&app)?).unwrap_or_default())
}

#[tauri::command]
fn save_config(app: AppHandle, json: String) -> Result<(), String> {
    serde_json::from_str::<serde_json::Value>(&json).map_err(err)?;
    fs::write(ruta_config(&app)?, json).map_err(err)?;
    app.emit("config-cambiada", ()).map_err(err)
}

/// Copia un archivo arrastrado a la ventana dentro de la carpeta de sonidos de la app.
#[tauri::command]
fn import_audio(app: AppHandle, path: String) -> Result<String, String> {
    let origen = Path::new(&path);
    let ext = extension_valida(
        origen
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or_default(),
    )?;
    let nombre = nombre_nuevo(&ext);
    fs::copy(origen, carpeta_sonidos(&app)?.join(&nombre)).map_err(err)?;
    Ok(nombre)
}

/// Guarda los bytes de un archivo elegido con el botón "Agregar audios".
/// El cuerpo de la llamada son los bytes crudos y la extensión viene en la cabecera x-ext.
#[tauri::command]
fn save_audio(app: AppHandle, request: Request<'_>) -> Result<String, String> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("Se esperaban los bytes del archivo".into());
    };
    let ext = request
        .headers()
        .get("x-ext")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("mp3");
    let ext = extension_valida(ext)?;
    let nombre = nombre_nuevo(&ext);
    fs::write(carpeta_sonidos(&app)?.join(&nombre), bytes).map_err(err)?;
    Ok(nombre)
}

#[tauri::command]
fn read_audio(app: AppHandle, file: String) -> Result<Response, String> {
    nombre_valido(&file)?;
    let bytes = fs::read(carpeta_sonidos(&app)?.join(&file)).map_err(err)?;
    Ok(Response::new(bytes))
}

#[tauri::command]
fn delete_audio(app: AppHandle, file: String) -> Result<(), String> {
    nombre_valido(&file)?;
    let ruta = carpeta_sonidos(&app)?.join(&file);
    if ruta.exists() {
        fs::remove_file(ruta).map_err(err)?;
    }
    Ok(())
}

fn registrar_atajo(app: &AppHandle, atajo: &str) -> Result<(), String> {
    let sc: Shortcut = atajo
        .parse()
        .map_err(|e| format!("Atajo no válido ({atajo}): {e}"))?;
    let gs = app.global_shortcut();
    gs.unregister_all().map_err(err)?;
    gs.register(sc)
        .map_err(|e| format!("No se pudo registrar {atajo}. ¿Lo usa otra app? ({e})"))
}

#[tauri::command]
fn set_shortcut(app: AppHandle, shortcut: String, mode: String) -> Result<(), String> {
    *app.state::<Modo>().0.lock().unwrap() = if mode == "toggle" {
        "toggle".into()
    } else {
        "hold".into()
    };
    registrar_atajo(&app, &shortcut)
}

#[tauri::command]
fn hide_rueda(app: AppHandle) {
    if let Some(w) = app.get_webview_window("rueda") {
        let _ = w.hide();
    }
}

/// Muestra la rueda centrada en el puntero, sin salirse del monitor.
fn mostrar_rueda(app: &AppHandle, w: &WebviewWindow) {
    if let (Ok(p), Ok(tam)) = (app.cursor_position(), w.outer_size()) {
        let (ancho, alto) = (tam.width as i32, tam.height as i32);
        let mut x = p.x as i32 - ancho / 2;
        let mut y = p.y as i32 - alto / 2;
        if let Ok(Some(m)) = app.monitor_from_point(p.x, p.y) {
            let (mp, ms) = (m.position(), m.size());
            x = x.clamp(mp.x, (mp.x + ms.width as i32 - ancho).max(mp.x));
            y = y.clamp(mp.y, (mp.y + ms.height as i32 - alto).max(mp.y));
        }
        let _ = w.set_position(PhysicalPosition::new(x, y));
    }
    let _ = w.show();
    let _ = w.set_focus();
    let _ = app.emit_to("rueda", "rueda-abrir", ());
}

fn abrir_config(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

/// Lee atajo y modo guardados para que la rueda funcione aunque la ventana principal no cargue.
fn atajo_guardado(app: &AppHandle) -> (String, String) {
    let cfg: serde_json::Value = ruta_config(app)
        .ok()
        .and_then(|p| fs::read_to_string(p).ok())
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default();
    let atajo = cfg["shortcut"]
        .as_str()
        .unwrap_or(ATAJO_POR_DEFECTO)
        .to_string();
    let modo = cfg["mode"].as_str().unwrap_or("hold").to_string();
    (atajo, modo)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(Modo(Mutex::new("hold".into())))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _atajo, evento| {
                    let modo = app.state::<Modo>().0.lock().unwrap().clone();
                    let Some(w) = app.get_webview_window("rueda") else {
                        return;
                    };
                    let visible = w.is_visible().unwrap_or(false);
                    match evento.state() {
                        ShortcutState::Pressed => {
                            if !visible {
                                mostrar_rueda(app, &w);
                            } else if modo == "toggle" {
                                let _ = app.emit_to("rueda", "rueda-cerrar", ());
                            }
                        }
                        ShortcutState::Released => {
                            if modo == "hold" && visible {
                                let _ = app.emit_to("rueda", "rueda-soltar", ());
                            }
                        }
                    }
                })
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            get_config,
            save_config,
            import_audio,
            save_audio,
            read_audio,
            delete_audio,
            set_shortcut,
            hide_rueda
        ])
        .setup(|app| {
            let handle = app.handle().clone();
            let (atajo, modo) = atajo_guardado(&handle);
            *handle.state::<Modo>().0.lock().unwrap() = modo;
            if let Err(e) = registrar_atajo(&handle, &atajo) {
                eprintln!("{e}");
                let _ = registrar_atajo(&handle, ATAJO_POR_DEFECTO);
            }

            let abrir = MenuItem::with_id(app, "abrir", "Abrir configuración", true, None::<&str>)?;
            let detener = MenuItem::with_id(app, "detener", "Detener todo", true, None::<&str>)?;
            let salir = MenuItem::with_id(app, "salir", "Salir", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&abrir, &detener, &salir])?;
            let mut bandeja = TrayIconBuilder::with_id("bandeja")
                .tooltip("Rueda de audio")
                .menu(&menu)
                .on_menu_event(|app, ev| match ev.id.as_ref() {
                    "abrir" => abrir_config(app),
                    "detener" => {
                        let _ = app.emit("detener", ());
                    }
                    "salir" => app.exit(0),
                    _ => {}
                });
            if let Some(icono) = app.default_window_icon() {
                bandeja = bandeja.icon(icono.clone());
            }
            bandeja.build(app)?;
            Ok(())
        })
        .on_window_event(|w, ev| {
            // Cerrar la configuración solo la oculta: el motor de audio y el atajo siguen activos.
            if let WindowEvent::CloseRequested { api, .. } = ev {
                if w.label() == "main" {
                    api.prevent_close();
                    let _ = w.hide();
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("error al iniciar la app");
}
