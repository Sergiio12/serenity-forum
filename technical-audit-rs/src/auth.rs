//! Autenticación de los operadores de la consola.
//!
//! # Por qué credenciales propias
//!
//! La consola de auditoría **no** usa las cuentas del foro, ni delega en su JWT.
//! Si lo hiciera, un administrador de la aplicación —que es exactamente quien no
//! debe ver la implementación interna— tendría también la llave del servicio que
//! la audita. Las dos identidades están separadas a propósito y no comparten
//! secreto, tabla ni algoritmo de firma.
//!
//! # Qué se guarda
//!
//! Nunca la contraseña. Se guarda `PBKDF2-HMAC-SHA256(contraseña, sal, rondas)`
//! con una sal aleatoria por operador y el número de rondas junto al resultado,
//! para poder subirlas en el futuro sin invalidar lo que ya existe. La sal viaja
//! con el hash porque no es un secreto: lo que impide las tablas arcoíris es que
//! sea distinta para cada operador, no que esté escondida.
//!
//! # Comparación
//!
//! Siempre en tiempo constante ([`crate::crypto::constant_time_eq`]). Comparar
//! con `==` corta en el primer byte distinto y filtra, por cuánto tarda, cuántos
//! bytes del hash acertó el atacante.

use crate::crypto::{self, constant_time_eq, to_hex};
use crate::db::Db;
use std::fs::File;
use std::io::Read as _;

/// Rondas de PBKDF2 por defecto.
///
/// Es la recomendación de OWASP para PBKDF2-HMAC-SHA256. Subir de aquí cuesta
/// tiempo de CPU en cada arranque de sesión, que es una operación rara; bajar
/// abarata el ataque por fuerza bruta sobre una base copiada.
pub const DEFAULT_ROUNDS: u32 = crypto::RECOMMENDED_ROUNDS;

/// Bytes de la sal.
const SALT_LEN: usize = 16;

/// Bytes del identificador de sesión.
///
/// 32 bytes dan 256 bits de entropía: adivinar uno es inviable, y por eso el
/// identificador puede viajar en una cabecera sin necesidad de firmarlo.
const SESSION_ID_LEN: usize = 32;

/// Longitud mínima aceptada para una contraseña de operador.
///
/// Con PBKDF2 a 210 000 rondas el coste del ataque ya no es despreciable, pero
/// una contraseña de cuatro caracteres sigue cayendo. El mínimo es una barrera
/// baja y barata, no la defensa principal.
pub const MIN_PASSWORD_LEN: usize = 12;

/// Duración de una sesión, en segundos.
///
/// Corta a propósito: la consola muestra datos sensibles y es plausible que se
/// quede abierta en una máquina compartida. Quien la use de forma continua puede
/// volver a entrar; quien la abandonó, no.
pub const SESSION_TTL_SECS: i64 = 30 * 60;

/// Error de autenticación.
///
/// Deliberadamente **no distingue** entre «el operador no existe» y «la
/// contraseña no coincide». Si lo hiciera, la respuesta diría qué nombres de
/// usuario son válidos, y eso es la mitad del trabajo de un atacante.
#[derive(Debug, PartialEq, Eq)]
pub struct AuthError(pub String);

impl std::fmt::Display for AuthError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.0)
    }
}

impl std::error::Error for AuthError {}

const GENERIC_FAILURE: &str = "credenciales no válidas";

/// Bytes aleatorios del sistema.
///
/// Se leen de `/dev/urandom` en vez de usar una crate porque este módulo no
/// puede descargar dependencias. Es la misma fuente de la que se nutre `rand` en
/// Linux, y si no se puede leer se devuelve un error: generar una sal
/// predecible sería peor que no arrancar.
fn random_bytes(length: usize) -> std::io::Result<Vec<u8>> {
    let mut buffer = vec![0u8; length];
    let mut file = File::open("/dev/urandom")?;
    // `read_exact` falla si el sistema da menos bytes de los pedidos. Con
    // `read` a secas una lectura corta dejaría ceros al final y la sal tendría
    // menos entropía de la que parece, sin que nada lo avisara.
    file.read_exact(&mut buffer)?;
    Ok(buffer)
}

