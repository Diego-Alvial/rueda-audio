// Evita que se abra una consola extra en Windows al compilar en modo release.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    rueda_audio_lib::run()
}
