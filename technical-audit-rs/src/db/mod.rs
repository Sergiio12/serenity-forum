//! Envoltura segura sobre el FFI de SQLite.
//!
//! Es la única capa del módulo que toca `unsafe`, y por eso la crate lo prohíbe
//! en el resto (`#![deny(unsafe_code)]` en `main.rs`): si mañana aparece un
//! `unsafe` fuera de aquí, no compila.
//!
//! Contrato de la envoltura:
//!   · Las conexiones se abren en modo serializado (`SQLITE_OPEN_FULLMUTEX`), así
//!     que un `Db` puede viajar entre hilos (`Send`). Las sentencias preparadas,
//!     no: viven atadas a la conexión con un tiempo de vida y se finalizan al
//!     caer.
//!   · Los índices de parámetro de `bind_*` empiezan en 0 (SQLite los cuenta
//!     desde 1; la conversión se hace aquí dentro). Los de `column_*` también
//!     empiezan en 0, igual que en la C API.
//!   · Ningún método entra en pánico con datos de la base: lo que puede fallar
//!     devuelve `Result`.
//!   · Los textos se leen como UTF-8 permisivo (`from_utf8_lossy`): un servicio
//!     de diagnóstico no puede caerse porque alguien guardó bytes raros, y
//!     perder un acento en un volcado no cambia el diagnóstico.
#![allow(unsafe_code)]

mod ffi;

use std::ffi::{CStr, CString, c_int};
use std::fmt;
use std::path::Path;
use std::ptr::NonNull;

/// Resultado de las operaciones de base de datos.
pub type Result<T> = std::result::Result<T, Error>;

/// Error de SQLite, con el código ampliado y el mensaje de la propia biblioteca.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Error {
    /// Código de resultado de SQLite (`SQLITE_*`, en su forma ampliada).
    pub code: i32,
    /// Mensaje legible que devuelve SQLite.
    pub message: String,
}

impl Error {
    /// Construye el error a partir de un código y el mensaje de la conexión.
    fn from_db(db: NonNull<ffi::Sqlite>, code: c_int) -> Self {
        // SAFETY: el handle es válido mientras `Db` viva, y `sqlite3_errmsg`
        // devuelve memoria propiedad de SQLite (no hay que liberarla).
        let message = unsafe { CStr::from_ptr(ffi::sqlite3_errmsg(db.as_ptr())) }
            .to_string_lossy()
            .into_owned();
        Self { code, message }
    }

    /// Construye un error con un código y un mensaje ya conocidos.
    pub(crate) fn new(code: i32, message: String) -> Self {
        Self { code, message }
    }

    /// Error propio de la envoltura (uso incorrecto, no fallo de SQLite).
    fn invalid(message: impl Into<String>) -> Self {
        Self {
            // -1 no es un código de SQLite: marca los errores de la envoltura.
            code: -1,
            message: message.into(),
        }
    }
}

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "SQLite (código {}): {}", self.code, self.message)
    }
}

impl std::error::Error for Error {}

/// Una conexión con la base de datos del módulo.
///
/// Se cierra sola al caer (`sqlite3_close_v2`), que es tolerante con sentencias
/// aún vivas: no deja la base colgada si el orden de liberación no es el ideal.
pub struct Db {
    handle: NonNull<ffi::Sqlite>,
}

// SAFETY: la conexión se abre con `SQLITE_OPEN_FULLMUTEX` (modo serializado de
// SQLite), que hace que la propia biblioteca bloquee internamente cada llamada.
unsafe impl Send for Db {}

impl Db {
    /// Abre (y crea si no existe) la base de datos de `path`.
    pub fn open(path: &Path) -> Result<Self> {
        let c = Self::c_path(path)?;
        let db = Self::connect(
            &c,
            ffi::OPEN_READWRITE | ffi::OPEN_CREATE | ffi::OPEN_FULLMUTEX,
        )?;
        db.tune()?;
        Ok(db)
    }

    /// Abre la base de datos de `path` en modo solo lectura.
    ///
    /// Se usa para las herramientas de diagnóstico que no deben poder escribir.
    pub fn open_readonly(path: &Path) -> Result<Self> {
        let c = Self::c_path(path)?;
        let db = Self::connect(&c, ffi::OPEN_READONLY | ffi::OPEN_FULLMUTEX)?;
        db.tune()?;
        Ok(db)
    }