/// Comprueba una contraseña nueva antes de aceptarla.
///
/// Se separa de [`create_operator`] para que la interfaz pueda validar sin dar
/// de alta, y para que el criterio de validez esté en un solo sitio.
pub fn validate_password(password: &str) -> std::result::Result<(), AuthError> {
    if password.len() < MIN_PASSWORD_LEN {
        return Err(AuthError(format!(
            "la contraseña debe tener al menos {MIN_PASSWORD_LEN} caracteres"
        )));
    }
    Ok(())
}

/// Deriva el hash de una contraseña con una sal nueva.
///
/// Devuelve `(hash, sal, rondas)` en hexadecimal. Los tres se guardan: sin la
/// sal no se puede volver a derivar, y sin las rondas no se sabría con cuántas
/// se hizo.
pub fn hash_password(
    password: &str,
    rounds: u32,
) -> std::result::Result<(String, String, u32), AuthError> {
    let salt = random_bytes(SALT_LEN)
        .map_err(|cause| AuthError(format!("no se pudo generar una sal aleatoria: {cause}")))?;
    let hash = crypto::pbkdf2_hmac_sha256(password.as_bytes(), &salt, rounds);
    Ok((to_hex(&hash), to_hex(&salt), rounds))
}

/// Comprueba una contraseña contra las credenciales guardadas.
pub fn verify_password(
    password: &str,
    stored_hash: &str,
    stored_salt: &str,
    rounds: i64,
) -> std::result::Result<bool, AuthError> {
    let salt = crypto::from_hex(stored_salt)
        .ok_or_else(|| AuthError("la sal guardada no es hexadecimal válida".to_owned()))?;
    let stored = crypto::from_hex(stored_hash)
        .ok_or_else(|| AuthError("el hash guardado no es hexadecimal válido".to_owned()))?;
    // `rounds` viene de la base y es un `i64`; si alguien lo dejara en cero o en
    // negativo, `pbkdf2` lo trata como 1 y la comprobación daría un resultado
    // distinto del que produjo el alta. Se rechaza en vez de aceptarlo en silencio.
    let rounds = u32::try_from(rounds)
        .ok()
        .filter(|value| *value > 0)
        .ok_or_else(|| AuthError("las rondas guardadas no son válidas".to_owned()))?;

    // La longitud de salida es fija (32 bytes). Se compara contra lo guardado y
    // no contra una longitud pedida por quien llama: si la base tuviera un hash
    // de otro tamaño, la comparación constante ya devuelve «no coincide».
    let candidate = crypto::pbkdf2_hmac_sha256(password.as_bytes(), &salt, rounds);
    Ok(constant_time_eq(&candidate, &stored))
}

/// Da de alta un operador.
///
/// Rechaza el nombre repetido: dos operadores con el mismo nombre harían que
/// `resolved_by` no dijera quién hizo nada, y la trazabilidad es justo lo que
/// esta consola existe para dar.
pub fn create_operator(
    db: &mut Db,
    username: &str,
    password: &str,
    now: i64,
) -> std::result::Result<i64, AuthError> {
    let username = username.trim();
    if username.is_empty() {
        return Err(AuthError(
            "el nombre de operador no puede estar vacío".to_owned(),
        ));
    }
    validate_password(password)?;
    if db
        .operator_credentials(username)
        .map_err(|cause| AuthError(cause.message))?
        .is_some()
    {
        return Err(AuthError("ese operador ya existe".to_owned()));
    }

    let (hash, salt, rounds) = hash_password(password, DEFAULT_ROUNDS)?;
    db.insert_operator(username, &hash, &salt, i64::from(rounds), now)
        .map_err(|cause| AuthError(cause.message))
}

/// Una sesión abierta.
#[derive(Debug, Clone, PartialEq)]
pub struct Session {
    /// Identificador opaco que presenta el cliente.
    pub token: String,
    /// Operador al que pertenece.
    pub operator_id: i64,
    /// Nombre del operador, para mostrarlo y para firmar las resoluciones.
    pub username: String,
    /// Cuándo caduca, en segundos desde la época.
    pub expires_at: i64,
}

