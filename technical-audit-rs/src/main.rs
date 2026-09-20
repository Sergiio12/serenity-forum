//! Binario del servicio de auditoría técnica.
//!
//! Delgado a propósito: toda la lógica vive en la biblioteca `audit_rs`, que es
//! lo que prueban las suites. Aquí solo se decide qué se hace al arrancar y en
//! qué orden.
//!
//! # Por qué el orden importa
//!
//! La configuración se valida y el esquema se migra **antes** de abrir el
//! zócalo. Si se hiciera al revés, un fallo de arranque dejaría el puerto
//! escuchando con un servicio que no puede contestar a nada, y quien despliega
//! vería «está levantado» cuando en realidad está roto.
#![deny(unsafe_code)]

use std::process::ExitCode;

use audit_rs::{config, db, service};

fn main() -> ExitCode {
    match run() {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            eprintln!("audit-rs: {error}");
            ExitCode::FAILURE
        }
    }
}

/// Arranque: configuración, base de datos, credenciales y servicio.
fn run() -> Result<(), audit_rs::Error> {
    let configuration = config::Config::from_env()?;
    configuration.ensure_data_dir()?;

    // Se abre una conexión solo para informar del entorno y comprobar que la
    // base es utilizable. El servicio abre la suya propia dentro de
    // `Service::prepare`: compartir un handle entre el arranque y el bucle
    // obligaría a decidir aquí sobre tiempos de vida que no le corresponden.
    {
        let database = db::Db::open(configuration.db_path())?;
        println!("audit-rs — módulo externo de auditoría técnica");
        println!("  base de datos : {}", configuration.db_path().display());
        println!(
            "  modo journal  : {}",
            database.pragma_text("journal_mode")?
        );
        println!(
            "  claves ajenas : {}",
            database.pragma_text("foreign_keys")?
        );
        println!(
            "  sqlite3       : {} (hilos: {})",
            db::Db::version(),
            db::Db::threadsafe_mode()
        );
    }

    println!("  escucha       : {}", configuration.bind());
    println!(
        "  retención     : {}",
        match configuration.retention_days() {
            0 => "desactivada".to_owned(),
            days => format!("{days} días"),
        }
    );
    println!(
        "  credenciales  : {}",
        configuration.credentials_path().display()
    );

    let servicio = service::Service::prepare(configuration)?;

    // Una pasada de retención al arrancar: si el servicio estuvo parado semanas,
    // lo que hay que purgar no debería esperar al siguiente arranque.
    let purga = servicio.run_retention()?;
    if purga.incidents > 0 || purga.metrics > 0 || purga.sessions > 0 {
        println!(
            "  retención     : {} incidentes, {} métricas y {} sesiones fuera de plazo",
            purga.incidents, purga.metrics, purga.sessions
        );
    }

    // Sobre la parada: no se instala un manejador de señales. Hacerlo desde la
    // biblioteca estándar exigiría `unsafe` o una dependencia externa, y este
    // binario tiene `#![deny(unsafe_code)]` y no puede descargar crates.
    //
    // No es un descuido, es aceptable por diseño: SQLite en modo WAL está
    // pensado para sobrevivir a una muerte súbita del proceso, y la migración
    // del esquema es transaccional, así que un SIGTERM no deja la base a medias.
    // La parada ordenada existe y es `Service::stop`, que es lo que usan las
    // pruebas y lo que usaría un supervisor que hablara con el servicio.
    servicio.run()
}