    /// Base de datos en memoria: para las pruebas y para los arranques en seco.
    pub fn in_memory() -> Result<Self> {
        let name =
            CString::new(":memory:").map_err(|_| Error::invalid("ruta de memoria inválida"))?;
        let db = Self::connect(
            &name,
            ffi::OPEN_READWRITE | ffi::OPEN_CREATE | ffi::OPEN_FULLMUTEX,
        )?;
        db.tune()?;
        Ok(db)
    }

    /// Versión de la libsqlite3 enlazada, tal como la informa la biblioteca.
    pub fn version() -> &'static str {
        // SAFETY: `sqlite3_libversion` devuelve un puntero a una cadena estática
        // de la biblioteca, válida durante todo el proceso.
        let c = unsafe { CStr::from_ptr(ffi::sqlite3_libversion()) };
        c.to_str().unwrap_or("desconocida")
    }

    /// Modo de hilos con el que se compiló la libsqlite3 enlazada.
    ///
    /// 0 = sin mutexes (no vale para este módulo), 1 = multi-hilo, 2 =
    /// serializado. Las distribuciones de Linux suelen traer 1: por eso las
    /// conexiones se abren siempre con `SQLITE_OPEN_FULLMUTEX`.
    pub fn threadsafe_mode() -> i32 {
        // SAFETY: función sin argumentos ni memoria devuelta.
        unsafe { ffi::sqlite3_threadsafe() }
    }

    /// Ejecuta SQL que no devuelve filas (DDL, PRAGMAs, una sentencia suelta).
    ///
    /// Devuelve el número de filas afectadas por la última sentencia.
    pub fn exec(&self, sql: &str) -> Result<usize> {
        let c =
            CString::new(sql).map_err(|_| Error::invalid("SQL con bytes nulos intercalados"))?;
        let mut raw_message: *mut std::ffi::c_char = std::ptr::null_mut();
        // SAFETY: `c` vive hasta el final de la función y SQLite copia lo que
        // necesita; el callback es nulo porque no se esperan filas.
        let code = unsafe {
            ffi::sqlite3_exec(
                self.handle.as_ptr(),
                c.as_ptr(),
                None,
                std::ptr::null_mut(),
                &raw mut raw_message,
            )
        };
        if code != ffi::OK {
            // Cuando exec falla con callback nulo, SQLite reserva el mensaje: se
            // lee y se libera con `sqlite3_free` para no perder memoria.
            let message = if raw_message.is_null() {
                Error::from_db(self.handle, code)
            } else {
                // SAFETY: el puntero lo reservó SQLite y se libera aquí mismo.
                let owned = unsafe { CStr::from_ptr(raw_message) }
                    .to_string_lossy()
                    .into_owned();
                unsafe { ffi::sqlite3_free(raw_message.cast()) };
                Error {
                    code,
                    message: owned,
                }
            };
            return Err(message);
        }
        Ok(self.changes())
    }

    /// Prepara una sentencia. Se finaliza sola al caer.
    pub fn prepare(&self, sql: &str) -> Result<Stmt<'_>> {
        let c =
            CString::new(sql).map_err(|_| Error::invalid("SQL con bytes nulos intercalados"))?;
        let mut raw: *mut ffi::Stmt = std::ptr::null_mut();
        // SAFETY: `c` vive hasta el final de la llamada (SQLite copia el SQL) y
        // `raw` recibe un handle válido o queda nulo si falla.
        let code = unsafe {
            ffi::sqlite3_prepare_v2(
                self.handle.as_ptr(),
                c.as_ptr(),
                -1,
                &raw mut raw,
                std::ptr::null_mut(),
            )
        };
        if code != ffi::OK || raw.is_null() {
            return Err(Error::from_db(self.handle, code));
        }
        // SAFETY: SQLite acaba de devolver un handle válido en `raw`.
        let handle = unsafe { NonNull::new_unchecked(raw) };
        Ok(Stmt { db: self, handle })
    }

    /// Lee un PRAGMA de un solo valor y lo devuelve como texto.
    ///
    /// El nombre de un PRAGMA no se puede enlazar como parámetro, así que se
    /// valida antes de interpolarse: solo letras ASCII, dígitos y guion bajo.
    /// Sin ese filtro, quien pudiera elegir el nombre podría ejecutar SQL.
    pub fn pragma_text(&self, name: &str) -> Result<String> {
        let valido =
            !name.is_empty() && name.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_');
        if !valido {
            return Err(Error::invalid(format!(
                "nombre de PRAGMA no permitido: {name:?}"
            )));
        }
        let mut stmt = self.prepare(&format!("PRAGMA {name}"))?;
        if stmt.step()? {
            Ok(stmt.column_text(0)?.unwrap_or_default())
        } else {
            Ok(String::new())
        }
    }

    /// `rowid` de la última inserción de esta conexión.
    pub fn last_insert_rowid(&self) -> i64 {
        // SAFETY: función de solo lectura sobre un handle válido.
        unsafe { ffi::sqlite3_last_insert_rowid(self.handle.as_ptr()) }
    }

    /// Filas afectadas por la última sentencia de escritura.
    pub fn changes(&self) -> usize {
        // SAFETY: función de solo lectura sobre un handle válido.
        let n = unsafe { ffi::sqlite3_changes(self.handle.as_ptr()) };
        usize::try_from(n).unwrap_or(0)
    }

    /// Abre una transacción que se revierte sola si no se confirma.
    ///
    /// `BEGIN IMMEDIATE` a propósito: este módulo escribe desde varios hilos y
    /// así el bloqueo de escritura se toma al empezar, no a mitad, que es cuando
    /// aparecen los `SQLITE_BUSY` difíciles de reproducir.
    pub fn transaction(&mut self) -> Result<Tx<'_>> {
        self.exec("BEGIN IMMEDIATE")?;
        Ok(Tx {
            db: self,
            terminado: false,
        })
    }

    /// Convierte una ruta en `CString`, que es lo que espera la C API.
    fn c_path(path: &Path) -> Result<CString> {
        let text = path.to_string_lossy();
        CString::new(text.as_ref()).map_err(|_| Error::invalid("ruta con bytes nulos"))
    }

    /// Abre la conexión y la deja preparada, sin pragmas todavía.
    fn connect(path: &CStr, flags: c_int) -> Result<Self> {
        let mut raw: *mut ffi::Sqlite = std::ptr::null_mut();
        // SAFETY: `path` vive durante la llamada y `raw` recibe el handle.
        let code =
            unsafe { ffi::sqlite3_open_v2(path.as_ptr(), &raw mut raw, flags, std::ptr::null()) };
        if raw.is_null() {
            // Sin conexión no hay `sqlite3_errmsg`: se usa la tabla estática de
            // mensajes de SQLite, que sí está disponible.
            // SAFETY: `sqlite3_errstr` devuelve una cadena estática de la biblioteca.
            let message = unsafe { CStr::from_ptr(ffi::sqlite3_errstr(code)) }
                .to_string_lossy()
                .into_owned();
            return Err(Error::new(code, message));
        }
        // SAFETY: `raw` acaba de recibir un handle (SQLite lo reserva incluso
        // cuando la apertura falla, y hay que liberarlo igualmente).
        let handle = unsafe { NonNull::new_unchecked(raw) };
        if code != ffi::OK {
            let error = Error::from_db(handle, code);
            // SAFETY: se libera el handle de la conexión fallida.
            unsafe { ffi::sqlite3_close_v2(handle.as_ptr()) };
            return Err(error);
        }
        Ok(Self { handle })
    }

    /// Ajustes que se aplican a toda conexión del módulo.
    fn tune(&self) -> Result<()> {
        // Los códigos ampliados dicen *por qué* falló algo (`SQLITE_BUSY_SNAPSHOT`
        // no es lo mismo que `SQLITE_BUSY`), que es justo lo que un servicio de
        // diagnóstico necesita registrar.
        self.raw_call(|db| unsafe { ffi::sqlite3_extended_result_codes(db, 1) })?;
        // Dos segundos esperando el lock antes de rendirse: suficiente para los
        // volcados de retención, insuficiente para colgar una petición.
        self.raw_call(|db| unsafe { ffi::sqlite3_busy_timeout(db, 2_000) })?;
        self.exec("PRAGMA foreign_keys = ON")?;
        self.exec("PRAGMA journal_mode = WAL")?;
        self.exec("PRAGMA synchronous = NORMAL")?;
        Ok(())
    }

    /// Llamada trivial sobre el handle, traduciendo el código de resultado.
    fn raw_call<F>(&self, call: F) -> Result<()>
    where
        F: FnOnce(*mut ffi::Sqlite) -> c_int,
    {
        let code = call(self.handle.as_ptr());
        if code == ffi::OK {
            Ok(())
        } else {
            Err(Error::from_db(self.handle, code))
        }
    }
}