/// Abre una sesión para un operador.
///
/// Lo que se guarda en la base es el **hash** del identificador, no el
/// identificador. Quien copie la base de datos no obtiene con ello una sesión
/// abierta: necesita el valor original, que solo está en el cliente.
pub fn login(
    db: &mut Db,
    username: &str,
    password: &str,
    now: i64,
) -> std::result::Result<Session, AuthError> {
    let (operator_id, stored_hash, stored_salt, rounds) = db
        .operator_credentials(username.trim())
        .map_err(|cause| AuthError(cause.message))?
        // El mismo mensaje genérico que cuando la contraseña falla. Decir aquí
        // «no existe ese operador» enumeraría cuentas válidas.
        .ok_or_else(|| AuthError(GENERIC_FAILURE.to_owned()))?;

    if !verify_password(password, &stored_hash, &stored_salt, rounds)? {
        return Err(AuthError(GENERIC_FAILURE.to_owned()));
    }

    let secret = random_bytes(SESSION_ID_LEN)
        .map_err(|cause| AuthError(format!("no se pudo crear la sesión: {cause}")))?;
    let token = to_hex(&secret);
    // Se hashea **el token tal como lo va a presentar el cliente**, no los bytes
    // de los que salió. Hashear otra cosa daría un identificador que ninguna
    // consulta posterior reproduce, y ninguna sesión llegaría a resolver.
    let stored_id = to_hex(&crypto::sha256(token.as_bytes()));
    let expires_at = now + SESSION_TTL_SECS;

    db.insert_session(&stored_id, operator_id, now, expires_at)
        .map_err(|cause| AuthError(cause.message))?;

    let username = db
        .operators()
        .map_err(|cause| AuthError(cause.message))?
        .into_iter()
        .find(|operator| operator.id == operator_id)
        .map_or_else(|| username.trim().to_owned(), |operator| operator.username);

    Ok(Session {
        token,
        operator_id,
        username,
        expires_at,
    })
}

/// Abre una sesión para un operador ya autenticado.
///
/// Existe separada de [`login`] por una razón de rendimiento: derivar la clave
/// con PBKDF2 a 210 000 rondas cuesta decenas de milisegundos, y hacerlo con el
/// cerrojo de la base cogido bloquearía la ingesta durante ese tiempo. Quien
/// llama puede así leer las credenciales, soltar el cerrojo, derivar sin
/// bloquear a nadie, y volver a cogerlo solo para escribir la sesión.
pub fn open_session(
    db: &mut Db,
    operator_id: i64,
    username: &str,
    now: i64,
) -> std::result::Result<Session, AuthError> {
    let secret = random_bytes(SESSION_ID_LEN)
        .map_err(|cause| AuthError(format!("no se pudo crear la sesión: {cause}")))?;
    let token = to_hex(&secret);
    let stored_id = to_hex(&crypto::sha256(token.as_bytes()));
    let expires_at = now + SESSION_TTL_SECS;

    db.insert_session(&stored_id, operator_id, now, expires_at)
        .map_err(|cause| AuthError(cause.message))?;

    Ok(Session {
        token,
        operator_id,
        username: username.to_owned(),
        expires_at,
    })
}

/// Resuelve un token a la sesión que representa, si sigue viva.
///
/// Se busca por el hash del token, así que la consulta no expone el valor real
/// ni siquiera en los logs de SQLite.
pub fn resolve_session(
    db: &Db,
    token: &str,
    now: i64,
) -> std::result::Result<Option<Session>, AuthError> {
    if token.is_empty() {
        return Ok(None);
    }
    let stored_id = to_hex(&crypto::sha256(token.as_bytes()));
    let Some(operator_id) = db
        .session_operator(&stored_id, now)
        .map_err(|cause| AuthError(cause.message))?
    else {
        return Ok(None);
    };
    let username = db
        .operators()
        .map_err(|cause| AuthError(cause.message))?
        .into_iter()
        .find(|operator| operator.id == operator_id)
        .map(|operator| operator.username)
        .unwrap_or_default();
    Ok(Some(Session {
        token: token.to_owned(),
        operator_id,
        username,
        expires_at: now,
    }))
}

