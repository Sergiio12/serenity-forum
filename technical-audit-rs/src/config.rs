//! Configuración del módulo, tomada del entorno.
//!
//! Todo lo sensible (rutas, secretos, puertos) llega por variables de entorno,
//! nunca escrito en el código ni en ficheros del repositorio: el módulo se
//! despliega junto a la aplicación pero con credenciales propias.
//!
//! # Dos decisiones que no son por defecto, son a propósito
//!
//! **El servicio escucha en `127.0.0.1`.** No en `0.0.0.0`. Quien quiera
//! exponerlo a la red tiene que escribirlo explícitamente, y entonces es su
//! decisión y no un descuido de arranque. Un servicio que guarda los fallos
//! internos de la aplicación no debería asomarse a la red porque alguien
//! arrancó el binario sin leer la documentación.
//!
//! **El token de ingesta no tiene valor por defecto.** Si falta, el servicio no
//! arranca. Arrancar con un token vacío o conocido sería dejar la puerta de
//! escritura abierta, y es exactamente el tipo de fallo que no se descubre
//! hasta que alguien escribe incidentes falsos.

use std::net::{IpAddr, Ipv4Addr, SocketAddr};
use std::path::{Path, PathBuf};

use crate::Error;

/// Nombre de la variable que indica dónde vive la base de datos del módulo.
pub const DB_PATH_ENV: &str = "SERENITY_AUDIT_DB";

/// Dirección y puerto en los que escucha el servicio.
pub const BIND_ENV: &str = "SERENITY_AUDIT_BIND";

/// Token con el que la aplicación presenta sus señales técnicas.
pub const INGEST_TOKEN_ENV: &str = "SERENITY_AUDIT_INGEST_TOKEN";

/// Días de historia que se conservan antes de la purga.
pub const RETENTION_ENV: &str = "SERENITY_AUDIT_RETENTION_DAYS";

/// Fichero donde se escriben las credenciales generadas en el primer arranque.
pub const CREDENTIALS_ENV: &str = "SERENITY_AUDIT_CREDENTIALS";

/// Dirección por defecto: solo la máquina local.
///
/// Existe en dos formas, texto y `SocketAddr`, para no tener que analizar el
/// texto en cada arranque. Un test comprueba que coinciden: si alguien cambia
/// una y no la otra, el valor por defecto y lo que se documenta divergirían.
pub const DEFAULT_BIND: &str = "127.0.0.1:8790";

/// [`DEFAULT_BIND`] ya analizada.
pub const DEFAULT_BIND_ADDR: SocketAddr = SocketAddr::new(IpAddr::V4(Ipv4Addr::LOCALHOST), 8790);

/// Días de retención por defecto.
pub const DEFAULT_RETENTION_DAYS: i64 = 30;

/// Configuración resuelta y validada.
#[derive(Clone, Debug)]
pub struct Config {
    db_path: PathBuf,
    bind: SocketAddr,
    ingest_token: String,
    retention_days: i64,
    credentials_path: PathBuf,
}

/// Lo que hace falta para construir una configuración sin tocar el entorno.
#[derive(Debug, Default)]
pub struct EnvValues {
    /// Ruta de la base de datos.
    pub db_path: Option<String>,
    /// Dirección de escucha.
    pub bind: Option<String>,
    /// Token de ingesta.
    pub ingest_token: Option<String>,
    /// Días de retención.
    pub retention_days: Option<String>,
    /// Fichero de credenciales.
    pub credentials: Option<String>,
}

impl Config {
    /// Lee la configuración del entorno.
    pub fn from_env() -> Result<Self, Error> {
        Self::from_values(&EnvValues {
            db_path: read_var(DB_PATH_ENV)?,
            bind: read_var(BIND_ENV)?,
            ingest_token: read_var(INGEST_TOKEN_ENV)?,
            retention_days: read_var(RETENTION_ENV)?,
            credentials: read_var(CREDENTIALS_ENV)?,
        })
    }