impl Drop for Db {
    fn drop(&mut self) {
        // SAFETY: el handle es nuestro y no se vuelve a usar después.
        unsafe { ffi::sqlite3_close_v2(self.handle.as_ptr()) };
    }
}

/// Transacción en curso: si se libera sin `commit`, se revierte.
pub struct Tx<'db> {
    db: &'db mut Db,
    terminado: bool,
}

impl Tx<'_> {
    /// Ejecuta SQL dentro de la transacción.
    ///
    /// Sin este método solo se podría confirmar o revertir, y cualquier escritura
    /// transaccional tendría que hacerse con `exec` a secas sobre la conexión: es
    /// decir, fuera de la garantía de que o entra todo o no entra nada.
    pub fn exec(&mut self, sql: &str) -> Result<usize> {
        self.db.exec(sql)
    }

    /// Prepara una sentencia dentro de la transacción.
    ///
    /// El tiempo de vida queda atado al préstamo de la transacción, así que una
    /// sentencia no puede sobrevivir al `commit`: usarla después hablaría con una
    /// conexión que ya no está en transacción, y el compilador no lo permite.
    pub fn prepare(&mut self, sql: &str) -> Result<Stmt<'_>> {
        self.db.prepare(sql)
    }

    /// Confirma la transacción.
    pub fn commit(mut self) -> Result<()> {
        self.db.exec("COMMIT")?;
        self.terminado = true;
        Ok(())
    }

    /// Revierte la transacción de forma explícita.
    pub fn rollback(mut self) -> Result<()> {
        self.db.exec("ROLLBACK")?;
        self.terminado = true;
        Ok(())
    }
}

