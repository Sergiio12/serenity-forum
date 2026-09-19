//! Enlaza `libsqlite3` del sistema.
//!
//! No se usa ninguna crate de SQLite (rusqlite y compañía vendrían de crates.io,
//! que no siempre es alcanzable, y añadirían superficie de suministro a un
//! módulo que precisamente quiere ser auditable de un vistazo). A cambio este
//! script resuelve la biblioteca dinámica del sistema en cada plataforma.
//!
//! Orden de resolución:
//!   1. `SERENITY_SQLITE_LIB`  — nombre o ruta que se pasa tal cual al enlazador.
//!   2. `SQLITE3_LIB_DIR`     — directorio donde buscar, añadido a la búsqueda.
//!   3. Los directorios estándar de la plataforma.
//!
//! En Debian/Ubuntu sin `libsqlite3-dev` solo existe el soname versionado
//! (`libsqlite3.so.0`), así que se enlaza por nombre de fichero (`-l:…`), que el
//! enlazador de GNU acepta y no necesita el symlink de desarrollo.

use std::path::{Path, PathBuf};

/// Directorios donde suele vivir la biblioteca en Linux y macOS.
const SEARCH_DIRS: &[&str] = &[
    "/usr/lib/x86_64-linux-gnu",
    "/usr/lib/aarch64-linux-gnu",
    "/usr/lib64",
    "/usr/lib",
    "/lib/x86_64-linux-gnu",
    "/lib",
    "/usr/local/lib",
    "/opt/homebrew/lib",
    "/opt/local/lib",
];

/// Nombres de fichero candidatos, por plataforma.
fn candidates(target_os: &str) -> Vec<&'static str> {
    match target_os {
        "macos" => vec!["libsqlite3.dylib"],
        "windows" => vec!["sqlite3.dll", "sqlite3.lib"],
        // El symlink de desarrollo primero: si existe, es lo más portable.
        _ => vec!["libsqlite3.so", "libsqlite3.so.0"],
    }
}

fn main() {
    let target_os = std::env::var("CARGO_CFG_TARGET_OS").unwrap_or_default();

    println!("cargo:rerun-if-changed=build.rs");
    println!("cargo:rerun-if-env-changed=SERENITY_SQLITE_LIB");
    println!("cargo:rerun-if-env-changed=SQLITE3_LIB_DIR");

    // 1. Elección explícita: se respeta sin comprobar nada (puede ser un nombre
    //    que resuelva el enlazador, como `-l:libsqlite3.so.0`, o una ruta).
    if let Ok(lib) = std::env::var("SERENITY_SQLITE_LIB") {
        if !lib.is_empty() {
            println!("cargo:rustc-link-lib=dylib={lib}");
            return;
        }
    }

    let mut dirs: Vec<PathBuf> = Vec::new();
    if let Ok(extra) = std::env::var("SQLITE3_LIB_DIR") {
        dirs.push(PathBuf::from(extra));
    }
    dirs.extend(SEARCH_DIRS.iter().map(PathBuf::from));

    // 2/3. Búsqueda en los directorios conocidos.
    for dir in &dirs {
        for name in candidates(&target_os) {
            let path = dir.join(name);
            if Path::new(&path).exists() {
                if name.starts_with("libsqlite3.so.") {
                    // Soname versionado: se enlaza por nombre de fichero.
                    println!("cargo:rustc-link-arg=-l:{name}");
                } else {
                    println!("cargo:rustc-link-search=native={}", dir.display());
                    println!("cargo:rustc-link-lib=dylib=sqlite3");
                }
                // Se resuelve en silencio a propósito: `cargo build -vv` muestra
                // la ruta si hace falta depurar el enlace.
                let _ = path;
                return;
            }
        }
    }

    panic!(
        "No encuentro libsqlite3 en {} para {}. Instala la biblioteca del sistema \
         (Debian/Ubuntu: libsqlite3-0, macOS: viene de serie) o indica dónde está con \
         SQLITE3_LIB_DIR=/ruta o SERENITY_SQLITE_LIB=nombre.",
        dirs.iter()
            .map(|d| d.display().to_string())
            .collect::<Vec<_>>()
            .join(", "),
        if target_os.is_empty() {
            "este sistema"
        } else {
            &target_os
        }
    );
}
