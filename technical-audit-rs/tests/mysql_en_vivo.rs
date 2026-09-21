//! Integración del cliente MySQL contra un servidor que habla el protocolo de
//! verdad.
//!
//! # Por qué es opcional
//!
//! Estas pruebas necesitan un servidor escuchando. Se activan definiendo
//! `SERENITY_AUDIT_TEST_MYSQL=equipo:puerto`, `…_USER`, `…_PASSWORD` y
//! `…_DATABASE`; sin esa variable se saltan con un aviso, que es lo honesto: un
//! test que finge comprobar algo es peor que uno que dice que no lo comprobó.
//!
//! Para levantar uno sin instalar MySQL sirve `mysql-mimic`, que implementa el
//! protocolo en Python:
//!
//! ```sh
//! pip install mysql-mimic
//! ```
//!
//! El servidor de prueba debe tener un usuario con `mysql_native_password` y
//! responder a `SELECT 1`, a un `SELECT` de varias columnas con un NULL y una
//! cadena vacía, y rechazar una contraseña equivocada.

// En una prueba, un fallo de infraestructura debe abortarla: `expect` lo dice
// mejor que propagar un error que nadie va a mirar.
#![allow(clippy::expect_used)]

use audit_rs::mysql::{Conn, Value};

/// Punto de conexión del servidor de prueba, si se definió.
fn endpoint() -> Option<(String, u16, String, String, String)> {
    let address = std::env::var("SERENITY_AUDIT_TEST_MYSQL").ok()?;
    let (host, port) = address.split_once(':')?;
    Some((
        host.to_owned(),
        port.parse().ok()?,
        std::env::var("SERENITY_AUDIT_TEST_MYSQL_USER").unwrap_or_default(),
        std::env::var("SERENITY_AUDIT_TEST_MYSQL_PASSWORD").unwrap_or_default(),
        std::env::var("SERENITY_AUDIT_TEST_MYSQL_DATABASE").unwrap_or_default(),
    ))
}

/// Salta con un aviso en vez de fallar cuando no hay servidor.
macro_rules! requiere_servidor {
    () => {
        match endpoint() {
            Some(parts) => parts,
            None => {
                eprintln!("sin SERENITY_AUDIT_TEST_MYSQL: la integración MySQL no se comprueba");
                return;
            }
        }
    };
}

#[test]
fn autentica_y_lee_un_escalar() {
    let (host, port, user, password, database) = requiere_servidor!();
    let database = if database.is_empty() {
        None
    } else {
        Some(database.as_str())
    };

    let mut conn =
        Conn::connect(&host, port, &user, &password, database).expect("debe conectar y autenticar");
    let result = conn
        .query("SELECT 1 AS uno")
        .expect("la consulta debe funcionar");

    assert_eq!(result.columns, vec!["uno"], "el nombre de la columna");
    assert_eq!(result.rows.len(), 1, "una fila");
    assert_eq!(result.first_value("uno"), Some("1"));
    conn.close();
}

#[test]
fn distingue_un_nulo_de_una_cadena_vacia() {
    let (host, port, user, password, database) = requiere_servidor!();
    let database = if database.is_empty() {
        None
    } else {
        Some(database.as_str())
    };

    let mut conn =
        Conn::connect(&host, port, &user, &password, database).expect("debe conectar y autenticar");
    let result = conn
        .query("SELECT id, nivel, detalle, vacio FROM incident ORDER BY id")
        .expect("la consulta debe funcionar");

    assert_eq!(result.rows.len(), 2, "dos filas");
    let primera = &result.rows[0];
    // La primera fila trae NULL en `detalle` y cadena vacía en `vacio`. Si el
    // cliente los confundiera, una columna sin valor y una columna con valor
    // vacío serían lo mismo, y eso cambia lo que se guarda.
    assert_eq!(primera[2], None, "NULL sigue siendo NULL");
    assert_eq!(
        primera[3],
        Some(String::new()),
        "la cadena vacía no es NULL"
    );

    let segunda = &result.rows[1];
    assert_eq!(segunda[2], Some("con texto".to_owned()));
    conn.close();
}