impl Drop for Tx<'_> {
    fn drop(&mut self) {
        if !self.terminado {
            // Si el COMMIT falló o la función salió por un `?`, se revierte. El
            // error del ROLLBACK se descarta a propósito: ya hay otro en camino.
            let _ = self.db.exec("ROLLBACK");
        }
    }
}

/// Sentencia preparada, atada a la conexión que la creó.
pub struct Stmt<'db> {
    db: &'db Db,
    handle: NonNull<ffi::Stmt>,
}

impl Stmt<'_> {
    /// Número de parámetros `?` de la sentencia.
    pub fn parameter_count(&self) -> usize {
        // SAFETY: solo lectura sobre un handle válido.
        let n = unsafe { ffi::sqlite3_bind_parameter_count(self.handle.as_ptr()) };
        usize::try_from(n).unwrap_or(0)
    }

    /// Número de columnas del resultado.
    pub fn column_count(&self) -> usize {
        // SAFETY: solo lectura sobre un handle válido.
        let n = unsafe { ffi::sqlite3_column_count(self.handle.as_ptr()) };
        usize::try_from(n).unwrap_or(0)
    }

    /// Enlaza un entero (índice de parámetro desde 0).
    pub fn bind_i64(&mut self, index: usize, value: i64) -> Result<()> {
        let i = Self::parameter_index(index, self.parameter_count())?;
        // SAFETY: handle válido e índice comprobado.
        self.check(unsafe { ffi::sqlite3_bind_int64(self.handle.as_ptr(), i, value) })
    }

    /// Enlaza un texto (índice de parámetro desde 0).
    pub fn bind_text(&mut self, index: usize, value: &str) -> Result<()> {
        let i = Self::parameter_index(index, self.parameter_count())?;
        let length = c_int::try_from(value.len())
            .map_err(|_| Error::invalid("texto demasiado largo para SQLite"))?;
        // SAFETY: `value` vive durante la llamada y `SQLITE_TRANSIENT` hace que
        // SQLite copie los bytes, así que no queda ningún préstamo colgando.
        self.check(unsafe {
            ffi::sqlite3_bind_text(
                self.handle.as_ptr(),
                i,
                value.as_ptr().cast::<std::ffi::c_char>(),
                length,
                ffi::transient(),
            )
        })
    }

    /// Enlaza un texto opcional: `None` se convierte en NULL.
    pub fn bind_optional_text(&mut self, index: usize, value: Option<&str>) -> Result<()> {
        match value {
            Some(text) => self.bind_text(index, text),
            None => self.bind_null(index),
        }
    }

    /// Enlaza bytes (índice de parámetro desde 0).
    pub fn bind_blob(&mut self, index: usize, value: &[u8]) -> Result<()> {
        let i = Self::parameter_index(index, self.parameter_count())?;
        let length = c_int::try_from(value.len())
            .map_err(|_| Error::invalid("blob demasiado largo para SQLite"))?;
        // SAFETY: igual que en `bind_text`, con `SQLITE_TRANSIENT`.
        self.check(unsafe {
            ffi::sqlite3_bind_blob(
                self.handle.as_ptr(),
                i,
                value.as_ptr().cast(),
                length,
                ffi::transient(),
            )
        })
    }

    /// Enlaza un número real (índice de parámetro desde 0).
    ///
    /// Los valores no finitos se rechazan. SQLite los guardaría como los textos
    /// `NaN` e `Inf`, y una columna REAL con eso dentro deja de ser agregable sin
    /// avisar: el `AVG` de una serie con un `NaN` no es un número, y la gráfica
    /// que la dibuja se queda en blanco sin explicar por qué.
    pub fn bind_f64(&mut self, index: usize, value: f64) -> Result<()> {
        if !value.is_finite() {
            return Err(Error::new(
                -1,
                format!("no se puede enlazar el valor no finito {value}"),
            ));
        }
        let i = Self::parameter_index(index, self.parameter_count())?;
        // SAFETY: handle válido e índice comprobado; SQLite copia el valor.
        self.check(unsafe { ffi::sqlite3_bind_double(self.handle.as_ptr(), i, value) })
    }

    /// Enlaza NULL (índice de parámetro desde 0).
    pub fn bind_null(&mut self, index: usize) -> Result<()> {
        let i = Self::parameter_index(index, self.parameter_count())?;
        // SAFETY: handle válido e índice comprobado.
        self.check(unsafe { ffi::sqlite3_bind_null(self.handle.as_ptr(), i) })
    }

    /// Avanza un paso: `Ok(true)` si hay fila disponible, `Ok(false)` si terminó.
    pub fn step(&mut self) -> Result<bool> {
        // SAFETY: handle válido.
        let code = unsafe { ffi::sqlite3_step(self.handle.as_ptr()) };
        match code {
            ffi::ROW => Ok(true),
            ffi::DONE => Ok(false),
            _ => Err(self.db_error(code)),
        }
    }

    /// Ejecuta una sentencia de escritura y devuelve las filas afectadas.
    pub fn execute(&mut self) -> Result<usize> {
        while self.step()? {}
        Ok(self.db.changes())
    }

    /// Deja la sentencia lista para volver a ejecutarse con otros parámetros.
    pub fn reset(&mut self) -> Result<()> {
        // SAFETY: handle válido.
        let code = unsafe { ffi::sqlite3_reset(self.handle.as_ptr()) };
        if code != ffi::OK {
            return Err(self.db_error(code));
        }
        // SAFETY: handle válido.
        self.check(unsafe { ffi::sqlite3_clear_bindings(self.handle.as_ptr()) })
    }

    /// Lee una columna como entero (índice desde 0).
    pub fn column_i64(&self, index: usize) -> Result<i64> {
        let i = self.column_index(index)?;
        // SAFETY: índice comprobado sobre un handle válido.
        Ok(unsafe { ffi::sqlite3_column_int64(self.handle.as_ptr(), i) })
    }

    /// Lee una columna como número real (índice desde 0).
    ///
    /// SQLite convierte a REAL lo que haga falta, así que una columna entera se
    /// lee sin error. Lo que no se puede es perder precisión al guardar, y por
    /// eso [`Stmt::bind_f64`] escribe el tipo nativo y no su texto.
    pub fn column_f64(&self, index: usize) -> Result<f64> {
        let i = self.column_index(index)?;
        // SAFETY: índice comprobado sobre un handle válido.
        Ok(unsafe { ffi::sqlite3_column_double(self.handle.as_ptr(), i) })
    }

    /// Lee una columna como texto (índice desde 0); `None` si es NULL.
    pub fn column_text(&self, index: usize) -> Result<Option<String>> {
        let i = self.column_index(index)?;
        // SAFETY: índice comprobado; el puntero es válido hasta el siguiente paso.
        let (raw, length) = unsafe {
            (
                ffi::sqlite3_column_text(self.handle.as_ptr(), i),
                ffi::sqlite3_column_bytes(self.handle.as_ptr(), i),
            )
        };
        if raw.is_null() {
            return Ok(None);
        }
        let size = usize::try_from(length).unwrap_or(0);
        // SAFETY: SQLite garantiza `length` bytes legibles en `raw`.
        let bytes = unsafe { std::slice::from_raw_parts(raw, size) };
        Ok(Some(String::from_utf8_lossy(bytes).into_owned()))
    }

    /// Lee una columna como bytes (índice desde 0); `None` si es NULL.
    pub fn column_blob(&self, index: usize) -> Result<Option<Vec<u8>>> {
        let i = self.column_index(index)?;
        // SAFETY: índice comprobado sobre un handle válido.
        let (raw, length) = unsafe {
            (
                ffi::sqlite3_column_blob(self.handle.as_ptr(), i),
                ffi::sqlite3_column_bytes(self.handle.as_ptr(), i),
            )
        };
        if raw.is_null() {
            return Ok(None);
        }
        let size = usize::try_from(length).unwrap_or(0);
        // SAFETY: SQLite garantiza `length` bytes legibles en `raw`.
        Ok(Some(
            unsafe { std::slice::from_raw_parts(raw.cast::<u8>(), size) }.to_vec(),
        ))
    }

    /// Nombre de una columna del resultado (índice desde 0).
    pub fn column_name(&self, index: usize) -> Result<String> {
        let i = self.column_index(index)?;
        // SAFETY: índice comprobado; la cadena pertenece a SQLite.
        let raw = unsafe { ffi::sqlite3_column_name(self.handle.as_ptr(), i) };
        if raw.is_null() {
            return Ok(String::new());
        }
        // SAFETY: SQLite devuelve un nombre de columna en UTF-8 terminado en nul.
        Ok(unsafe { CStr::from_ptr(raw) }
            .to_string_lossy()
            .into_owned())
    }

    /// Tipo declarado por SQLite para una columna (índice desde 0).
    pub fn column_is_null(&self, index: usize) -> Result<bool> {
        let i = self.column_index(index)?;
        // SAFETY: índice comprobado sobre un handle válido.
        Ok(unsafe { ffi::sqlite3_column_type(self.handle.as_ptr(), i) } == ffi::NULL)
    }

    /// Convierte el índice de parámetro de Rust (desde 0) al de SQLite (desde 1).
    fn parameter_index(index: usize, count: usize) -> Result<c_int> {
        if index >= count {
            return Err(Error::invalid(format!(
                "parámetro {index} fuera de rango (la sentencia acepta {count})"
            )));
        }
        c_int::try_from(index + 1).map_err(|_| Error::invalid("índice de parámetro fuera de rango"))
    }

    /// Comprueba que el índice de columna existe.
    fn column_index(&self, index: usize) -> Result<c_int> {
        let count = self.column_count();
        if index >= count {
            return Err(Error::invalid(format!(
                "columna {index} fuera de rango (el resultado tiene {count})"
            )));
        }
        c_int::try_from(index).map_err(|_| Error::invalid("índice de columna fuera de rango"))
    }

    /// Traduce un código de resultado a error, con el mensaje de la conexión.
    fn db_error(&self, code: c_int) -> Error {
        self.db.error(code)
    }

    /// Comprueba que una llamada de enlace/devolución fue bien.
    fn check(&self, code: c_int) -> Result<()> {
        if code == ffi::OK {
            Ok(())
        } else {
            Err(self.db.error(code))
        }
    }
}

