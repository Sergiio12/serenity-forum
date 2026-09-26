//! Esquema de la base de datos del módulo y sus migraciones.
//!
//! # Por qué un esquema propio
//!
//! La regla 1 del módulo es que la aplicación **no lee** esta base de datos. Para
//! que eso sea cierto y no solo una intención, el esquema tiene que bastarse a sí
//! mismo: no hay claves foráneas a `apps/`, ni identificadores que solo tengan
//! sentido dentro del foro. Lo que cruza la frontera son valores —un nombre de
//! usuario, una ruta, un `correlation_id`—, nunca referencias.
//!
//! # Migraciones
//!
//! `schema_version` guarda la versión aplicada y cada versión es un paso
//! idempotente hacia delante. El módulo arranca, compara y aplica lo que falte,
//! dentro de una transacción: si algo falla, se revierte y el servicio no arranca
//! con un esquema a medias.
//!
//! La regla de las migraciones del foro (inmutables, nunca se edita una aplicada)
//! se aplica igual aquí, y por el mismo motivo: una base que ya recogió incidentes
//! no puede perderlos porque alguien reescribió el DDL.

use crate::db::{Db, Result};

/// Versión de esquema que aplica esta compilación del módulo.
///
/// Subirla exige añadir el paso correspondiente en [`migrations`]. No se puede
/// bajar: [`apply`] rechaza una base más nueva que el binario, porque arrancar
/// así escribiría contra un esquema que el código no conoce.
pub const SCHEMA_VERSION: i64 = 2;

/// DDL de la versión 1.
///
/// Cuatro tablas, cada una con un trabajo:
///
/// · `incident` — la anomalía técnica: un 5xx, una excepción, un rechazo de
///   seguridad. Es lo que la aplicación deja de guardar en `system_logs`.
/// · `metric_sample` — una medida puntual (latencia, memoria, tasa de error).
///   Es lo que alimenta las gráficas y las tendencias.
/// · `operator` — quién puede entrar. Credenciales propias, sin relación con las
///   cuentas del foro.
/// · `session` — las sesiones de operador, con caducidad.
///
/// Los `CHECK` fijan los dominios en la base y no en el código: un nivel que no
/// es uno de los cuatro no entra, y no hace falta confiar en que quien escribe
/// lo valide primero.
const V1: &str = r"
CREATE TABLE schema_version (
  version INTEGER NOT NULL
);

CREATE TABLE incident (
  id            INTEGER PRIMARY KEY,
  level         TEXT NOT NULL
                CONSTRAINT ck_incident_level CHECK (level IN ('DEBUG','INFO','WARN','ERROR')),
  source        TEXT NOT NULL,
  message       TEXT NOT NULL,
  detail        TEXT,
  actor         TEXT,
  path          TEXT,
  http_method   TEXT,
  http_status   INTEGER,
  correlation_id TEXT,
  host          TEXT,
  resolved      INTEGER NOT NULL DEFAULT 0
                CONSTRAINT ck_incident_resolved CHECK (resolved IN (0,1)),
  resolved_by   TEXT,
  resolved_at   INTEGER,
  created_at    INTEGER NOT NULL
);