    /// Resuelve la configuración a partir de valores ya leídos.
    ///
    /// Separado de [`Config::from_env`] a propósito: así se prueba sin tocar el
    /// entorno del proceso, que en la edición 2024 de Rust es `unsafe`, y sin
    /// que los tests se estorben entre sí por compartir variables globales.
    pub fn from_values(values: &EnvValues) -> Result<Self, Error> {
        let db_path = match trimmed(values.db_path.as_deref(), DB_PATH_ENV)? {
            Some(raw) => PathBuf::from(raw),
            None => PathBuf::from("data").join("audit-rs.sqlite3"),
        };

        let bind_raw =
            trimmed(values.bind.as_deref(), BIND_ENV)?.unwrap_or_else(|| DEFAULT_BIND.to_owned());
        let bind: SocketAddr = bind_raw.parse().map_err(|cause| {
            Error::Config(format!(
                "{BIND_ENV} no es una dirección válida ({cause}): {bind_raw}"
            ))
        })?;

        // Sin valor por defecto: o hay token, o no hay servicio. Un token vacío
        // se rechaza explícitamente porque `constant_time_eq` lo compararía
        // contra una cabecera ausente y daría «válido» en el caso justo en el
        // que no debería.
        let Some(ingest_token) = trimmed(values.ingest_token.as_deref(), INGEST_TOKEN_ENV)? else {
            return Err(Error::Config(format!(
                "{INGEST_TOKEN_ENV} no está definida: el servicio no arranca sin token de \
                 ingesta, porque arrancaría con la puerta de escritura abierta"
            )));
        };

        let retention_days =
            if let Some(raw) = trimmed(values.retention_days.as_deref(), RETENTION_ENV)? {
                let parsed: i64 = raw.parse().map_err(|_| {
                    Error::Config(format!("{RETENTION_ENV} no es un número de días: {raw}"))
                })?;
                if parsed < 0 {
                    return Err(Error::Config(format!(
                        "{RETENTION_ENV} no puede ser negativo: {parsed}"
                    )));
                }
                parsed
            } else {
                DEFAULT_RETENTION_DAYS
            };

        let credentials_path = match trimmed(values.credentials.as_deref(), CREDENTIALS_ENV)? {
            Some(raw) => PathBuf::from(raw),
            None => PathBuf::from("data").join("audit-rs-credentials.txt"),
        };

        Ok(Self {
            db_path,
            bind,
            ingest_token,
            retention_days,
            credentials_path,
        })
    }

    /// Construye una configuración explícita (para pruebas y herramientas).
    ///
    /// Usa un token de prueba: quien llame a esto está construyendo un servicio
    /// de verdad y necesita que la puerta de ingesta funcione.
    pub fn with_db_path(db_path: impl Into<PathBuf>) -> Self {
        Self {
            db_path: db_path.into(),
            bind: DEFAULT_BIND_ADDR,
            ingest_token: "token-de-prueba".to_owned(),
            retention_days: DEFAULT_RETENTION_DAYS,
            credentials_path: PathBuf::from("data").join("audit-rs-credentials.txt"),
        }
    }

    /// Cambia la dirección de escucha.
    ///
    /// `pub(crate)` y no `pub`: cambiar dónde escucha el servicio es una
    /// decisión de despliegue que se toma con [`Config::from_env`], no algo que
    /// el código de la biblioteca deba poder hacer por su cuenta. Existe para
    /// que las pruebas puedan pedir el puerto 0.
    #[cfg(test)]
    #[must_use = "devuelve una configuración nueva; la original no cambia"]
    pub(crate) fn with_bind(mut self, bind: SocketAddr) -> Self {
        self.bind = bind;
        self
    }

    /// Cambia el fichero de credenciales.
    #[cfg(test)]
    #[must_use = "devuelve una configuración nueva; la original no cambia"]
    pub(crate) fn with_credentials_path(mut self, path: impl Into<PathBuf>) -> Self {
        self.credentials_path = path.into();
        self
    }

    /// Cambia los días de retención.
    #[cfg(test)]
    #[must_use = "devuelve una configuración nueva; la original no cambia"]
    pub(crate) fn with_retention_days(mut self, days: i64) -> Self {
        self.retention_days = days;
        self
    }

    /// Ruta de la base de datos del módulo.
    pub fn db_path(&self) -> &Path {
        &self.db_path
    }

    /// Dirección en la que escucha el servicio.
    pub fn bind(&self) -> SocketAddr {
        self.bind
    }

    /// Token que debe presentar la aplicación.
    pub fn ingest_token(&self) -> &str {
        &self.ingest_token
    }

    /// Días de historia que se conservan. `0` desactiva la purga.
    pub fn retention_days(&self) -> i64 {
        self.retention_days
    }

    /// Segundo de época a partir del cual se purga, o `None` si está desactivada.
    pub fn retention_cutoff(&self, now: i64) -> Option<i64> {
        if self.retention_days == 0 {
            return None;
        }
        // `saturating_mul` porque `retention_days * 86_400` desborda con valores
        // grandes, y un desbordamiento aquí recortaría la historia en vez de
        // conservarla: el fallo iría justo en la dirección peligrosa.
        Some(now.saturating_sub(self.retention_days.saturating_mul(86_400)))
    }

