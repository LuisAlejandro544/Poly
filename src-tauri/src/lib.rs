//! Punto de entrada nativo Tauri v2 para Metropolitano: Operación Táctica 3D.
//! Expone comandos Rust de almacenamiento persistente en disco para contenido descargable
//! (scripts Lua, colisiones, modelos .glb, audios .ogg y ajustes del usuario) en Android APK y escritorio.

use serde::Serialize;
use std::fs;
use std::path::{Component, Path, PathBuf};
use tauri::Manager;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageStats {
    pub backend: String,
    pub base_path: String,
    pub file_count: u32,
    pub total_bytes: u64,
}

/// Valida y resuelve una ruta relativa segura dentro de `<app_data_dir>/dlc/`
/// evitando recorridos de directorio (`..`) o rutas absolutas.
fn resolve_safe_dlc_path(app: &tauri::AppHandle, relative_path: &str) -> Result<PathBuf, String> {
    let base = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("No se pudo obtener app_data_dir: {e}"))?
        .join("dlc");

    let rel = Path::new(relative_path);
    let mut clean = PathBuf::new();
    for comp in rel.components() {
        match comp {
            Component::Normal(part) => clean.push(part),
            Component::CurDir => {}
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => {
                return Err(format!("Ruta relativa no permitida: {relative_path}"));
            }
        }
    }

    if clean.as_os_str().is_empty() {
        return Err("La ruta relativa no puede estar vacía".to_string());
    }

    Ok(base.join(clean))
}

fn collect_dir_stats(dir: &Path, count: &mut u32, total_bytes: &mut u64) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            collect_dir_stats(&path, count, total_bytes);
        } else if let Ok(meta) = entry.metadata() {
            *count += 1;
            *total_bytes += meta.len();
        }
    }
}

#[tauri::command]
fn save_dlc_text(
    app: tauri::AppHandle,
    relative_path: String,
    content: String,
) -> Result<String, String> {
    let target = resolve_safe_dlc_path(&app, &relative_path)?;
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("No se pudo crear directorio {}: {e}", parent.display()))?;
    }
    fs::write(&target, content.as_bytes())
        .map_err(|e| format!("No se pudo escribir {}: {e}", target.display()))?;
    Ok(target.to_string_lossy().into_owned())
}

#[tauri::command]
fn load_dlc_text(app: tauri::AppHandle, relative_path: String) -> Result<Option<String>, String> {
    let target = resolve_safe_dlc_path(&app, &relative_path)?;
    if !target.exists() {
        return Ok(None);
    }
    let text = fs::read_to_string(&target)
        .map_err(|e| format!("No se pudo leer {}: {e}", target.display()))?;
    Ok(Some(text))
}

#[tauri::command]
fn save_dlc_bytes(
    app: tauri::AppHandle,
    relative_path: String,
    bytes: Vec<u8>,
) -> Result<u64, String> {
    let target = resolve_safe_dlc_path(&app, &relative_path)?;
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("No se pudo crear directorio {}: {e}", parent.display()))?;
    }
    let len = bytes.len() as u64;
    fs::write(&target, &bytes)
        .map_err(|e| format!("No se pudo escribir binario {}: {e}", target.display()))?;
    Ok(len)
}

#[tauri::command]
fn load_dlc_bytes(app: tauri::AppHandle, relative_path: String) -> Result<Option<Vec<u8>>, String> {
    let target = resolve_safe_dlc_path(&app, &relative_path)?;
    if !target.exists() {
        return Ok(None);
    }
    let bytes = fs::read(&target)
        .map_err(|e| format!("No se pudo leer binario {}: {e}", target.display()))?;
    Ok(Some(bytes))
}

#[tauri::command]
fn delete_dlc_dir(app: tauri::AppHandle, subdir: String) -> Result<(), String> {
    let target = resolve_safe_dlc_path(&app, &subdir)?;
    if target.exists() {
        if target.is_dir() {
            fs::remove_dir_all(&target)
                .map_err(|e| format!("No se pudo limpiar {}: {e}", target.display()))?;
        } else {
            fs::remove_file(&target)
                .map_err(|e| format!("No se pudo eliminar {}: {e}", target.display()))?;
        }
    }
    Ok(())
}

#[tauri::command]
fn get_storage_stats(app: tauri::AppHandle) -> Result<StorageStats, String> {
    let base = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("No se pudo obtener app_data_dir: {e}"))?
        .join("dlc");

    let mut file_count = 0u32;
    let mut total_bytes = 0u64;
    if base.exists() {
        collect_dir_stats(&base, &mut file_count, &mut total_bytes);
    }

    Ok(StorageStats {
        backend: "tauri-fs".to_string(),
        base_path: base.to_string_lossy().into_owned(),
        file_count,
        total_bytes,
    })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            save_dlc_text,
            load_dlc_text,
            save_dlc_bytes,
            load_dlc_bytes,
            delete_dlc_dir,
            get_storage_stats,
        ])
        .run(tauri::generate_context!())
        .expect("error al iniciar Metropolitano Tauri v2");
}