#[test]
fn una_contrasena_equivocada_se_rechaza_con_un_error_legible() {
    let (host, port, user, _password, database) = requiere_servidor!();
    let database = if database.is_empty() {
        None
    } else {
        Some(database.as_str())
    };

    let fallo = Conn::connect(&host, port, &user, "no-es-la-clave", database)
        .expect_err("una contraseña equivocada no debe conectar");
    let mensaje = fallo.to_string();
    // El mensaje tiene que decir que fue la autenticación, no solo que falló: es
    // lo que distingue una clave mal puesta de un servidor caído.
    assert!(mensaje.contains("autenticación"), "{mensaje}");
}

#[test]
fn un_servidor_que_no_existe_da_un_error_legible() {
    // No depende del servidor de prueba: el puerto 1 no escucha.
    let fallo =
        Conn::connect("127.0.0.1", 1, "x", "y", None).expect_err("no hay nada en el puerto 1");
    assert!(fallo.to_string().contains("127.0.0.1:1"), "{fallo}");
}

#[test]
fn los_parametros_llegan_al_servidor_escapados() {
    let (host, port, user, password, database) = requiere_servidor!();
    let database = if database.is_empty() {
        None
    } else {
        Some(database.as_str())
    };

    let mut conn =
        Conn::connect(&host, port, &user, &password, database).expect("debe conectar y autenticar");
    // El servidor de prueba devuelve la sentencia tal como la recibió, así que esto
    // comprueba el texto que cruzó la red, no lo que este código cree haber
    // escrito. Una comilla y una barra invertida al final: los dos caracteres que
    // más formas tienen de salir mal.
    let result = conn
        .query_params(
            "SELECT sentencia FROM echo WHERE nota = ? AND id = ?",
            &[Value::text("o'brien\\"), Value::Int(7)],
        )
        .expect("la consulta debe funcionar");

    assert_eq!(
        result.first_value("sentencia"),
        Some("SELECT sentencia FROM echo WHERE nota = 'o''brien\\\\' AND id = 7")
    );
    conn.close();
}

#[test]
fn una_inyeccion_llega_como_un_texto_inofensivo() {
    let (host, port, user, password, database) = requiere_servidor!();
    let database = if database.is_empty() {
        None
    } else {
        Some(database.as_str())
    };

    let mut conn =
        Conn::connect(&host, port, &user, &password, database).expect("debe conectar y autenticar");
    let result = conn
        .query_params(
            "SELECT sentencia FROM echo WHERE nota = ?",
            &[Value::text("'; DROP TABLE incident; --")],
        )
        .expect("la consulta debe funcionar");

    // Todo el intento queda dentro de un único literal: la comilla que cerraría la
    // cadena sale duplicada y lo que la sigue es texto, no una segunda sentencia.
    assert_eq!(
        result.first_value("sentencia"),
        Some("SELECT sentencia FROM echo WHERE nota = '''; DROP TABLE incident; --'")
    );
    conn.close();
}

#[test]
fn un_null_y_una_cadena_vacia_viajan_distintos() {
    let (host, port, user, password, database) = requiere_servidor!();
    let database = if database.is_empty() {
        None
    } else {
        Some(database.as_str())
    };

    let mut conn =
        Conn::connect(&host, port, &user, &password, database).expect("debe conectar y autenticar");
    let result = conn
        .query_params(
            "SELECT sentencia FROM echo WHERE a = ? AND b = ?",
            &[Value::Null, Value::text("")],
        )
        .expect("la consulta debe funcionar");

    assert_eq!(
        result.first_value("sentencia"),
        Some("SELECT sentencia FROM echo WHERE a = NULL AND b = ''")
    );
    conn.close();
}
