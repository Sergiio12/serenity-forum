//! Configuración del módulo, tomada del entorno.
//!
//! Todo lo sensible (rutas, secretos, puertos) llega por variables de entorno,
//! nunca escrito en el código ni en ficheros del repositorio: el módulo se
//! despliega junto a la aplicación pero con credenciales propias.

use std::path::{Path, PathBuf};

use crate::Error;

/// Nombre de la variable que indica dónde vive la base de datos del módulo.
pub const DB_PATH_ENV: &str = "SERENITY_AUDIT_DB";

/// Configuración resuelta y validada.
#[derive(Clone, Debug)]
pub struct Config {
    db_path: PathBuf,
}

impl Config {
    /// Lee la configuración del entorno, aplicando los valores por defecto.
    ///
    /// Por defecto la base vive en `data/audit-rs.sqlite3`, relativo al
    /// directorio de trabajo del servicio: fuera del árbol de la aplicación y de
    /// su base de datos (`apps/api-java/data/serenity.mv.db`).
    pub fn from_env() -> Result<Self, Error> {
        Self::parse(match std::env::var(DB_PATH_ENV) {
            Ok(value) => Some(value),
            Err(std::env::VarError::NotPresent) => None,
            Err(std::env::VarError::NotUnicode(_)) => {
                return Err(Error::Config(format!(
                    "{DB_PATH_ENV} contiene una ruta que no es texto válido"
                )));
            }
        })
    }

    /// Resuelve la configuración a partir del valor de la variable (o su
    /// ausencia). Separado de `from_env` a propósito: así se prueba sin tocar el
    /// entorno del proceso, que en la edición 2024 de Rust es `unsafe`.
    fn parse(value: Option<String>) -> Result<Self, Error> {
        let db_path = match value {
            Some(raw) if !raw.trim().is_empty() => PathBuf::from(raw.trim()),
            Some(_) => {
                return Err(Error::Config(format!(
                    "{DB_PATH_ENV} está definida pero vacía"
                )));
            }
            None => PathBuf::from("data").join("audit-rs.sqlite3"),
        };
        Ok(Self { db_path })
    }

    /// Construye una configuración explícita (para pruebas y herramientas).
    pub fn with_db_path(db_path: impl Into<PathBuf>) -> Self {
        Self {
            db_path: db_path.into(),
        }
    }

    /// Ruta de la base de datos del módulo.
    pub fn db_path(&self) -> &Path {
        &self.db_path
    }

    /// Crea el directorio de datos si no existe.
    pub fn ensure_data_dir(&self) -> Result<(), Error> {
        if let Some(parent) = self.db_path.parent()
            && !parent.as_os_str().is_empty()
            && !parent.is_dir()
        {
            std::fs::create_dir_all(parent)?;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]

    use super::*;

    fn parse(value: Option<&str>) -> Result<Config, Error> {
        Config::parse(value.map(str::to_owned))
    }

    #[test]
    fn sin_variable_usa_la_ruta_por_defecto() {
        let config = parse(None).unwrap();
        assert_eq!(config.db_path(), Path::new("data/audit-rs.sqlite3"));
    }

    #[test]
    fn con_variable_usa_la_ruta_indicada_y_recorta_los_espacios() {
        let config = parse(Some("  /tmp/auditoria/tecnica.sqlite3 ")).unwrap();
        assert_eq!(
            config.db_path(),
            Path::new("/tmp/auditoria/tecnica.sqlite3")
        );
    }

    #[test]
    fn la_variable_vacia_es_un_error_explicado() {
        let error = parse(Some("   ")).unwrap_err();
        assert!(
            error.to_string().contains(DB_PATH_ENV),
            "el error debe nombrar la variable: {error}"
        );
    }

    #[test]
    fn la_configuracion_explicita_no_depende_del_entorno() {
        let config = Config::with_db_path("/srv/audit/tecnica.sqlite3");
        assert_eq!(config.db_path(), Path::new("/srv/audit/tecnica.sqlite3"));
    }

    #[test]
    fn crea_el_directorio_de_datos_cuando_hace_falta() {
        let dir = std::env::temp_dir().join(format!("audit-rs-cfg-{}", std::process::id()));
        let db = dir.join("anidada").join("audit.sqlite3");
        let config = Config::with_db_path(&db);
        config.ensure_data_dir().unwrap();
        assert!(db.parent().unwrap().is_dir(), "el directorio debe existir");
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn una_ruta_sin_directorio_no_rompe() {
        let config = Config::with_db_path("audit.sqlite3");
        assert!(config.ensure_data_dir().is_ok());
    }
}