CREATE TABLE metric_sample (
  id         INTEGER PRIMARY KEY,
  name       TEXT NOT NULL,
  value      REAL NOT NULL,
  unit       TEXT NOT NULL,
  host       TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE operator (
  id            INTEGER PRIMARY KEY,
  username      TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  salt          TEXT NOT NULL,
  rounds        INTEGER NOT NULL,
  created_at    INTEGER NOT NULL
);

CREATE TABLE session (
  id          TEXT PRIMARY KEY,
  operator_id INTEGER NOT NULL REFERENCES operator(id) ON DELETE CASCADE,
  created_at  INTEGER NOT NULL,
  expires_at  INTEGER NOT NULL
);

-- Los cuatro accesos que hace la interfaz, cada uno con su índice. Sin ellos la
-- consola filtra leyendo la tabla entera, y una tabla de incidentes crece sin
-- límite hasta que la retención la poda.
CREATE INDEX idx_incident_created   ON incident (created_at DESC);
CREATE INDEX idx_incident_level     ON incident (level, created_at DESC);
CREATE INDEX idx_incident_source    ON incident (source, created_at DESC);
CREATE INDEX idx_incident_corr      ON incident (correlation_id);
CREATE INDEX idx_incident_open      ON incident (resolved, created_at DESC);
CREATE INDEX idx_metric_name_time   ON metric_sample (name, created_at DESC);
CREATE INDEX idx_session_expiry     ON session (expires_at);
";

/// DDL de la versión 2: las vistas guardadas de la consola web.
///
/// Una vista es una consulta con nombre —el texto del lenguaje de búsqueda y el
/// intervalo— que un operador quiere volver a abrir mañana. Va en la base del
/// módulo y no en el navegador porque la consola la comparten varios operadores
/// y varios navegadores; un `localStorage` sería una vista por persona y por
/// máquina, que es justo lo que no se quiere de un «errores 5xx de hoy».
///
/// El nombre es único sin distinguir mayúsculas: dos vistas «Errores» y
/// «errores» serían la misma para quien las lee en el menú.
const V2: &str = r"
CREATE TABLE saved_view (
  id         INTEGER PRIMARY KEY,
  name       TEXT NOT NULL COLLATE NOCASE UNIQUE,
  query      TEXT NOT NULL,
  range      TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
";

/// Los pasos de migración, en orden. El índice es la versión destino menos uno.
fn migrations() -> &'static [&'static str] {
    &[V1, V2]
}

/// Versión de esquema aplicada en la base, o `0` si todavía no tiene.
pub fn current_version(db: &Db) -> Result<i64> {
    // Sin tabla no hay versión: es el caso de la base recién creada. Se consulta
    // el catálogo en vez de intentar leer la tabla y mirar si falla, porque un
    // error de SQLite puede ser muchas cosas y aquí solo interesa una.
    let mut stmt = db.prepare(
        "SELECT count(*) FROM sqlite_master WHERE type = 'table' AND name = 'schema_version'",
    )?;
    let exists = stmt.step()? && stmt.column_i64(0)? > 0;
    if !exists {
        return Ok(0);
    }

    let mut stmt = db.prepare("SELECT version FROM schema_version")?;
    if stmt.step()? {
        return stmt.column_i64(0);
    }
    Ok(0)
}

/// Lleva la base a [`SCHEMA_VERSION`], aplicando lo que falte.
///
/// Devuelve las versiones aplicadas, para que el arranque pueda decirlas: un
/// servicio que migra en silencio es un servicio que sorprende.
pub fn apply(db: &mut Db) -> Result<Vec<i64>> {
    let from = current_version(db)?;
    if from > SCHEMA_VERSION {
        return Err(crate::db::Error::new(
            -1,
            format!(
                "la base está en la versión {from} y este binario solo llega a {SCHEMA_VERSION}; \
                 actualiza el módulo antes de arrancarlo"
            ),
        ));
    }
    if from == SCHEMA_VERSION {
        return Ok(Vec::new());
    }

    let mut applied = Vec::new();
    let mut tx = db.transaction()?;
    for version in (from + 1)..=SCHEMA_VERSION {
        let index = usize::try_from(version - 1)
            .map_err(|_| crate::db::Error::new(-1, "versión de esquema negativa".to_owned()))?;
        let step = migrations().get(index).ok_or_else(|| {
            crate::db::Error::new(-1, format!("falta el paso de la versión {version}"))
        })?;
        tx.exec(step)?;
        // Cada paso deja la versión escrita: si el proceso muere a mitad, el
        // siguiente arranque sabe exactamente dónde se quedó.
        tx.exec(&format!(
            "DELETE FROM schema_version; INSERT INTO schema_version (version) VALUES ({version});"
        ))?;
        applied.push(version);
    }
    tx.commit()?;
    Ok(applied)
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]

    use super::*;

    #[test]
    fn una_base_nueva_esta_en_version_cero_y_se_migra_a_la_ultima() {
        let mut db = Db::in_memory().unwrap();
        assert_eq!(current_version(&db).unwrap(), 0);

        let applied = apply(&mut db).unwrap();
        assert_eq!(applied, vec![1, 2]);
        assert_eq!(current_version(&db).unwrap(), SCHEMA_VERSION);
    }

    /// Una base que ya estaba en la versión 1 —todas las instaladas antes de la
    /// consola web— tiene que recibir solo el paso 2, sin perder nada.
    #[test]
    fn una_base_en_version_uno_recibe_solo_el_paso_dos() {
        let mut db = Db::in_memory().unwrap();
        db.exec(V1).unwrap();
        db.exec("INSERT INTO schema_version (version) VALUES (1)")
            .unwrap();
        db.exec(
            "INSERT INTO incident (level, source, message, created_at) \
             VALUES ('ERROR', 'api', 'previo a la migración', 1)",
        )
        .unwrap();

        assert_eq!(apply(&mut db).unwrap(), vec![2]);
        assert_eq!(current_version(&db).unwrap(), 2);

        let mut stmt = db.prepare("SELECT count(*) FROM incident").unwrap();
        assert!(stmt.step().unwrap());
        assert_eq!(
            stmt.column_i64(0).unwrap(),
            1,
            "la migración no toca los datos"
        );

        // La tabla nueva existe y su nombre único no distingue mayúsculas.
        db.exec(
            "INSERT INTO saved_view (name, query, range, created_by, created_at) \
             VALUES ('Errores', 'level:ERROR', '24h', 'ana', 1)",
        )
        .unwrap();
        assert!(
            db.exec(
                "INSERT INTO saved_view (name, query, range, created_by, created_at) \
                 VALUES ('errores', 'x', '1h', 'ana', 1)",
            )
            .is_err(),
            "«errores» y «Errores» son la misma vista"
        );
    }

    #[test]
    fn migrar_dos_veces_no_hace_nada_la_segunda() {
        let mut db = Db::in_memory().unwrap();
        apply(&mut db).unwrap();
        assert!(apply(&mut db).unwrap().is_empty());
        assert_eq!(current_version(&db).unwrap(), SCHEMA_VERSION);
    }

    /// El esquema tiene que crear de verdad lo que la interfaz va a consultar.
    /// Si falta una tabla o un índice, este test lo dice antes que un usuario.
    #[test]
    fn el_esquema_crea_las_tablas_y_los_indices_que_promete() {
        let mut db = Db::in_memory().unwrap();
        apply(&mut db).unwrap();

        for table in [
            "schema_version",
            "incident",
            "metric_sample",
            "operator",
            "session",
            "saved_view",
        ] {
            let mut stmt = db
                .prepare("SELECT count(*) FROM sqlite_master WHERE type = 'table' AND name = ?")
                .unwrap();
            stmt.bind_text(0, table).unwrap();
            assert!(stmt.step().unwrap(), "consulta de {table}");
            assert_eq!(stmt.column_i64(0).unwrap(), 1, "falta la tabla {table}");
        }

        let mut stmt = db
            .prepare(
                "SELECT count(*) FROM sqlite_master WHERE type = 'index' AND name LIKE 'idx_%'",
            )
            .unwrap();
        assert!(stmt.step().unwrap());
        assert!(
            stmt.column_i64(0).unwrap() >= 7,
            "los índices de consulta deberían estar creados"
        );
    }

    /// Los `CHECK` son la garantía de que un nivel inventado no entra. Es la
    /// razón de tenerlos en el esquema y no solo en el código que escribe.
    #[test]
    fn un_nivel_que_no_existe_no_entra_en_la_base() {
        let mut db = Db::in_memory().unwrap();
        apply(&mut db).unwrap();

        let mut stmt = db
            .prepare("INSERT INTO incident (level, source, message, created_at) VALUES (?,?,?,?)")
            .unwrap();
        stmt.bind_text(0, "CRITICAL").unwrap();
        stmt.bind_text(1, "api").unwrap();
        stmt.bind_text(2, "nivel inventado").unwrap();
        stmt.bind_i64(3, 1_700_000_000).unwrap();
        assert!(stmt.execute().is_err(), "CRITICAL no está en el dominio");

        let mut stmt = db
            .prepare("INSERT INTO incident (level, source, message, created_at) VALUES (?,?,?,?)")
            .unwrap();
        stmt.bind_text(0, "WARN").unwrap();
        stmt.bind_text(1, "api").unwrap();
        stmt.bind_text(2, "nivel válido").unwrap();
        stmt.bind_i64(3, 1_700_000_000).unwrap();
        assert_eq!(stmt.execute().unwrap(), 1);
    }

    /// `resolved` es un booleano de SQLite (0/1) y el CHECK impide un 2. Un
    /// filtro "solo abiertos" que contara mal sería un diagnóstico falso.
    #[test]
    fn el_estado_de_resolucion_solo_admite_cero_o_uno() {
        let mut db = Db::in_memory().unwrap();
        apply(&mut db).unwrap();
        let mut stmt = db
            .prepare("INSERT INTO incident (level, source, message, created_at, resolved) VALUES (?,?,?,?,?)")
            .unwrap();
        stmt.bind_text(0, "INFO").unwrap();
        stmt.bind_text(1, "api").unwrap();
        stmt.bind_text(2, "x").unwrap();
        stmt.bind_i64(3, 1).unwrap();
        stmt.bind_i64(4, 2).unwrap();
        assert!(stmt.execute().is_err());
    }

    /// Una base más nueva que el binario no se toca. Arrancar sobre un esquema
    /// que el código no conoce escribiría basura o perdería columnas.
    #[test]
    fn una_base_mas_nueva_que_el_binario_se_rechaza() {
        let mut db = Db::in_memory().unwrap();
        apply(&mut db).unwrap();
        db.exec(&format!(
            "UPDATE schema_version SET version = {}",
            SCHEMA_VERSION + 1
        ))
        .unwrap();

        let error = apply(&mut db).unwrap_err();
        assert!(
            error.message.contains("actualiza el módulo"),
            "el error debe decir qué hacer: {error}"
        );
    }
}
