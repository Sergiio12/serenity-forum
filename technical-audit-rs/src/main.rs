//! Binario del servicio de auditoría técnica.
//!
//! Delgado a propósito: toda la lógica vive en la biblioteca `audit_rs`, que es
//! lo que prueban las suites. Aquí solo se arranca y se informa.
#![deny(unsafe_code)]

use std::process::ExitCode;

use audit_rs::{config, db};

fn main() -> ExitCode {
    match run() {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            eprintln!("audit-rs: {error}");
            ExitCode::FAILURE
        }
    }
}

/// Arranque: configuración, base de datos y comprobación del entorno.
fn run() -> Result<(), audit_rs::Error> {
    let config = config::Config::from_env()?;
    config.ensure_data_dir()?;

    let database = db::Db::open(config.db_path())?;

    println!("audit-rs — módulo externo de auditoría técnica");
    println!("  base de datos : {}", config.db_path().display());
    println!(
        "  modo journal  : {}",
        database.pragma_text("journal_mode")?
    );
    println!(
        "  claves ajenas : {}",
        database.pragma_text("foreign_keys")?
    );
    println!(
        "  modo de hilos : {}",
        database.pragma_text("threading_mode")?
    );
    println!(
        "  sqlite3       : {} (compilación: {})",
        db::Db::version(),
        db::Db::threadsafe_mode()
    );

    Ok(())
}