    /// Fichero donde se escriben las credenciales del primer arranque.
    pub fn credentials_path(&self) -> &Path {
        &self.credentials_path
    }

    /// Crea el directorio de datos si no existe.
    pub fn ensure_data_dir(&self) -> Result<(), Error> {
        for path in [self.db_path.as_path(), self.credentials_path.as_path()] {
            if let Some(parent) = path.parent()
                && !parent.as_os_str().is_empty()
                && !parent.is_dir()
            {
                std::fs::create_dir_all(parent)?;
            }
        }
        Ok(())
    }
}

/// Lee una variable de entorno distinguiendo «no está» de «no es texto».
fn read_var(name: &str) -> Result<Option<String>, Error> {
    match std::env::var(name) {
        Ok(value) => Ok(Some(value)),
        Err(std::env::VarError::NotPresent) => Ok(None),
        Err(std::env::VarError::NotUnicode(_)) => Err(Error::Config(format!(
            "{name} contiene un valor que no es texto válido"
        ))),
    }
}

/// Recorta una variable y trata la cadena vacía como ausencia.
///
/// Que una variable definida pero vacía cuente como «no configurada» es lo que
/// evita el caso clásico de `SERENITY_AUDIT_DB=` en un fichero de entorno: no es
/// una ruta relativa al directorio actual, es alguien que dejó la línea a medias.
fn trimmed(value: Option<&str>, name: &str) -> Result<Option<String>, Error> {
    match value.map(str::trim) {
        None => Ok(None),
        Some("") => Err(Error::Config(format!("{name} está definida pero vacía"))),
        Some(raw) => Ok(Some(raw.to_owned())),
    }
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]

    use super::*;

    /// Unos valores mínimos válidos: el token es obligatorio, así que cualquier
    /// prueba que no lo ponga estaría probando otra cosa.
    fn base() -> EnvValues {
        EnvValues {
            ingest_token: Some("token-de-prueba".to_owned()),
            ..Default::default()
        }
    }

    #[test]
    fn sin_variables_usa_los_valores_por_defecto() {
        let config = Config::from_values(&base()).unwrap();
        assert_eq!(config.db_path(), Path::new("data/audit-rs.sqlite3"));
        assert_eq!(config.bind().to_string(), DEFAULT_BIND);
        assert_eq!(config.retention_days(), DEFAULT_RETENTION_DAYS);
        assert_eq!(
            config.credentials_path(),
            Path::new("data/audit-rs-credentials.txt")
        );
    }

    /// El valor por defecto es solo la máquina local. Si alguien lo cambia a
    /// `0.0.0.0` sin decirlo en la revisión, este test falla: exponer el
    /// registro de fallos internos a la red no debe poder pasar desapercibido.
    #[test]
    fn por_defecto_no_escucha_fuera_de_la_maquina_local() {
        let config = Config::from_values(&base()).unwrap();
        assert!(
            config.bind().ip().is_loopback(),
            "la dirección por defecto debería ser de loopback: {}",
            config.bind()
        );
    }

    #[test]
    fn con_variables_usa_lo_indicado_y_recorta_los_espacios() {
        let config = Config::from_values(&EnvValues {
            db_path: Some("  /tmp/auditoria/tecnica.sqlite3 ".to_owned()),
            bind: Some(" 127.0.0.1:9000 ".to_owned()),
            ingest_token: Some("  otro-token  ".to_owned()),
            retention_days: Some(" 7 ".to_owned()),
            credentials: Some("/etc/audit/cred.txt".to_owned()),
        })
        .unwrap();

        assert_eq!(
            config.db_path(),
            Path::new("/tmp/auditoria/tecnica.sqlite3")
        );
        assert_eq!(config.bind().port(), 9000);
        assert_eq!(config.ingest_token(), "otro-token");
        assert_eq!(config.retention_days(), 7);
        assert_eq!(config.credentials_path(), Path::new("/etc/audit/cred.txt"));
    }

    #[test]
    fn una_variable_vacia_es_un_error_que_nombra_la_variable() {
        for (values, name) in [
            (
                EnvValues {
                    db_path: Some("   ".to_owned()),
                    ..base()
                },
                DB_PATH_ENV,
            ),
            (
                EnvValues {
                    bind: Some(String::new()),
                    ..base()
                },
                BIND_ENV,
            ),
            (
                EnvValues {
                    ingest_token: Some("  ".to_owned()),
                    ..Default::default()
                },
                INGEST_TOKEN_ENV,
            ),
            (
                EnvValues {
                    retention_days: Some(" ".to_owned()),
                    ..base()
                },
                RETENTION_ENV,
            ),
        ] {
            let error = Config::from_values(&values).unwrap_err();
            assert!(
                error.to_string().contains(name),
                "el error debe nombrar {name}: {error}"
            );
        }
    }

    /// Sin token el servicio no arranca. Es la decisión más importante de este
    /// módulo: arrancar con la puerta de escritura abierta sería peor que no
    /// arrancar.
    #[test]
    fn sin_token_de_ingesta_el_servicio_no_arranca() {
        let error = Config::from_values(&EnvValues::default()).unwrap_err();
        let message = error.to_string();
        assert!(message.contains(INGEST_TOKEN_ENV), "{message}");
        assert!(message.contains("puerta de escritura abierta"), "{message}");
    }

    #[test]
    fn una_direccion_mal_escrita_es_un_error_explicado() {
        for bad in [
            "no-es-una-direccion",
            "127.0.0.1",
            "127.0.0.1:99999",
            "300.1.1.1:80",
        ] {
            let error = Config::from_values(&EnvValues {
                bind: Some(bad.to_owned()),
                ..base()
            })
            .unwrap_err();
            assert!(error.to_string().contains(BIND_ENV), "con {bad:?}: {error}");
        }
    }

    #[test]
    fn una_retencion_que_no_es_numero_o_es_negativa_se_rechaza() {
        for bad in ["muchos", "-1", "7.5"] {
            let error = Config::from_values(&EnvValues {
                retention_days: Some(bad.to_owned()),
                ..base()
            })
            .unwrap_err();
            assert!(
                error.to_string().contains(RETENTION_ENV),
                "con {bad:?}: {error}"
            );
        }
    }

    /// `0` desactiva la purga. Es una opción legítima —hay quien quiere guardar
    /// la historia entera— y confundirla con «purga todo» borraría la base.
    #[test]
    fn la_retencion_cero_desactiva_la_purga_en_vez_de_borrarlo_todo() {
        let config = Config::from_values(&EnvValues {
            retention_days: Some("0".to_owned()),
            ..base()
        })
        .unwrap();
        assert_eq!(config.retention_cutoff(1_700_000_000), None);
    }

    #[test]
    fn el_corte_de_retencion_se_calcula_en_dias() {
        let config = Config::from_values(&EnvValues {
            retention_days: Some("7".to_owned()),
            ..base()
        })
        .unwrap();
        assert_eq!(
            config.retention_cutoff(1_700_000_000),
            Some(1_700_000_000 - 7 * 86_400)
        );
    }

    /// Con un número de días enorme, `retention_days * 86_400` desborda `i64`.
    /// Sin `saturating_mul` el resultado daría la vuelta y el corte quedaría en
    /// el futuro: se purgaría todo en vez de no purgar nada.
    #[test]
    fn una_retencion_enorme_no_desborda_hacia_el_futuro() {
        let config = Config::from_values(&EnvValues {
            retention_days: Some(i64::MAX.to_string()),
            ..base()
        })
        .unwrap();
        let cutoff = config.retention_cutoff(1_700_000_000).unwrap();
        assert!(
            cutoff <= 1_700_000_000,
            "el corte no puede estar en el futuro: {cutoff}"
        );
    }

    #[test]
    fn la_configuracion_explicita_no_depende_del_entorno() {
        let config = Config::with_db_path("/srv/audit/tecnica.sqlite3");
        assert_eq!(config.db_path(), Path::new("/srv/audit/tecnica.sqlite3"));
        assert!(!config.ingest_token().is_empty());
    }

    #[test]
    fn crea_los_directorios_de_datos_cuando_hace_falta() {
        let dir = std::env::temp_dir().join(format!("audit-rs-cfg-{}", std::process::id()));
        let db = dir.join("anidada").join("audit.sqlite3");
        let credentials = dir.join("cred").join("cred.txt");
        let config = Config::with_db_path(&db).with_credentials_path(credentials.clone());
        config.ensure_data_dir().unwrap();
        assert!(db.parent().unwrap().is_dir(), "el directorio de la base");
        assert!(
            credentials.parent().unwrap().is_dir(),
            "el directorio de credenciales"
        );
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn una_ruta_sin_directorio_no_rompe() {
        let config = Config::with_db_path("audit.sqlite3");
        assert!(config.ensure_data_dir().is_ok());
    }
}
