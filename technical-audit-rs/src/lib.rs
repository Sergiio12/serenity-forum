//! Módulo externo de auditoría técnica del foro Serenity.
//!
//! # Qué es esto
//!
//! Un servicio **independiente** de la aplicación: proceso aparte, puerto aparte,
//! base de datos aparte (SQLite propio) y autenticación aparte. Recoge las
//! señales técnicas del foro — respuestas 4xx/5xx, excepciones, incidentes,
//! correlaciones — y ofrece las herramientas para diagnosticarlas.
//!
//! # Por qué no vive dentro del foro
//!
//! La administración funcional (quién puede borrar un mensaje, banear a un
//! usuario, resolver una denuncia) y la administración técnica (quién puede ver
//! una traza, una consulta SQL o el estado del sistema) son responsabilidades
//! distintas con riesgos distintos. Mezclarlas hace que un administrador de la
//! comunidad acabe con acceso a información interna que no necesita. Por eso:
//!
//!   · La aplicación **no lee** esta base de datos: solo le envía señales.
//! //!   · Este módulo **no expone** su código ni su estructura a la aplicación.
//!   · El acceso aquí exige credenciales propias, de perfil técnico.
//!
//! # Restricciones de la crate
//!
//! `unsafe` solo en [`db`], que es donde vive el FFI de SQLite. Fuera de ahí no
//! compila, y esa frontera la vigila el compilador en vez de una revisión humana.
#![deny(unsafe_code)]

pub mod auth;
pub mod client;
pub mod config;
pub mod console;
pub mod crypto;
pub mod dashboard;
pub mod db;
pub mod http;
pub mod json;
pub mod mysql;
pub mod query;
pub mod schema;
pub mod server;
pub mod service;
pub mod store;
pub mod ui;

/// Error de arranque del módulo.
#[derive(Debug)]
pub enum Error {
    /// Configuración inválida o incompleta.
    Config(String),
    /// Fallo al preparar el sistema de ficheros.
    Io(String),
    /// Fallo en la base de datos.
    Db(db::Error),
    /// Fallo hablando con un servidor MySQL del backend opcional.
    Mysql(String),
    /// Fallo hablando con el servicio: no está, rechazó la sesión o contestó algo
    /// que no se pudo leer. Lo usa el cuadro de mando, que es un cliente del
    /// propio servicio.
    Network(String),
}

impl From<db::Error> for Error {
    fn from(error: db::Error) -> Self {
        Self::Db(error)
    }
}

impl From<std::io::Error> for Error {
    fn from(error: std::io::Error) -> Self {
        Self::Io(error.to_string())
    }
}

impl std::fmt::Display for Error {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Config(text) => write!(f, "configuración: {text}"),
            Self::Io(text) => write!(f, "sistema de ficheros: {text}"),
            Self::Db(error) => write!(f, "{error}"),
            Self::Network(text) => write!(f, "servicio: {text}"),
            Self::Mysql(text) => write!(f, "mysql: {text}"),
        }
    }
}

impl std::error::Error for Error {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::Db(error) => Some(error),
            Self::Config(_) | Self::Io(_) | Self::Network(_) | Self::Mysql(_) => None,
        }
    }
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]

    use std::error::Error as _;

    use super::*;

    #[test]
    fn los_errores_se_explican_y_encadenan_su_causa() {
        let db_error = db::Error::new(1, "no such table: evento".to_owned());
        let error = Error::from(db_error);
        assert!(error.to_string().contains("no such table"), "{error}");
        assert!(error.source().is_some(), "la causa debe estar encadenada");

        let config = Error::Config("falta el puerto".to_owned());
        assert!(config.to_string().contains("puerto"));
        assert!(config.source().is_none());
    }
}