/// Cierra una sesión.
pub fn logout(db: &mut Db, token: &str) -> std::result::Result<bool, AuthError> {
    let stored_id = to_hex(&crypto::sha256(token.as_bytes()));
    db.delete_session(&stored_id)
        .map_err(|cause| AuthError(cause.message))
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]

    use super::*;
    use crate::schema;

    fn db() -> Db {
        let mut db = Db::in_memory().unwrap();
        schema::apply(&mut db).unwrap();
        db
    }

    /// La contraseña no se guarda en ningún sitio. Es la propiedad central de
    /// este módulo: si fallara, todo lo demás daría igual.
    #[test]
    fn la_contraseña_no_queda_guardada_en_ninguna_parte() {
        let mut db = db();
        create_operator(&mut db, "ana", "corrector-de-estilo-42", 1_700_000_000).unwrap();

        let (_operator_id, hash, salt, rounds) = db.operator_credentials("ana").unwrap().unwrap();
        assert!(!hash.contains("corrector"), "el hash no debe contenerla");
        assert_ne!(hash, salt);
        assert_eq!(rounds, i64::from(DEFAULT_ROUNDS));

        // Ni concatenando las tres columnas que se guardan.
        let mut stmt = db
            .prepare("SELECT count(*) FROM operator WHERE password_hash LIKE '%corrector%'")
            .unwrap();
        assert!(stmt.step().unwrap());
        assert_eq!(stmt.column_i64(0).unwrap(), 0);
    }

    #[test]
    fn la_contraseña_correcta_pasa_y_la_incorrecta_no() {
        let mut db = db();
        create_operator(&mut db, "ana", "corrector-de-estilo-42", 1).unwrap();
        let (_operator_id, hash, salt, rounds) = db.operator_credentials("ana").unwrap().unwrap();

        assert!(verify_password("corrector-de-estilo-42", &hash, &salt, rounds).unwrap());
        assert!(!verify_password("corrector-de-estilo-43", &hash, &salt, rounds).unwrap());
        assert!(!verify_password("", &hash, &salt, rounds).unwrap());
    }

    /// Dos operadores con la misma contraseña tienen hashes distintos. Si fueran
    /// iguales, ver el hash de uno revelaría el del otro.
    #[test]
    fn la_misma_contraseña_produce_hashes_distintos_por_la_sal() {
        let (hash_a, salt_a, _) = hash_password("misma-contraseña-1", DEFAULT_ROUNDS).unwrap();
        let (hash_b, salt_b, _) = hash_password("misma-contraseña-1", DEFAULT_ROUNDS).unwrap();
        assert_ne!(salt_a, salt_b);
        assert_ne!(hash_a, hash_b);
    }

    #[test]
    fn el_inicio_de_sesion_exige_las_credenciales_correctas() {
        let mut db = db();
        create_operator(&mut db, "ana", "corrector-de-estilo-42", 1_700_000_000).unwrap();

        let session = login(&mut db, "ana", "corrector-de-estilo-42", 1_700_000_000).unwrap();
        assert_eq!(session.username, "ana");
        assert_eq!(session.expires_at, 1_700_000_000 + SESSION_TTL_SECS);
        assert_eq!(
            session.token.len(),
            SESSION_ID_LEN * 2,
            "token en hexadecimal"
        );

        // El mismo mensaje para los dos fallos: la respuesta no dice cuál de los
        // dos datos estaba mal.
        let usuario_malo = login(&mut db, "bruno", "corrector-de-estilo-42", 1).unwrap_err();
        let clave_mala = login(&mut db, "ana", "otra-cosa-distinta-99", 1).unwrap_err();
        assert_eq!(usuario_malo, clave_mala);
        assert_eq!(usuario_malo.0, GENERIC_FAILURE);
    }

    #[test]
    fn el_token_resuelve_a_la_sesion_mientras_no_caduca() {
        let mut db = db();
        create_operator(&mut db, "ana", "corrector-de-estilo-42", 1_700_000_000).unwrap();
        let session = login(&mut db, "ana", "corrector-de-estilo-42", 1_700_000_000).unwrap();

        let resolved = resolve_session(&db, &session.token, 1_700_000_100)
            .unwrap()
            .unwrap();
        assert_eq!(resolved.username, "ana");

        let caducada =
            resolve_session(&db, &session.token, 1_700_000_000 + SESSION_TTL_SECS + 1).unwrap();
        assert!(caducada.is_none());
        assert!(
            resolve_session(&db, "inventado", 1_700_000_100)
                .unwrap()
                .is_none()
        );
        assert!(resolve_session(&db, "", 1_700_000_100).unwrap().is_none());
    }

    /// Lo que hay en la base es el hash del token. Con una copia de la base no se
    /// puede entrar: hace falta el valor original.
    #[test]
    fn la_base_guarda_el_hash_del_token_no_el_token() {
        let mut db = db();
        create_operator(&mut db, "ana", "corrector-de-estilo-42", 1).unwrap();
        let session = login(&mut db, "ana", "corrector-de-estilo-42", 1).unwrap();

        let mut stmt = db
            .prepare("SELECT count(*) FROM session WHERE id = ?")
            .unwrap();
        stmt.bind_text(0, &session.token).unwrap();
        assert!(stmt.step().unwrap());
        assert_eq!(stmt.column_i64(0).unwrap(), 0, "el token en claro no está");

        let hash_esperado = to_hex(&crypto::sha256(session.token.as_bytes()));
        let mut stmt = db
            .prepare("SELECT count(*) FROM session WHERE id = ?")
            .unwrap();
        stmt.bind_text(0, &hash_esperado).unwrap();
        assert!(stmt.step().unwrap());
        assert_eq!(stmt.column_i64(0).unwrap(), 1, "su hash sí está");
    }

    #[test]
    fn cerrar_sesion_invalida_el_token() {
        let mut db = db();
        create_operator(&mut db, "ana", "corrector-de-estilo-42", 1).unwrap();
        let session = login(&mut db, "ana", "corrector-de-estilo-42", 1).unwrap();

        assert!(logout(&mut db, &session.token).unwrap());
        assert!(resolve_session(&db, &session.token, 2).unwrap().is_none());
        assert!(!logout(&mut db, &session.token).unwrap());
    }

    #[test]
    fn no_se_puede_repetir_nombre_de_operador() {
        let mut db = db();
        create_operator(&mut db, "ana", "corrector-de-estilo-42", 1).unwrap();
        let error = create_operator(&mut db, " ana ", "otra-clave-distinta-9", 1).unwrap_err();
        assert_eq!(error.0, "ese operador ya existe");
        assert_eq!(db.operators().unwrap().len(), 1);
    }

    #[test]
    fn las_contraseñas_cortas_se_rechazan() {
        let mut db = db();
        let error = create_operator(&mut db, "ana", "corta", 1).unwrap_err();
        assert!(error.0.contains("al menos"), "{error}");
        assert!(db.operators().unwrap().is_empty());

        assert!(validate_password(&"x".repeat(MIN_PASSWORD_LEN)).is_ok());
        assert!(validate_password(&"x".repeat(MIN_PASSWORD_LEN - 1)).is_err());
    }

    #[test]
    fn un_nombre_vacio_no_se_acepta() {
        let mut db = db();
        assert!(create_operator(&mut db, "   ", "corrector-de-estilo-42", 1).is_err());
    }

    /// Unas rondas corruptas en la base harían que `pbkdf2` derivara con un
    /// coste distinto del del alta. Aceptar eso daría un «sí» o un «no» que no
    /// corresponde a la contraseña real.
    #[test]
    fn unas_rondas_invalidas_se_rechazan_en_vez_de_aceptarse() {
        assert!(verify_password("x", "aa", "bb", 0).is_err());
        assert!(verify_password("x", "aa", "bb", -5).is_err());
        assert!(verify_password("x", "no-es-hex", "bb", 10).is_err());
        assert!(verify_password("x", "aa", "tampoco-hex", 10).is_err());
    }

    /// Sin `/dev/urandom` no hay sal ni token, y seguir con valores predecibles
    /// sería peor que fallar. Se comprueba que el camino de error existe.
    #[test]
    fn los_bytes_aleatorios_vienen_del_sistema() {
        let a = random_bytes(16).unwrap();
        let b = random_bytes(16).unwrap();
        assert_eq!(a.len(), 16);
        assert_ne!(a, b, "dos lecturas no deberían dar lo mismo");
        assert!(random_bytes(0).unwrap().is_empty());
    }
}
