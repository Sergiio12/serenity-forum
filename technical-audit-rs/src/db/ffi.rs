//! Declaraciones FFI de `libsqlite3`.
//!
//! Solo lo que este módulo usa, con los tipos opacos que prescribe la
//! documentación de SQLite: ni `Sqlite` ni `Stmt` tienen representación Rust, se
//! manejan siempre detrás de punteros y los libera la propia biblioteca
//! (`sqlite3_close_v2` y `sqlite3_finalize`).
//!
//! Los códigos de resultado y las banderas son los de `sqlite3.h`. Se escriben
//! aquí, en vez de generarlos con bindgen, porque son estables desde hace más de
//! una década y así el módulo no necesita ni cabeceras del sistema ni
//! dependencias de build.

use std::ffi::{c_char, c_int, c_void};

/// `SQLITE_OK`: la operación terminó bien.
pub const OK: c_int = 0;
/// `SQLITE_ROW`: `sqlite3_step` tiene una fila lista para leer.
pub const ROW: c_int = 100;
/// `SQLITE_DONE`: `sqlite3_step` terminó sin más filas.
pub const DONE: c_int = 101;

/// `SQLITE_OPEN_READONLY`.
pub const OPEN_READONLY: c_int = 0x0000_0001;
/// `SQLITE_OPEN_READWRITE`.
pub const OPEN_READWRITE: c_int = 0x0000_0002;
/// `SQLITE_OPEN_CREATE`.
pub const OPEN_CREATE: c_int = 0x0000_0004;
/// `SQLITE_OPEN_FULLMUTEX`: modo serializado, el único bajo el que es seguro
/// compartir la conexión entre hilos (que es lo que hace el servicio).
pub const OPEN_FULLMUTEX: c_int = 0x0001_0000;

/// `SQLITE_NULL`: tipo de columna nula, que devuelve `sqlite3_column_type`.
pub const NULL: c_int = 5;
/// Handle de una conexión. Opaco: nunca se desreferencia desde Rust.
#[repr(C)]
pub struct Sqlite {
    _opaco: [u8; 0],
}

/// Handle de una sentencia preparada. Opaco, igual que la conexión.
#[repr(C)]
pub struct Stmt {
    _opaco: [u8; 0],
}

/// Destructor `SQLITE_TRANSIENT` (`(void(*)(void *))-1`): le dice a SQLite que
/// copie el texto que se le pasa, en vez de quedarse con el puntero de Rust.
/// Sin esto, cualquier `bind_text` colgaría de memoria que Rust puede haber
/// liberado ya.
pub fn transient() -> *const c_void {
    // (-1) convertido en puntero, que es como SQLite reconoce el destructor.
    usize::MAX as *const c_void
}

unsafe extern "C" {
    pub fn sqlite3_libversion() -> *const c_char;
    pub fn sqlite3_threadsafe() -> c_int;

    pub fn sqlite3_open_v2(
        filename: *const c_char,
        db: *mut *mut Sqlite,
        flags: c_int,
        vfs: *const c_char,
    ) -> c_int;
    pub fn sqlite3_close_v2(db: *mut Sqlite) -> c_int;
    pub fn sqlite3_errmsg(db: *mut Sqlite) -> *const c_char;
    pub fn sqlite3_errstr(code: c_int) -> *const c_char;
    pub fn sqlite3_extended_result_codes(db: *mut Sqlite, onoff: c_int) -> c_int;
    pub fn sqlite3_busy_timeout(db: *mut Sqlite, ms: c_int) -> c_int;

    pub fn sqlite3_exec(
        db: *mut Sqlite,
        sql: *const c_char,
        callback: Option<
            unsafe extern "C" fn(
                arg: *mut c_void,
                columns: c_int,
                values: *mut *mut c_char,
                names: *mut *mut c_char,
            ) -> c_int,
        >,
        arg: *mut c_void,
        errmsg: *mut *mut c_char,
    ) -> c_int;
    pub fn sqlite3_free(ptr: *mut c_void);

    pub fn sqlite3_prepare_v2(
        db: *mut Sqlite,
        sql: *const c_char,
        nbyte: c_int,
        stmt: *mut *mut Stmt,
        tail: *mut *const c_char,
    ) -> c_int;
    pub fn sqlite3_step(stmt: *mut Stmt) -> c_int;
    pub fn sqlite3_reset(stmt: *mut Stmt) -> c_int;
    pub fn sqlite3_finalize(stmt: *mut Stmt) -> c_int;
    pub fn sqlite3_clear_bindings(stmt: *mut Stmt) -> c_int;
    pub fn sqlite3_bind_parameter_count(stmt: *mut Stmt) -> c_int;

    pub fn sqlite3_bind_int64(stmt: *mut Stmt, index: c_int, value: i64) -> c_int;
    /// Enlaza un REAL. Las métricas son medidas continuas (latencia, memoria
    /// usada) y guardarlas como texto perdería la posibilidad de agregarlas.
    pub fn sqlite3_bind_double(stmt: *mut Stmt, index: c_int, value: f64) -> c_int;
    pub fn sqlite3_bind_null(stmt: *mut Stmt, index: c_int) -> c_int;
    pub fn sqlite3_bind_text(
        stmt: *mut Stmt,
        index: c_int,
        value: *const c_char,
        nbyte: c_int,
        destructor: *const c_void,
    ) -> c_int;
    pub fn sqlite3_bind_blob(
        stmt: *mut Stmt,
        index: c_int,
        value: *const c_void,
        nbyte: c_int,
        destructor: *const c_void,
    ) -> c_int;

    pub fn sqlite3_column_count(stmt: *mut Stmt) -> c_int;
    pub fn sqlite3_column_name(stmt: *mut Stmt, index: c_int) -> *const c_char;
    pub fn sqlite3_column_type(stmt: *mut Stmt, index: c_int) -> c_int;
    pub fn sqlite3_column_int64(stmt: *mut Stmt, index: c_int) -> i64;
    pub fn sqlite3_column_double(stmt: *mut Stmt, index: c_int) -> f64;
    pub fn sqlite3_column_text(stmt: *mut Stmt, index: c_int) -> *const u8;
    pub fn sqlite3_column_blob(stmt: *mut Stmt, index: c_int) -> *const c_void;
    pub fn sqlite3_column_bytes(stmt: *mut Stmt, index: c_int) -> c_int;

    pub fn sqlite3_changes(db: *mut Sqlite) -> c_int;
    pub fn sqlite3_last_insert_rowid(db: *mut Sqlite) -> i64;
}