impl Db {
    /// Error con el mensaje de esta conexión.
    fn error(&self, code: c_int) -> Error {
        Error::from_db(self.handle, code)
    }
}

impl Drop for Stmt<'_> {
    fn drop(&mut self) {
        // SAFETY: el handle es nuestro y no se vuelve a usar después.
        unsafe { ffi::sqlite3_finalize(self.handle.as_ptr()) };
    }
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]

    use super::*;

    fn memoria() -> Db {
        Db::in_memory().unwrap()
    }

    #[test]
    fn informa_de_la_version_enlazada() {
        assert!(Db::version().starts_with('3'), "versión: {}", Db::version());
    }

    #[test]
    fn la_conexion_viaja_a_otro_hilo_y_sigue_funcionando() {
        // El contrato que justifica `unsafe impl Send`: la conexión se mueve a
        // otro hilo y allí funciona. Dos condiciones se comprueban de verdad:
        //   · libsqlite3 compilada con mutexes (si no, ni FULLMUTEX la salva);
        //   · la conexión abierta en modo serializado responde tras el viaje.
        // El uso *concurrente* de una misma conexión sigue exigiendo cerrojo
        // externo: la crate implementa Send y no Sync, a propósito.
        assert!(
            Db::threadsafe_mode() >= 1,
            "libsqlite3 sin mutexes no serviría: {}",
            Db::threadsafe_mode()
        );

        let db = memoria();
        db.exec("CREATE TABLE t (a INTEGER)").unwrap();

        let hilo = std::thread::spawn(move || {
            db.exec("INSERT INTO t (a) VALUES (11)").unwrap();
            let mut query = db.prepare("SELECT sum(a) FROM t").unwrap();
            query.step().unwrap();
            let total = query.column_i64(0).unwrap();
            (total, db.pragma_text("journal_mode").unwrap())
        });

        let (total, journal) = hilo.join().unwrap();
        assert_eq!(total, 11, "los datos siguen ahí en el otro hilo");
        assert!(
            !journal.is_empty(),
            "el PRAGMA responde tras mover la conexión"
        );
    }

    #[test]
    fn inserta_y_lee_con_parametros_enlazados() {
        let db = memoria();
        db.exec("CREATE TABLE evento (id INTEGER PRIMARY KEY, nombre TEXT NOT NULL, veces INTEGER NOT NULL)")
            .unwrap();

        let mut stmt = db
            .prepare("INSERT INTO evento (nombre, veces) VALUES (?, ?)")
            .unwrap();
        stmt.bind_text(0, "error_http").unwrap();
        stmt.bind_i64(1, 7).unwrap();
        assert_eq!(stmt.execute().unwrap(), 1, "una fila insertada");
        assert_eq!(db.last_insert_rowid(), 1);

        let mut query = db
            .prepare("SELECT id, nombre, veces FROM evento WHERE veces > ?")
            .unwrap();
        query.bind_i64(0, 6).unwrap();
        assert!(query.step().unwrap(), "debe devolver la fila");
        assert_eq!(query.column_i64(0).unwrap(), 1);
        assert_eq!(query.column_text(1).unwrap().as_deref(), Some("error_http"));
        assert_eq!(query.column_i64(2).unwrap(), 7);
        assert!(!query.step().unwrap(), "no hay más filas");
    }

    #[test]
    fn el_texto_en_utf8_va_y_vuelve_intacto() {
        let db = memoria();
        db.exec("CREATE TABLE t (texto TEXT)").unwrap();
        let mut stmt = db.prepare("INSERT INTO t (texto) VALUES (?)").unwrap();
        stmt.bind_text(0, "excepción en Búsqueda — «ñ» ✓").unwrap();
        stmt.execute().unwrap();

        let mut query = db.prepare("SELECT texto FROM t").unwrap();
        query.step().unwrap();
        assert_eq!(
            query.column_text(0).unwrap().as_deref(),
            Some("excepción en Búsqueda — «ñ» ✓")
        );
    }

    #[test]
    fn los_nulos_se_leen_como_none() {
        let db = memoria();
        db.exec("CREATE TABLE t (texto TEXT, datos BLOB)").unwrap();
        let mut stmt = db
            .prepare("INSERT INTO t (texto, datos) VALUES (?, ?)")
            .unwrap();
        stmt.bind_optional_text(0, None).unwrap();
        stmt.bind_blob(1, &[1, 2, 3]).unwrap();
        stmt.execute().unwrap();

        let mut query = db.prepare("SELECT texto, datos FROM t").unwrap();
        query.step().unwrap();
        assert!(query.column_is_null(0).unwrap(), "el texto es NULL");
        assert_eq!(query.column_text(0).unwrap(), None);
        assert_eq!(query.column_blob(1).unwrap(), Some(vec![1, 2, 3]));
    }

    #[test]
    fn el_sql_mal_formado_devuelve_un_error_con_mensaje() {
        let db = memoria();
        let error = db.exec("SELECT * FROM tabla_que_no_existe").unwrap_err();
        assert!(
            error.message.contains("tabla_que_no_existe"),
            "el mensaje debe venir de SQLite: {error}"
        );
        assert_ne!(error.code, 0);
    }

    #[test]
    fn los_indices_fuera_de_rango_no_entran_en_panico() {
        let db = memoria();
        db.exec("CREATE TABLE t (a INTEGER)").unwrap();
        let mut stmt = db.prepare("SELECT a FROM t").unwrap();
        assert!(stmt.column_i64(3).is_err(), "columna inexistente");
        assert!(
            stmt.bind_text(0, "x").is_err(),
            "la SELECT no tiene parámetros"
        );
        assert!(stmt.column_name(0).is_ok(), "la columna 0 sí existe");
    }

    #[test]
    fn la_transaccion_se_confirma_o_se_revierte_sola() {
        let db = memoria();
        db.exec("CREATE TABLE t (a INTEGER)").unwrap();

        let mut db = db;
        db.transaction().unwrap().commit().unwrap();
        let mut stmt = db.prepare("INSERT INTO t (a) VALUES (?)").unwrap();
        stmt.bind_i64(0, 1).unwrap();
        stmt.execute().unwrap();
        drop(stmt);

        // Sin commit: al salir del bloque, ROLLBACK.
        {
            let tx = db.transaction().unwrap();
            let mut stmt = tx_db(&tx).prepare("INSERT INTO t (a) VALUES (?)").unwrap();
            stmt.bind_i64(0, 2).unwrap();
            stmt.execute().unwrap();
        }

        let mut query = db.prepare("SELECT count(*) FROM t").unwrap();
        query.step().unwrap();
        assert_eq!(
            query.column_i64(0).unwrap(),
            1,
            "solo sobrevive la confirmada"
        );
    }

    /// Presta la conexión de una transacción para seguir trabajando con ella.
    fn tx_db<'a>(tx: &'a Tx<'_>) -> &'a Db {
        tx.db
    }

    #[test]
    fn changes_cuenta_filas_escritas_no_ddl() {
        // Detalle que se da por supuesto y no es cierto: el DDL no reporta filas.
        let db = memoria();
        db.exec("CREATE TABLE t (a INTEGER)").unwrap();
        assert_eq!(db.changes(), 0, "crear una tabla no cambia filas");
        db.exec("INSERT INTO t (a) VALUES (1)").unwrap();
        assert_eq!(db.changes(), 1);
        db.exec("UPDATE t SET a = 2").unwrap();
        assert_eq!(db.changes(), 1);
        db.exec("DELETE FROM t WHERE a > 100").unwrap();
        assert_eq!(db.changes(), 0, "borrar sin coincidencias no cambia nada");
    }

    #[test]
    fn el_pragma_rechaza_nombres_que_no_son_identificadores() {
        // El nombre de un PRAGMA no se puede enlazar: si no se filtra, quien lo
        // eligiera podría ejecutar SQL arbitrario.
        let db = memoria();
        assert!(db.pragma_text("journal_mode").is_ok());
        assert!(db.pragma_text("journal_mode; DROP TABLE t").is_err());
        assert!(db.pragma_text("").is_err());
    }

    #[test]
    fn la_sentencia_se_puede_reutilizar_con_reset() {
        let db = memoria();
        db.exec("CREATE TABLE t (a INTEGER)").unwrap();
        let mut stmt = db.prepare("INSERT INTO t (a) VALUES (?)").unwrap();
        for value in 1..=3 {
            stmt.bind_i64(0, value).unwrap();
            stmt.execute().unwrap();
            stmt.reset().unwrap();
        }
        let mut query = db.prepare("SELECT sum(a) FROM t").unwrap();
        query.step().unwrap();
        assert_eq!(query.column_i64(0).unwrap(), 6);
    }

    #[test]
    fn abre_un_fichero_en_disco_y_lo_vuelve_a_leer() {
        let dir = std::env::temp_dir().join(format!("audit-rs-db-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("prueba.sqlite3");
        let _ = std::fs::remove_file(&path);

        {
            let db = Db::open(&path).unwrap();
            db.exec("CREATE TABLE t (a INTEGER)").unwrap();
            db.exec("INSERT INTO t (a) VALUES (42)").unwrap();
        }

        let db = Db::open_readonly(&path).unwrap();
        let mut query = db.prepare("SELECT a FROM t").unwrap();
        query.step().unwrap();
        assert_eq!(query.column_i64(0).unwrap(), 42);
        assert!(
            db.exec("INSERT INTO t (a) VALUES (1)").is_err(),
            "en solo lectura no se puede escribir"
        );

        std::fs::remove_file(&path).unwrap();
        let _ = std::fs::remove_dir(&dir);
    }
}
