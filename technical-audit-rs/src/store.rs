//! Persistencia y consulta de los datos técnicos.
//!
//! Es la única parte del módulo que toca la base de datos. Ni el servidor HTTP ni
//! la interfaz escriben SQL: pasan filtros y reciben tipos. Eso mantiene el
//! esquema en un solo sitio y hace que cambiarlo no obligue a tocar cinco capas.
//!
//! # Fechas
//!
//! Todo son segundos desde la época, en UTC. Guardar el texto local de cada
//! servidor haría imposible comparar dos hosts, y la interfaz ya puede mostrar la
//! hora en la zona del operador.

use crate::db::{Db, Result};
use crate::query::{Clause, Field};

/// Los cuatro niveles, en orden de gravedad.
pub const LEVELS: [&str; 4] = ["DEBUG", "INFO", "WARN", "ERROR"];

/// Un incidente técnico: lo que antes vivía en `system_logs`.
#[derive(Debug, Clone, PartialEq)]
pub struct Incident {
    /// Identificador interno de la base del módulo.
    pub id: i64,
    /// Nivel: uno de [`LEVELS`].
    pub level: String,
    /// Componente que lo produjo.
    pub source: String,
    /// Resumen de una línea.
    pub message: String,
    /// Detalle extendido: traza o cuerpo del error.
    pub detail: Option<String>,
    /// Usuario implicado, si lo había.
    pub actor: Option<String>,
    /// Ruta que falló.
    pub path: Option<String>,
    /// Método HTTP.
    pub http_method: Option<String>,
    /// Estado HTTP.
    pub http_status: Option<i64>,
    /// Identificador de correlación de la petición original.
    pub correlation_id: Option<String>,
    /// Host que lo emitió.
    pub host: Option<String>,
    /// Si ya se ha dado por atendido.
    pub resolved: bool,
    /// Quién lo resolvió.
    pub resolved_by: Option<String>,
    /// Cuándo se resolvió, en segundos desde la época.
    pub resolved_at: Option<i64>,
    /// Cuándo ocurrió, en segundos desde la época.
    pub created_at: i64,
}

/// Una medida puntual: latencia, memoria, tasa de error.
#[derive(Debug, Clone, PartialEq)]
pub struct MetricSample {
    /// Identificador interno.
    pub id: i64,
    /// Nombre de la métrica, por ejemplo `http.latency.p95`.
    pub name: String,
    /// Valor medido.
    pub value: f64,
    /// Unidad en la que se expresa (`ms`, `MiB`, `1`).
    pub unit: String,
    /// Host que la midió.
    pub host: Option<String>,
    /// Cuándo se midió, en segundos desde la época.
    pub created_at: i64,
}

/// Lo que hace falta para registrar un incidente.
///
/// Existe porque `insert_incident` con doce parámetros posicionales era una
/// trampa: dos `Option<&str>` seguidos se pueden intercambiar y el compilador no
/// dice nada. Con un tipo con nombre, cada campo se escribe por su nombre y
/// cambiar el orden de la lista es imposible de hacer por accidente.
#[derive(Debug, Clone, Default)]
pub struct IncidentDraft {
    /// Nivel: uno de [`LEVELS`].
    pub level: String,
    /// Componente que lo produce (`api`, `worker`, `security`).
    pub source: String,
    /// Resumen de una línea. Es lo que se lee en la lista.
    pub message: String,
    /// Detalle extendido: traza, cuerpo del error.
    pub detail: Option<String>,
    /// Usuario implicado, si lo había.
    pub actor: Option<String>,
    /// Ruta que falló, si el incidente viene de una petición.
    pub path: Option<String>,
    /// Método HTTP, si aplica.
    pub http_method: Option<String>,
    /// Estado HTTP, si aplica.
    pub http_status: Option<i64>,
    /// Identificador de correlación del [`RequestContext`] de la aplicación.
    ///
    /// Es lo que permite seguir una misma petición a través de varios incidentes.
    pub correlation_id: Option<String>,
    /// Host que lo emitió.
    pub host: Option<String>,
    /// Momento en que ocurrió, en segundos desde la época.
    pub created_at: i64,
}

/// Criterios de búsqueda de incidentes.
///
/// Todo es opcional y se combina con AND. `search` busca en mensaje, detalle,
/// ruta y actor: es lo que un operador escribe cuando recuerda parte de un error
/// y no su identificador.
#[derive(Debug, Clone, Default)]
pub struct IncidentFilter {
    /// Nivel exacto, o `None` para todos.
    pub level: Option<String>,
    /// Componente exacto, o `None` para todos.
    pub source: Option<String>,
    /// Identificador de correlación exacto: permite seguir una petición.
    pub correlation_id: Option<String>,
    /// `Some(false)` solo abiertos, `Some(true)` solo resueltos.
    pub resolved: Option<bool>,
    /// Principio de la ventana, inclusive.
    pub from: Option<i64>,
    /// Fin de la ventana, inclusive.
    pub to: Option<i64>,
    /// Texto buscado en mensaje, detalle, ruta y actor.
    pub search: Option<String>,
    /// Términos del lenguaje de consulta de la consola ([`crate::query`]),
    /// combinados con AND entre sí y con el resto de campos del filtro.
    pub clauses: Vec<Clause>,
    /// Máximo de filas; se acota entre 1 y 1 000.
    pub limit: i64,
    /// Filas que se saltan al principio.
    pub offset: i64,
}

/// Un valor de faceta: cuántos incidentes del filtro tienen ese valor.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FacetValue {
    /// El valor, como texto. Un estado HTTP sale como `500`.
    pub value: String,
    /// Cuántos incidentes lo tienen.
    pub count: i64,
}

/// Una vista guardada de la consola: una consulta con nombre.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SavedView {
    /// Identificador.
    pub id: i64,
    /// Nombre único que eligió el operador.
    pub name: String,
    /// La consulta en el lenguaje de [`crate::query`].
    pub query: String,
    /// El intervalo, tal como lo entiende la consola (`1h`, `7d`, `a..b`).
    pub range: String,
    /// Quién la guardó.
    pub created_by: String,
    /// Cuándo, en segundos desde la época.
    pub created_at: i64,
}

/// Longitud máxima del nombre de una vista.
pub const MAX_VIEW_NAME: usize = 80;

/// Lo que rodea a un incidente: la misma petición y el mismo momento.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct Related {
    /// El incidente consultado, o `None` si no existe.
    pub incident: Option<Incident>,
    /// Otros incidentes con el mismo `correlation_id`, del más antiguo al más nuevo.
    pub by_correlation: Vec<Incident>,
    /// Otros incidentes de la misma fuente en la ventana pedida.
    pub around: Vec<Incident>,
}

/// Un punto de una serie temporal: la ventana y cuántos incidentes cayeron en ella.
#[derive(Debug, Clone, PartialEq)]
pub struct Bucket {
    /// Segundo en que empieza la ventana.
    pub start: i64,
    /// Nivel al que pertenece la cuenta.
    pub level: String,
    /// Incidentes de ese nivel en esa ventana.
    pub count: i64,
}

/// El resumen que abre la consola: qué hay ahora mismo.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct Summary {
    /// Incidentes en la ventana.
    pub total: i64,
    /// Cuántos siguen sin resolver.
    pub open: i64,
    /// Cuenta por nivel, en el orden de [`LEVELS`].
    pub by_level: [(String, i64); 4],
    /// Principio de la ventana consultada.
    pub window_start: i64,
    /// Fin de la ventana consultada.
    pub window_end: i64,
}

/// Un operador de la consola. Nunca sale con el hash fuera de este módulo.
#[derive(Debug, Clone, PartialEq)]
pub struct Operator {
    /// Identificador interno.
    pub id: i64,
    /// Nombre con el que entra en la consola.
    pub username: String,
    /// Cuándo se dio de alta, en segundos desde la época.
    pub created_at: i64,
}

/// Columnas de `incident`, en el orden en que las leen todas las consultas.
///
/// Está en un sitio solo para que `read_incident` y las tres consultas que
/// devuelven incidentes no puedan divergir en el orden.
const INCIDENT_COLUMNS: &str = "id, level, source, message, detail, actor, path, http_method, \
     http_status, correlation_id, host, resolved, resolved_by, resolved_at, created_at";

fn read_incident(stmt: &mut crate::db::Stmt<'_>) -> Result<Incident> {
    Ok(Incident {
        id: stmt.column_i64(0)?,
        level: stmt.column_text(1)?.unwrap_or_default(),
        source: stmt.column_text(2)?.unwrap_or_default(),
        message: stmt.column_text(3)?.unwrap_or_default(),
        detail: stmt.column_text(4)?,
        actor: stmt.column_text(5)?,
        path: stmt.column_text(6)?,
        http_method: stmt.column_text(7)?,
        http_status: if stmt.column_is_null(8)? {
            None
        } else {
            Some(stmt.column_i64(8)?)
        },
        correlation_id: stmt.column_text(9)?,
        host: stmt.column_text(10)?,
        resolved: stmt.column_i64(11)? != 0,
        resolved_by: stmt.column_text(12)?,
        resolved_at: if stmt.column_is_null(13)? {
            None
        } else {
            Some(stmt.column_i64(13)?)
        },
        created_at: stmt.column_i64(14)?,
    })
}

impl Db {
    // ---- incidentes -------------------------------------------------------

    /// Registra un incidente y devuelve su identificador.
    pub fn insert_incident(&self, draft: &IncidentDraft) -> Result<i64> {
        // El nivel se valida aquí y no solo en el esquema porque un rechazo del
        // `CHECK` llegaría como error de SQLite, sin decir qué campo estaba mal.
        if !LEVELS.contains(&draft.level.as_str()) {
            return Err(crate::db::Error::new(
                -1,
                format!("el nivel {:?} no es uno de {LEVELS:?}", draft.level),
            ));
        }
        let mut stmt = self.prepare(
            "INSERT INTO incident (level, source, message, detail, actor, path, http_method, \
             http_status, correlation_id, host, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
        )?;
        stmt.bind_text(0, &draft.level)?;
        stmt.bind_text(1, &draft.source)?;
        stmt.bind_text(2, &draft.message)?;
        stmt.bind_optional_text(3, draft.detail.as_deref())?;
        stmt.bind_optional_text(4, draft.actor.as_deref())?;
        stmt.bind_optional_text(5, draft.path.as_deref())?;
        stmt.bind_optional_text(6, draft.http_method.as_deref())?;
        if let Some(status) = draft.http_status {
            stmt.bind_i64(7, status)?;
        } else {
            stmt.bind_null(7)?;
        }
        stmt.bind_optional_text(8, draft.correlation_id.as_deref())?;
        stmt.bind_optional_text(9, draft.host.as_deref())?;
        stmt.bind_i64(10, draft.created_at)?;
        stmt.execute()?;
        Ok(self.last_insert_rowid())
    }

    /// Devuelve los incidentes que cumplen el filtro, ordenados del más reciente.
    ///
    /// El filtro se traduce a parámetros enlazados: ni un valor del usuario entra
    /// en el texto SQL. Lo único que se concatena son las condiciones, y sus
    /// formas son fijas y las decide este código.
    pub fn query_incidents(&self, filter: &IncidentFilter) -> Result<Vec<Incident>> {
        let (where_sql, bindings) = build_where(filter);
        let limit = filter.limit.clamp(1, 1_000);
        let offset = filter.offset.max(0);
        let sql = format!(
            "SELECT {INCIDENT_COLUMNS} FROM incident{where_sql} \
             ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?"
        );
        let mut stmt = self.prepare(&sql)?;
        let index = bind_all(&mut stmt, 0, &bindings)?;
        stmt.bind_i64(index, limit)?;
        stmt.bind_i64(index + 1, offset)?;

        let mut rows = Vec::new();
        while stmt.step()? {
            rows.push(read_incident(&mut stmt)?);
        }
        Ok(rows)
    }

    /// Cuántos incidentes cumplen el filtro, sin paginar.
    pub fn count_incidents(&self, filter: &IncidentFilter) -> Result<i64> {
        let (where_sql, bindings) = build_where(filter);
        let sql = format!("SELECT count(*) FROM incident{where_sql}");
        let mut stmt = self.prepare(&sql)?;
        bind_all(&mut stmt, 0, &bindings)?;
        if stmt.step()? {
            return stmt.column_i64(0);
        }
        Ok(0)
    }

    /// Un incidente por identificador.
    pub fn incident_by_id(&self, id: i64) -> Result<Option<Incident>> {
        let mut stmt = self.prepare(&format!(
            "SELECT {INCIDENT_COLUMNS} FROM incident WHERE id = ?"
        ))?;
        stmt.bind_i64(0, id)?;
        if stmt.step()? {
            return Ok(Some(read_incident(&mut stmt)?));
        }
        Ok(None)
    }

    /// Marca un incidente como resuelto. Devuelve si cambió algo.
    pub fn resolve_incident(&self, id: i64, operator: &str, at: i64) -> Result<bool> {
        let mut stmt = self.prepare(
            "UPDATE incident SET resolved = 1, resolved_by = ?, resolved_at = ? \
             WHERE id = ? AND resolved = 0",
        )?;
        stmt.bind_text(0, operator)?;
        stmt.bind_i64(1, at)?;
        stmt.bind_i64(2, id)?;
        Ok(stmt.execute()? > 0)
    }

    /// Resuelve todos los abiertos. Devuelve cuántos.
    pub fn resolve_all(&self, operator: &str, at: i64) -> Result<usize> {
        let mut stmt = self.prepare(
            "UPDATE incident SET resolved = 1, resolved_by = ?, resolved_at = ? \
             WHERE resolved = 0",
        )?;
        stmt.bind_text(0, operator)?;
        stmt.bind_i64(1, at)?;
        stmt.execute()
    }

    /// Resumen para la cabecera de la consola, en una ventana de tiempo.
    pub fn summary(&self, window_start: i64, window_end: i64) -> Result<Summary> {
        let mut summary = Summary {
            total: 0,
            open: 0,
            by_level: [
                ("DEBUG".to_owned(), 0),
                ("INFO".to_owned(), 0),
                ("WARN".to_owned(), 0),
                ("ERROR".to_owned(), 0),
            ],
            window_start,
            window_end,
        };

        let mut stmt = self.prepare(
            "SELECT level, count(*), sum(CASE WHEN resolved = 0 THEN 1 ELSE 0 END) \
             FROM incident WHERE created_at BETWEEN ? AND ? GROUP BY level",
        )?;
        stmt.bind_i64(0, window_start)?;
        stmt.bind_i64(1, window_end)?;
        while stmt.step()? {
            let level = stmt.column_text(0)?.unwrap_or_default();
            let count = stmt.column_i64(1)?;
            summary.total += count;
            summary.open += stmt.column_i64(2)?;
            if let Some(entry) = summary.by_level.iter_mut().find(|(name, _)| name == &level) {
                entry.1 = count;
            }
        }
        Ok(summary)
    }

    /// Incidencias por nivel en ventanas de `bucket_seconds`, para la gráfica.
    ///
    /// Se agrupa en SQL y no en Rust: traer todos los incidentes de una semana
    /// para contarlos en memoria no escala, y la base ya sabe hacerlo.
    pub fn timeline(&self, from: i64, to: i64, bucket_seconds: i64) -> Result<Vec<Bucket>> {
        let width = bucket_seconds.max(1);
        let mut stmt = self.prepare(
            "SELECT (created_at / ?) * ? AS start, level, count(*) \
             FROM incident WHERE created_at BETWEEN ? AND ? \
             GROUP BY start, level ORDER BY start, level",
        )?;
        stmt.bind_i64(0, width)?;
        stmt.bind_i64(1, width)?;
        stmt.bind_i64(2, from)?;
        stmt.bind_i64(3, to)?;

        let mut buckets = Vec::new();
        while stmt.step()? {
            buckets.push(Bucket {
                start: stmt.column_i64(0)?,
                level: stmt.column_text(1)?.unwrap_or_default(),
                count: stmt.column_i64(2)?,
            });
        }
        Ok(buckets)
    }

    /// Las fuentes que más incidentes producen. Sirve para ver de un vistazo qué
    /// componente se está quejando.
    pub fn top_sources(&self, from: i64, to: i64, limit: i64) -> Result<Vec<(String, i64)>> {
        let mut stmt = self.prepare(
            "SELECT source, count(*) AS total FROM incident \
             WHERE created_at BETWEEN ? AND ? GROUP BY source ORDER BY total DESC, source \
             LIMIT ?",
        )?;
        stmt.bind_i64(0, from)?;
        stmt.bind_i64(1, to)?;
        stmt.bind_i64(2, limit.clamp(1, 100))?;

        let mut rows = Vec::new();
        while stmt.step()? {
            rows.push((
                stmt.column_text(0)?.unwrap_or_default(),
                stmt.column_i64(1)?,
            ));
        }
        Ok(rows)
    }

    /// Borra los incidentes anteriores a `cutoff`. Devuelve cuántos.
    pub fn purge_incidents(&self, cutoff: i64) -> Result<usize> {
        let mut stmt = self.prepare("DELETE FROM incident WHERE created_at < ?")?;
        stmt.bind_i64(0, cutoff)?;
        stmt.execute()
    }

    /// Incidencias por nivel en ventanas de `bucket_seconds`, **bajo el filtro**.
    ///
    /// Es [`Db::timeline`] con el filtro de la consola: la gráfica del
    /// explorador tiene que dibujar lo que la lista enseña, no todo lo que hay.
    pub fn histogram(&self, filter: &IncidentFilter, bucket_seconds: i64) -> Result<Vec<Bucket>> {
        let width = bucket_seconds.max(1);
        let (where_sql, bindings) = build_where(filter);
        let sql = format!(
            "SELECT (created_at / ?) * ? AS start, level, count(*) FROM incident{where_sql} \
             GROUP BY start, level ORDER BY start, level"
        );
        let mut stmt = self.prepare(&sql)?;
        stmt.bind_i64(0, width)?;
        stmt.bind_i64(1, width)?;
        bind_all(&mut stmt, 2, &bindings)?;
        let mut buckets = Vec::new();
        while stmt.step()? {
            buckets.push(Bucket {
                start: stmt.column_i64(0)?,
                level: stmt.column_text(1)?.unwrap_or_default(),
                count: stmt.column_i64(2)?,
            });
        }
        Ok(buckets)
    }

    /// Los valores más frecuentes de un campo entre los incidentes del filtro.
    ///
    /// Es la barra lateral del explorador: qué fuentes, qué hosts, qué estados
    /// hay en lo que se está mirando. La columna sale de una lista cerrada
    /// ([`FacetField`]), nunca del texto de la petición.
    pub fn facet(
        &self,
        filter: &IncidentFilter,
        field: FacetField,
        limit: i64,
    ) -> Result<Vec<FacetValue>> {
        let column = field.column();
        let (where_sql, bindings) = build_where(filter);
        let glue = if where_sql.is_empty() {
            " WHERE"
        } else {
            " AND"
        };
        let sql = format!(
            "SELECT {column}, count(*) AS total FROM incident{where_sql}{glue} {column} IS NOT NULL \
             GROUP BY {column} ORDER BY total DESC, {column} LIMIT ?"
        );
        let mut stmt = self.prepare(&sql)?;
        let next = bind_all(&mut stmt, 0, &bindings)?;
        stmt.bind_i64(next, limit.clamp(1, 100))?;
        let mut rows = Vec::new();
        while stmt.step()? {
            let value = if field == FacetField::Status {
                stmt.column_i64(0)?.to_string()
            } else {
                stmt.column_text(0)?.unwrap_or_default()
            };
            rows.push(FacetValue {
                value,
                count: stmt.column_i64(1)?,
            });
        }
        Ok(rows)
    }

    /// Resuelve los incidentes abiertos que cumplen el filtro. Devuelve cuántos.
    ///
    /// Es «resolver todo lo que estoy viendo»: el mismo filtro que la lista, así
    /// que lo que se resuelve es exactamente lo que el operador tenía delante,
    /// y no lo que haya llegado mientras decidía.
    pub fn resolve_matching(
        &self,
        filter: &IncidentFilter,
        operator: &str,
        at: i64,
    ) -> Result<usize> {
        let (where_sql, bindings) = build_where(filter);
        let sql = format!(
            "UPDATE incident SET resolved = 1, resolved_by = ?, resolved_at = ? \
             WHERE resolved = 0 AND id IN (SELECT id FROM incident{where_sql})"
        );
        let mut stmt = self.prepare(&sql)?;
        stmt.bind_text(0, operator)?;
        stmt.bind_i64(1, at)?;
        bind_all(&mut stmt, 2, &bindings)?;
        stmt.execute()
    }

    /// Los incidentes que comparten identificador de correlación con `id`, y
    /// los de la misma fuente ocurridos a menos de `radius` segundos.
    ///
    /// Es lo que se mira cuando un error no se explica solo: qué más pasó en la
    /// misma petición y qué más pasó en ese componente en ese momento. El propio
    /// incidente no aparece en ninguna de las dos listas.
    pub fn related(&self, id: i64, radius: i64, limit: i64) -> Result<Related> {
        let Some(incident) = self.incident_by_id(id)? else {
            return Ok(Related::default());
        };
        let limit = limit.clamp(1, 200);
        let mut by_correlation = Vec::new();
        if let Some(correlation) = &incident.correlation_id {
            let mut stmt = self.prepare(&format!(
                "SELECT {INCIDENT_COLUMNS} FROM incident WHERE correlation_id = ? AND id <> ? \
                 ORDER BY created_at, id LIMIT ?"
            ))?;
            stmt.bind_text(0, correlation)?;
            stmt.bind_i64(1, id)?;
            stmt.bind_i64(2, limit)?;
            while stmt.step()? {
                by_correlation.push(read_incident(&mut stmt)?);
            }
        }
        let mut around = Vec::new();
        let mut stmt = self.prepare(&format!(
            "SELECT {INCIDENT_COLUMNS} FROM incident WHERE source = ? AND id <> ? \
             AND created_at BETWEEN ? AND ? ORDER BY created_at, id LIMIT ?"
        ))?;
        stmt.bind_text(0, &incident.source)?;
        stmt.bind_i64(1, id)?;
        stmt.bind_i64(2, incident.created_at - radius.max(0))?;
        stmt.bind_i64(3, incident.created_at + radius.max(0))?;
        stmt.bind_i64(4, limit)?;
        while stmt.step()? {
            around.push(read_incident(&mut stmt)?);
        }
        Ok(Related {
            incident: Some(incident),
            by_correlation,
            around,
        })
    }

    // ---- vistas guardadas -------------------------------------------------

    /// Guarda una vista. El nombre es único: repetirlo es un error de SQLite
    /// que quien llama traduce a `409`.
    pub fn insert_view(
        &self,
        name: &str,
        query: &str,
        range: &str,
        created_by: &str,
        created_at: i64,
    ) -> Result<i64> {
        let mut stmt = self.prepare(
            "INSERT INTO saved_view (name, query, range, created_by, created_at) \
             VALUES (?,?,?,?,?)",
        )?;
        stmt.bind_text(0, name)?;
        stmt.bind_text(1, query)?;
        stmt.bind_text(2, range)?;
        stmt.bind_text(3, created_by)?;
        stmt.bind_i64(4, created_at)?;
        stmt.execute()?;
        Ok(self.last_insert_rowid())
    }

    /// Todas las vistas, por nombre.
    pub fn views(&self) -> Result<Vec<SavedView>> {
        let mut stmt = self.prepare(
            "SELECT id, name, query, range, created_by, created_at FROM saved_view \
             ORDER BY name COLLATE NOCASE",
        )?;
        let mut rows = Vec::new();
        while stmt.step()? {
            rows.push(SavedView {
                id: stmt.column_i64(0)?,
                name: stmt.column_text(1)?.unwrap_or_default(),
                query: stmt.column_text(2)?.unwrap_or_default(),
                range: stmt.column_text(3)?.unwrap_or_default(),
                created_by: stmt.column_text(4)?.unwrap_or_default(),
                created_at: stmt.column_i64(5)?,
            });
        }
        Ok(rows)
    }

    /// Borra una vista. Devuelve si existía.
    pub fn delete_view(&self, id: i64) -> Result<bool> {
        let mut stmt = self.prepare("DELETE FROM saved_view WHERE id = ?")?;
        stmt.bind_i64(0, id)?;
        Ok(stmt.execute()? > 0)
    }

    // ---- métricas ---------------------------------------------------------

    /// Registra una medida.
    pub fn insert_metric(
        &self,
        name: &str,
        value: f64,
        unit: &str,
        host: Option<&str>,
        created_at: i64,
    ) -> Result<i64> {
        if !value.is_finite() {
            return Err(crate::db::Error::new(
                -1,
                format!("la métrica {name} tiene el valor no finito {value}"),
            ));
        }
        let mut stmt = self.prepare(
            "INSERT INTO metric_sample (name, value, unit, host, created_at) VALUES (?,?,?,?,?)",
        )?;
        stmt.bind_text(0, name)?;
        // SQLite guarda el REAL en 8 bytes; enlazar el texto de un `f64`
        // perdería precisión o daría un valor que no se puede agregar con AVG.
        stmt.bind_f64(1, value)?;
        stmt.bind_text(2, unit)?;
        stmt.bind_optional_text(3, host)?;
        stmt.bind_i64(4, created_at)?;
        stmt.execute()?;
        Ok(self.last_insert_rowid())
    }

    /// Las últimas muestras de una métrica, de la más antigua a la más reciente.
    ///
    /// Se leen en orden descendente —que es lo que el índice da gratis— y se
    /// invierten al final, porque una gráfica se dibuja de izquierda a derecha.
    pub fn metric_series(
        &self,
        name: &str,
        from: i64,
        to: i64,
        limit: i64,
    ) -> Result<Vec<MetricSample>> {
        let mut stmt = self.prepare(
            "SELECT id, name, value, unit, host, created_at FROM metric_sample \
             WHERE name = ? AND created_at BETWEEN ? AND ? \
             ORDER BY created_at DESC LIMIT ?",
        )?;
        stmt.bind_text(0, name)?;
        stmt.bind_i64(1, from)?;
        stmt.bind_i64(2, to)?;
        stmt.bind_i64(3, limit.clamp(1, 10_000))?;

        let mut rows = Vec::new();
        while stmt.step()? {
            rows.push(MetricSample {
                id: stmt.column_i64(0)?,
                name: stmt.column_text(1)?.unwrap_or_default(),
                value: stmt.column_f64(2)?,
                unit: stmt.column_text(3)?.unwrap_or_default(),
                host: stmt.column_text(4)?,
                created_at: stmt.column_i64(5)?,
            });
        }
        rows.reverse();
        Ok(rows)
    }

    /// Qué métricas hay registradas. La interfaz lo usa para poblar su selector
    /// sin que nadie mantenga una lista a mano.
    pub fn metric_names(&self) -> Result<Vec<String>> {
        let mut stmt = self.prepare("SELECT DISTINCT name FROM metric_sample ORDER BY name")?;
        let mut names = Vec::new();
        while stmt.step()? {
            if let Some(name) = stmt.column_text(0)? {
                names.push(name);
            }
        }
        Ok(names)
    }

    /// La última muestra de cada métrica, por nombre.
    ///
    /// Es la parrilla de la pestaña de métricas: un valor por tarjeta sin
    /// pedir una serie por métrica. La columna `created_at` que se selecciona
    /// junto a `max(created_at)` es la de esa misma fila: SQLite lo garantiza
    /// para las agregaciones `min`/`max` con una sola columna agregada.
    pub fn metric_latest(&self) -> Result<Vec<MetricSample>> {
        let mut stmt = self.prepare(
            "SELECT id, name, value, unit, host, max(created_at) FROM metric_sample \
             GROUP BY name ORDER BY name",
        )?;
        let mut rows = Vec::new();
        while stmt.step()? {
            rows.push(MetricSample {
                id: stmt.column_i64(0)?,
                name: stmt.column_text(1)?.unwrap_or_default(),
                value: stmt.column_f64(2)?,
                unit: stmt.column_text(3)?.unwrap_or_default(),
                host: stmt.column_text(4)?,
                created_at: stmt.column_i64(5)?,
            });
        }
        Ok(rows)
    }

    /// Borra las muestras anteriores a `cutoff`.
    pub fn purge_metrics(&self, cutoff: i64) -> Result<usize> {
        let mut stmt = self.prepare("DELETE FROM metric_sample WHERE created_at < ?")?;
        stmt.bind_i64(0, cutoff)?;
        stmt.execute()
    }

    // ---- operadores y sesiones --------------------------------------------

    /// Da de alta un operador. El hash y la sal no salen de este módulo.
    pub fn insert_operator(
        &self,
        username: &str,
        password_hash: &str,
        salt: &str,
        rounds: i64,
        created_at: i64,
    ) -> Result<i64> {
        let mut stmt = self.prepare(
            "INSERT INTO operator (username, password_hash, salt, rounds, created_at) \
             VALUES (?,?,?,?,?)",
        )?;
        stmt.bind_text(0, username)?;
        stmt.bind_text(1, password_hash)?;
        stmt.bind_text(2, salt)?;
        stmt.bind_i64(3, rounds)?;
        stmt.bind_i64(4, created_at)?;
        stmt.execute()?;
        Ok(self.last_insert_rowid())
    }

    /// Las credenciales guardadas de un operador, para comprobarlas.
    ///
    /// Es `pub(crate)`: nadie fuera de este módulo debe poder leer un hash.
    pub(crate) fn operator_credentials(
        &self,
        username: &str,
    ) -> Result<Option<(i64, String, String, i64)>> {
        let mut stmt = self
            .prepare("SELECT id, password_hash, salt, rounds FROM operator WHERE username = ?")?;
        stmt.bind_text(0, username)?;
        if stmt.step()? {
            return Ok(Some((
                stmt.column_i64(0)?,
                stmt.column_text(1)?.unwrap_or_default(),
                stmt.column_text(2)?.unwrap_or_default(),
                stmt.column_i64(3)?,
            )));
        }
        Ok(None)
    }

    /// Los operadores dados de alta, sin credenciales.
    pub fn operators(&self) -> Result<Vec<Operator>> {
        let mut stmt =
            self.prepare("SELECT id, username, created_at FROM operator ORDER BY username")?;
        let mut rows = Vec::new();
        while stmt.step()? {
            rows.push(Operator {
                id: stmt.column_i64(0)?,
                username: stmt.column_text(1)?.unwrap_or_default(),
                created_at: stmt.column_i64(2)?,
            });
        }
        Ok(rows)
    }

    /// Abre una sesión. El identificador es opaco y lo que se guarda es su hash.
    pub fn insert_session(
        &self,
        id: &str,
        operator_id: i64,
        created_at: i64,
        expires_at: i64,
    ) -> Result<()> {
        let mut stmt = self.prepare(
            "INSERT INTO session (id, operator_id, created_at, expires_at) VALUES (?,?,?,?)",
        )?;
        stmt.bind_text(0, id)?;
        stmt.bind_i64(1, operator_id)?;
        stmt.bind_i64(2, created_at)?;
        stmt.bind_i64(3, expires_at)?;
        stmt.execute()?;
        Ok(())
    }

    /// El identificador de operador de una sesión viva, si la sesión existe y no
    /// ha caducado.
    pub fn session_operator(&self, id: &str, now: i64) -> Result<Option<i64>> {
        let mut stmt =
            self.prepare("SELECT operator_id FROM session WHERE id = ? AND expires_at > ?")?;
        stmt.bind_text(0, id)?;
        stmt.bind_i64(1, now)?;
        if stmt.step()? {
            return Ok(Some(stmt.column_i64(0)?));
        }
        Ok(None)
    }

    /// Cierra una sesión.
    pub fn delete_session(&self, id: &str) -> Result<bool> {
        let mut stmt = self.prepare("DELETE FROM session WHERE id = ?")?;
        stmt.bind_text(0, id)?;
        Ok(stmt.execute()? > 0)
    }

    /// Purga las sesiones caducadas.
    pub fn purge_sessions(&self, now: i64) -> Result<usize> {
        let mut stmt = self.prepare("DELETE FROM session WHERE expires_at <= ?")?;
        stmt.bind_i64(0, now)?;
        stmt.execute()
    }
}

/// Un campo sobre el que se puede pedir una faceta.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FacetField {
    /// Una columna de texto del lenguaje de consulta.
    Text(Field),
    /// El estado HTTP.
    Status,
}

impl FacetField {
    /// Reconoce el nombre que manda la consola.
    pub fn parse(name: &str) -> Option<Self> {
        match name.trim().to_ascii_lowercase().as_str() {
            "status" | "http_status" => Some(FacetField::Status),
            "level" => Some(FacetField::Text(Field::Level)),
            "source" => Some(FacetField::Text(Field::Source)),
            "host" => Some(FacetField::Text(Field::Host)),
            "actor" => Some(FacetField::Text(Field::Actor)),
            "path" => Some(FacetField::Text(Field::Path)),
            "method" => Some(FacetField::Text(Field::Method)),
            "corr" | "correlation_id" => Some(FacetField::Text(Field::Correlation)),
            _ => None,
        }
    }

    /// Nombre con el que se pide y se devuelve.
    pub fn name(self) -> &'static str {
        match self {
            FacetField::Status => "status",
            FacetField::Text(field) => field.name(),
        }
    }

    fn column(self) -> &'static str {
        match self {
            FacetField::Status => "http_status",
            FacetField::Text(field) => field.column(),
        }
    }
}

/// Un valor que se enlaza a la sentencia del filtro.
enum Binding {
    Text(String),
    Int(i64),
}

/// Enlaza todos los valores a partir de `start` y devuelve el siguiente índice.
fn bind_all(stmt: &mut crate::db::Stmt<'_>, start: usize, bindings: &[Binding]) -> Result<usize> {
    let mut index = start;
    for binding in bindings {
        match binding {
            Binding::Text(value) => stmt.bind_text(index, value)?,
            Binding::Int(value) => stmt.bind_i64(index, *value)?,
        }
        index += 1;
    }
    Ok(index)
}

/// Escapa un texto para usarlo dentro de un `LIKE … ESCAPE '\\'`.
fn escape_like(text: &str) -> String {
    text.replace('\\', "\\\\")
        .replace('%', "\\%")
        .replace('_', "\\_")
}

/// El patrón de búsqueda libre: el texto, escapado, entre comodines.
fn contains_pattern(text: &str) -> String {
    format!("%{}%", escape_like(text))
}

/// Condición de texto libre sobre las cuatro columnas legibles. Va con
/// `coalesce` para que la negación funcione: `NOT (NULL LIKE x)` es NULL en SQL
/// y la fila desaparecería en vez de quedarse.
const WORD_CONDITION: &str = "(message LIKE ? ESCAPE '\\' OR coalesce(detail, '') LIKE ? ESCAPE '\\' \
     OR coalesce(path, '') LIKE ? ESCAPE '\\' OR coalesce(actor, '') LIKE ? ESCAPE '\\')";

/// Traduce una cláusula del lenguaje de consulta a SQL con parámetros.
fn clause_condition(clause: &Clause, bindings: &mut Vec<Binding>) -> String {
    match clause {
        Clause::Term {
            field,
            values,
            negated,
        } => {
            let column = field.column();
            let parts: Vec<String> = values
                .iter()
                .map(|value| {
                    if value.contains('*') {
                        // El asterisco del usuario es el único comodín: los `%`
                        // y `_` que escriba se buscan literalmente.
                        let pattern = value
                            .split('*')
                            .map(escape_like)
                            .collect::<Vec<_>>()
                            .join("%");
                        bindings.push(Binding::Text(pattern));
                        format!("{column} LIKE ? ESCAPE '\\'")
                    } else {
                        bindings.push(Binding::Text(value.clone()));
                        format!("{column} = ?")
                    }
                })
                .collect();
            let positive = format!("({})", parts.join(" OR "));
            if !*negated {
                return positive;
            }
            if field.nullable() {
                // «Todo menos el host a» incluye lo que no tiene host.
                return format!("({column} IS NULL OR NOT {positive})");
            }
            format!("NOT {positive}")
        }
        Clause::Status { ranges, negated } => {
            let parts: Vec<&str> = ranges
                .iter()
                .map(|(from, to)| {
                    bindings.push(Binding::Int(*from));
                    bindings.push(Binding::Int(*to));
                    "http_status BETWEEN ? AND ?"
                })
                .collect();
            let positive = format!("({})", parts.join(" OR "));
            if *negated {
                return format!("(http_status IS NULL OR NOT {positive})");
            }
            positive
        }
        Clause::Resolved(resolved) => {
            bindings.push(Binding::Int(i64::from(*resolved)));
            "resolved = ?".to_owned()
        }
        Clause::Id(id) => {
            bindings.push(Binding::Int(*id));
            "id = ?".to_owned()
        }
        Clause::Word { text, negated } => {
            let pattern = contains_pattern(text);
            for _ in 0..4 {
                bindings.push(Binding::Text(pattern.clone()));
            }
            if *negated {
                return format!("NOT {WORD_CONDITION}");
            }
            WORD_CONDITION.to_owned()
        }
    }
}

/// Construye la cláusula WHERE y sus parámetros.
///
/// Las condiciones son fijas y sus valores van enlazados. El `LIKE` lleva los
/// comodines dentro del parámetro, no en el SQL, así que un `%` escrito por el
/// usuario es un carácter más y no cambia la forma de la consulta.
fn build_where(filter: &IncidentFilter) -> (String, Vec<Binding>) {
    let mut conditions: Vec<String> = Vec::new();
    let mut bindings = Vec::new();

    if let Some(level) = &filter.level {
        conditions.push("level = ?".to_owned());
        bindings.push(Binding::Text(level.clone()));
    }
    if let Some(source) = &filter.source {
        conditions.push("source = ?".to_owned());
        bindings.push(Binding::Text(source.clone()));
    }
    if let Some(correlation) = &filter.correlation_id {
        conditions.push("correlation_id = ?".to_owned());
        bindings.push(Binding::Text(correlation.clone()));
    }
    if let Some(resolved) = filter.resolved {
        conditions.push("resolved = ?".to_owned());
        bindings.push(Binding::Int(i64::from(resolved)));
    }
    if let Some(from) = filter.from {
        conditions.push("created_at >= ?".to_owned());
        bindings.push(Binding::Int(from));
    }
    if let Some(to) = filter.to {
        conditions.push("created_at <= ?".to_owned());
        bindings.push(Binding::Int(to));
    }
    if let Some(search) = filter.search.as_deref().filter(|s| !s.is_empty()) {
        // Los comodines van escapados con ESCAPE para que un `%` o un `_` que el
        // usuario escriba se busquen literalmente. Sin esto, buscar `_`
        // devolvería cualquier incidente con al menos un carácter.
        //
        // Las cuatro columnas forman una sola condición entre paréntesis: si se
        // añadieran como cuatro AND, buscar texto exigiría que estuviera en las
        // cuatro a la vez, que no es lo que nadie quiere.
        let pattern = contains_pattern(search);
        conditions.push(WORD_CONDITION.to_owned());
        for _ in 0..4 {
            bindings.push(Binding::Text(pattern.clone()));
        }
    }
    for clause in &filter.clauses {
        conditions.push(clause_condition(clause, &mut bindings));
    }

    if conditions.is_empty() {
        return (String::new(), bindings);
    }
    (format!(" WHERE {}", conditions.join(" AND ")), bindings)
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]

    use super::*;
    use crate::schema;

    fn db_con_datos() -> Db {
        let mut db = Db::in_memory().unwrap();
        schema::apply(&mut db).unwrap();

        // Tres incidentes de niveles y momentos distintos, uno ya resuelto.
        db.insert_incident(&IncidentDraft {
            level: "ERROR".to_owned(),
            source: "api".to_owned(),
            message: "Fallo al guardar el voto".to_owned(),
            detail: Some("NullPointerException".to_owned()),
            actor: Some("ana".to_owned()),
            path: Some("/api/threads/1/vote".to_owned()),
            http_method: Some("POST".to_owned()),
            http_status: Some(500),
            correlation_id: Some("corr-1".to_owned()),
            host: Some("api-1".to_owned()),
            created_at: 1_700_000_100,
        })
        .unwrap();
        db.insert_incident(&IncidentDraft {
            level: "WARN".to_owned(),
            source: "api".to_owned(),
            message: "Petición lenta".to_owned(),
            path: Some("/api/threads".to_owned()),
            http_method: Some("GET".to_owned()),
            http_status: Some(200),
            correlation_id: Some("corr-2".to_owned()),
            host: Some("api-1".to_owned()),
            created_at: 1_700_000_200,
            ..Default::default()
        })
        .unwrap();
        db.insert_incident(&IncidentDraft {
            level: "INFO".to_owned(),
            source: "worker".to_owned(),
            message: "Tarea terminada".to_owned(),
            host: Some("worker-1".to_owned()),
            created_at: 1_700_000_300,
            ..Default::default()
        })
        .unwrap();
        db.resolve_incident(2, "operador", 1_700_000_999).unwrap();
        db
    }

    #[test]
    fn sin_filtro_devuelve_todo_del_mas_reciente_al_mas_antiguo() {
        let db = db_con_datos();
        let rows = db
            .query_incidents(&IncidentFilter {
                limit: 50,
                offset: 0,
                ..Default::default()
            })
            .unwrap();
        assert_eq!(rows.len(), 3);
        assert_eq!(
            rows.iter().map(|r| r.level.as_str()).collect::<Vec<_>>(),
            vec!["INFO", "WARN", "ERROR"]
        );
        // El incidente completo viaja entero, con sus nulos y sus opcionales.
        let error = &rows[2];
        assert_eq!(error.message, "Fallo al guardar el voto");
        assert_eq!(error.detail.as_deref(), Some("NullPointerException"));
        assert_eq!(error.http_status, Some(500));
        assert_eq!(error.correlation_id.as_deref(), Some("corr-1"));
        assert!(!error.resolved);
    }

    #[test]
    fn filtra_por_nivel_por_fuente_y_por_estado() {
        let db = db_con_datos();
        let solo_errores = db
            .query_incidents(&IncidentFilter {
                level: Some("ERROR".to_owned()),
                limit: 50,
                offset: 0,
                ..Default::default()
            })
            .unwrap();
        assert_eq!(solo_errores.len(), 1);

        let abiertos = db
            .query_incidents(&IncidentFilter {
                resolved: Some(false),
                limit: 50,
                offset: 0,
                ..Default::default()
            })
            .unwrap();
        assert_eq!(abiertos.len(), 2);

        let del_worker = db
            .query_incidents(&IncidentFilter {
                source: Some("worker".to_owned()),
                limit: 50,
                offset: 0,
                ..Default::default()
            })
            .unwrap();
        assert_eq!(del_worker.len(), 1);
        assert_eq!(del_worker[0].level, "INFO");
    }

    #[test]
    fn filtra_por_ventana_de_tiempo() {
        let db = db_con_datos();
        let rows = db
            .query_incidents(&IncidentFilter {
                from: Some(1_700_000_150),
                to: Some(1_700_000_250),
                limit: 50,
                offset: 0,
                ..Default::default()
            })
            .unwrap();
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0].level, "WARN");
    }

    /// Buscar `_` tiene que encontrar el guion bajo, no cualquier carácter. Es el
    /// caso que rompe un LIKE sin escapar.
    #[test]
    fn la_busqueda_trata_los_comodines_como_texto() {
        let db = db_con_datos();
        let con_guion = db
            .query_incidents(&IncidentFilter {
                search: Some("corr_1".to_owned()),
                limit: 50,
                offset: 0,
                ..Default::default()
            })
            .unwrap();
        assert!(con_guion.is_empty(), "`_` no debería valer como comodín");

        let por_texto = db
            .query_incidents(&IncidentFilter {
                search: Some("guardar".to_owned()),
                limit: 50,
                offset: 0,
                ..Default::default()
            })
            .unwrap();
        assert_eq!(por_texto.len(), 1);
        assert_eq!(por_texto[0].level, "ERROR");
    }

    #[test]
    fn la_paginacion_no_repite_ni_salta_filas() {
        let db = db_con_datos();
        let pagina1 = db
            .query_incidents(&IncidentFilter {
                limit: 2,
                offset: 0,
                ..Default::default()
            })
            .unwrap();
        let pagina2 = db
            .query_incidents(&IncidentFilter {
                limit: 2,
                offset: 2,
                ..Default::default()
            })
            .unwrap();
        assert_eq!(pagina1.len(), 2);
        assert_eq!(pagina2.len(), 1);
        assert_ne!(pagina1[1].id, pagina2[0].id);
        assert_eq!(
            db.count_incidents(&IncidentFilter {
                limit: 2,
                offset: 0,
                ..Default::default()
            })
            .unwrap(),
            3
        );
    }

    #[test]
    fn el_resumen_cuenta_por_nivel_y_abiertos() {
        let db = db_con_datos();
        let summary = db.summary(1_700_000_000, 1_700_001_000).unwrap();
        assert_eq!(summary.total, 3);
        assert_eq!(summary.open, 2, "el WARN ya está resuelto");
        assert_eq!(summary.by_level[3], ("ERROR".to_owned(), 1));
        assert_eq!(summary.by_level[2], ("WARN".to_owned(), 1));
        assert_eq!(summary.by_level[1], ("INFO".to_owned(), 1));
        assert_eq!(summary.by_level[0], ("DEBUG".to_owned(), 0));
    }

    /// Las ventanas se calculan en SQL. Si el agrupamiento estuviera mal, la
    /// gráfica mostraría los incidentes en la hora equivocada.
    ///
    /// El límite es cerrado por la izquierda y abierto por la derecha: una marca
    /// que cae justo en el borde pertenece a la ventana que empieza ahí, no a la
    /// anterior. Es la convención habitual y la que hace que dos ventanas
    /// contiguas no cuenten el mismo incidente dos veces.
    #[test]
    fn la_serie_temporal_agrupa_en_ventanas() {
        let db = db_con_datos();
        let buckets = db.timeline(1_700_000_000, 1_700_001_000, 200).unwrap();
        // El ERROR (…100) cae en la ventana que empieza en …000. El WARN (…200)
        // está justo en el borde y abre la siguiente, donde también cae el INFO
        // (…300). Dentro de una ventana el orden es por nivel, para que el
        // resultado no dependa del orden interno de SQLite.
        assert_eq!(buckets.len(), 3);
        assert_eq!(
            buckets[0],
            Bucket {
                start: 1_700_000_000,
                level: "ERROR".to_owned(),
                count: 1
            }
        );
        assert_eq!(
            buckets[1],
            Bucket {
                start: 1_700_000_200,
                level: "INFO".to_owned(),
                count: 1
            }
        );
        assert_eq!(
            buckets[2],
            Bucket {
                start: 1_700_000_200,
                level: "WARN".to_owned(),
                count: 1
            }
        );
    }

    #[test]
    fn las_fuentes_se_ordenan_por_volumen() {
        let db = db_con_datos();
        let top = db.top_sources(1_700_000_000, 1_700_001_000, 10).unwrap();
        assert_eq!(top[0], ("api".to_owned(), 2));
        assert_eq!(top[1], ("worker".to_owned(), 1));
    }

    #[test]
    fn resolver_dos_veces_solo_cuenta_una() {
        let db = db_con_datos();
        assert!(db.resolve_incident(1, "operador", 1_700_000_500).unwrap());
        assert!(!db.resolve_incident(1, "otro", 1_700_000_600).unwrap());
        let incident = db.incident_by_id(1).unwrap().unwrap();
        assert!(incident.resolved);
        assert_eq!(incident.resolved_by.as_deref(), Some("operador"));
        assert_eq!(incident.resolved_at, Some(1_700_000_500));
    }

    #[test]
    fn resolver_todo_cierra_lo_que_estaba_abierto() {
        let db = db_con_datos();
        assert_eq!(db.resolve_all("operador", 1_700_000_900).unwrap(), 2);
        assert_eq!(db.resolve_all("operador", 1_700_000_900).unwrap(), 0);
        assert_eq!(db.summary(1_700_000_000, 1_700_001_000).unwrap().open, 0);
    }

    /// La retención es lo que impide que la base crezca sin límite. Si borrara de
    /// más, se perdería historia; si borrara de menos, el disco se llenaría.
    #[test]
    fn la_retencion_borra_solo_lo_anterior_al_corte() {
        let db = db_con_datos();
        assert_eq!(db.purge_incidents(1_700_000_250).unwrap(), 2);
        let restantes = db
            .query_incidents(&IncidentFilter {
                limit: 50,
                offset: 0,
                ..Default::default()
            })
            .unwrap();
        assert_eq!(restantes.len(), 1);
        assert_eq!(restantes[0].level, "INFO");
    }

    #[test]
    fn un_nivel_inventado_se_rechaza_antes_de_llegar_a_la_base() {
        let mut db = Db::in_memory().unwrap();
        schema::apply(&mut db).unwrap();
        let error = db
            .insert_incident(&IncidentDraft {
                level: "CRITICAL".to_owned(),
                source: "api".to_owned(),
                message: "x".to_owned(),
                created_at: 1,
                ..Default::default()
            })
            .unwrap_err();
        assert!(error.message.contains("CRITICAL"), "{error}");
    }

    // ---- métricas ---------------------------------------------------------

    #[test]
    fn una_metrica_se_guarda_y_se_lee_con_su_precision() {
        let mut db = Db::in_memory().unwrap();
        schema::apply(&mut db).unwrap();
        db.insert_metric(
            "http.latency.p95",
            123.456,
            "ms",
            Some("api-1"),
            1_700_000_100,
        )
        .unwrap();
        db.insert_metric(
            "http.latency.p95",
            234.5,
            "ms",
            Some("api-1"),
            1_700_000_200,
        )
        .unwrap();
        db.insert_metric("jvm.heap.used", 512.0, "MiB", Some("api-1"), 1_700_000_200)
            .unwrap();

        let series = db
            .metric_series("http.latency.p95", 1_700_000_000, 1_700_001_000, 100)
            .unwrap();
        assert_eq!(series.len(), 2);
        // La serie viene en orden cronológico, que es como se dibuja.
        assert!(series[0].created_at < series[1].created_at);
        assert!((series[0].value - 123.456).abs() < f64::EPSILON);
        assert_eq!(series[0].unit, "ms");

        assert_eq!(
            db.metric_names().unwrap(),
            vec!["http.latency.p95".to_owned(), "jvm.heap.used".to_owned()]
        );
    }

    /// Un NaN o un infinito guardado envenenaría cualquier agregado: el AVG de
    /// una serie con un NaN no es un número, y la gráfica se quedaría en blanco
    /// sin explicar por qué.
    #[test]
    fn un_valor_no_finito_no_se_guarda() {
        let mut db = Db::in_memory().unwrap();
        schema::apply(&mut db).unwrap();
        assert!(db.insert_metric("x", f64::NAN, "ms", None, 1).is_err());
        assert!(db.insert_metric("x", f64::INFINITY, "ms", None, 1).is_err());
        assert_eq!(
            db.query_incidents(&IncidentFilter {
                limit: 1,
                offset: 0,
                ..Default::default()
            })
            .unwrap()
            .len(),
            0
        );
    }

    // ---- operadores y sesiones --------------------------------------------

    #[test]
    fn una_sesion_solo_sirve_mientras_no_caduca() {
        let mut db = Db::in_memory().unwrap();
        schema::apply(&mut db).unwrap();
        let operator_id = db
            .insert_operator("operador", "hash", "sal", 210_000, 1_700_000_000)
            .unwrap();
        db.insert_session("sesion-1", operator_id, 1_700_000_000, 1_700_003_600)
            .unwrap();

        assert_eq!(
            db.session_operator("sesion-1", 1_700_000_100).unwrap(),
            Some(operator_id)
        );
        assert_eq!(
            db.session_operator("sesion-1", 1_700_003_601).unwrap(),
            None
        );
        assert_eq!(db.session_operator("otra", 1_700_000_100).unwrap(), None);

        assert!(db.delete_session("sesion-1").unwrap());
        assert_eq!(
            db.session_operator("sesion-1", 1_700_000_100).unwrap(),
            None
        );
        assert!(!db.delete_session("sesion-1").unwrap());
    }

    #[test]
    fn la_lista_de_operadores_no_incluye_credenciales() {
        let mut db = Db::in_memory().unwrap();
        schema::apply(&mut db).unwrap();
        db.insert_operator("ana", "hash-ana", "sal-ana", 210_000, 1)
            .unwrap();
        db.insert_operator("bruno", "hash-bruno", "sal-bruno", 210_000, 2)
            .unwrap();

        let operators = db.operators().unwrap();
        assert_eq!(operators.len(), 2);
        assert_eq!(operators[0].username, "ana");
        // El tipo `Operator` no tiene campo para el hash: no es que no se rellene,
        // es que no se puede representar. Eso es lo que hay que comprobar.
        let debug = format!("{operators:?}");
        assert!(
            !debug.contains("hash-ana"),
            "el hash no debe salir: {debug}"
        );

        let credentials = db.operator_credentials("ana").unwrap().unwrap();
        assert_eq!(credentials.1, "hash-ana");
    }

    #[test]
    fn purgar_sesiones_solo_toca_las_caducadas() {
        let mut db = Db::in_memory().unwrap();
        schema::apply(&mut db).unwrap();
        let operator_id = db.insert_operator("ana", "h", "s", 1, 1).unwrap();
        db.insert_session("viva", operator_id, 1, 1_000).unwrap();
        db.insert_session("muerta", operator_id, 1, 10).unwrap();

        assert_eq!(db.purge_sessions(100).unwrap(), 1);
        assert_eq!(db.session_operator("viva", 50).unwrap(), Some(operator_id));
    }

    // ---- lenguaje de consulta, facetas y explorador -------------------------

    fn con_consulta(text: &str) -> IncidentFilter {
        IncidentFilter {
            clauses: crate::query::parse(text).unwrap(),
            limit: 50,
            offset: 0,
            ..Default::default()
        }
    }

    fn ids(db: &Db, text: &str) -> Vec<i64> {
        db.query_incidents(&con_consulta(text))
            .unwrap()
            .iter()
            .map(|row| row.id)
            .collect()
    }

    /// Los datos: 1 = ERROR api ana POST 500 corr-1 api-1; 2 = WARN api GET 200
    /// corr-2 api-1 (resuelto); 3 = INFO worker, sin ruta, sin estado, sin actor.
    #[test]
    fn las_clausulas_del_lenguaje_filtran_lo_que_dicen() {
        let db = db_con_datos();
        assert_eq!(ids(&db, "level:ERROR"), vec![1]);
        assert_eq!(ids(&db, "level:error,warn"), vec![2, 1]);
        assert_eq!(ids(&db, "source:api"), vec![2, 1]);
        assert_eq!(ids(&db, "host:api-1 method:GET"), vec![2]);
        assert_eq!(ids(&db, "actor:ana"), vec![1]);
        assert_eq!(ids(&db, "corr:corr-2"), vec![2]);
        assert_eq!(ids(&db, "id:3"), vec![3]);
        assert_eq!(ids(&db, "is:resolved"), vec![2]);
        assert_eq!(ids(&db, "is:open"), vec![3, 1]);
        assert_eq!(ids(&db, "status:500"), vec![1]);
        assert_eq!(ids(&db, "status:5xx,2xx"), vec![2, 1]);
        assert_eq!(ids(&db, "status:>=400"), vec![1]);
        assert_eq!(ids(&db, "status:<400"), vec![2]);
        assert_eq!(ids(&db, "guardar"), vec![1]);
        assert_eq!(ids(&db, "\"Tarea terminada\""), vec![3]);
        assert_eq!(ids(&db, "message:Fallo*"), vec![1]);
        assert_eq!(ids(&db, "path:/api/threads*"), vec![2, 1]);
        assert_eq!(ids(&db, "path:/api/threads"), vec![2]);
        assert_eq!(ids(&db, "level:ERROR,WARN source:api status:2xx"), vec![2]);
    }

    /// Negar un campo que puede ser nulo tiene que conservar las filas sin
    /// valor: «todo menos el host api-1» incluye lo que no tiene host. En SQL
    /// puro `NOT (host = 'api-1')` con `host` nulo da NULL y la fila se pierde.
    #[test]
    fn la_negacion_conserva_las_filas_sin_valor() {
        let db = db_con_datos();
        // El tercero no tiene host: se le quita para probar el nulo de verdad.
        db.exec("UPDATE incident SET host = NULL WHERE id = 3")
            .unwrap();
        assert_eq!(ids(&db, "-host:api-1"), vec![3]);
        assert_eq!(ids(&db, "-status:5xx"), vec![3, 2]);
        assert_eq!(ids(&db, "-actor:ana"), vec![3, 2]);
        assert_eq!(ids(&db, "-path:/api/threads*"), vec![3]);
        // Con una columna no nula la negación es la simple.
        assert_eq!(ids(&db, "-source:api"), vec![3]);
        assert_eq!(ids(&db, "-level:ERROR,WARN"), vec![3]);
        // El texto libre negado también conserva lo que tiene detalle nulo.
        assert_eq!(ids(&db, "-guardar"), vec![3, 2]);
        assert_eq!(ids(&db, "-is:open"), vec![2]);
    }

    /// El comodín del usuario es `*`; un `%` o un `_` escritos se buscan tal
    /// cual. Sin el escape, `path:/api/_` daría cualquier ruta de seis letras.
    #[test]
    fn el_asterisco_es_el_unico_comodin() {
        let db = db_con_datos();
        db.insert_incident(&IncidentDraft {
            level: "INFO".to_owned(),
            source: "api".to_owned(),
            message: "ruta con guion bajo".to_owned(),
            path: Some("/api/_x".to_owned()),
            created_at: 1_700_000_400,
            ..Default::default()
        })
        .unwrap();
        assert_eq!(ids(&db, "path:/api/_x"), vec![4]);
        assert_eq!(ids(&db, "path:/api/_*"), vec![4]);
        assert!(ids(&db, "path:/api/%").is_empty());
        assert_eq!(ids(&db, "path:*threads*"), vec![2, 1]);
    }

    #[test]
    fn el_recuento_y_la_lista_usan_el_mismo_filtro() {
        let db = db_con_datos();
        for text in [
            "",
            "level:ERROR",
            "-host:api-1",
            "status:5xx,2xx",
            "is:open source:api",
        ] {
            let filter = con_consulta(text);
            let listed = i64::try_from(db.query_incidents(&filter).unwrap().len()).unwrap();
            assert_eq!(db.count_incidents(&filter).unwrap(), listed, "«{text}»");
        }
    }

    #[test]
    fn el_histograma_respeta_el_filtro() {
        let db = db_con_datos();
        // Sin filtro: tres incidentes en tres ventanas de 100 s.
        let all = db.histogram(&con_consulta(""), 100).unwrap();
        assert_eq!(all.len(), 3);
        assert_eq!(all[0].start, 1_700_000_100);
        assert_eq!(all[0].level, "ERROR");
        // Con filtro: solo la ventana del ERROR.
        let errors = db.histogram(&con_consulta("level:ERROR"), 100).unwrap();
        assert_eq!(errors.len(), 1);
        assert_eq!(errors[0].count, 1);
        // Ventana ancha: todo en una barra, un punto por nivel.
        let wide = db.histogram(&con_consulta(""), 3_600).unwrap();
        assert_eq!(wide.len(), 3);
        assert!(wide.iter().all(|b| b.start == 1_699_999_200));
    }

    #[test]
    fn las_facetas_cuentan_por_valor_y_omiten_los_nulos() {
        let db = db_con_datos();
        let sources = db
            .facet(&con_consulta(""), FacetField::Text(Field::Source), 10)
            .unwrap();
        assert_eq!(
            sources,
            vec![
                FacetValue {
                    value: "api".to_owned(),
                    count: 2
                },
                FacetValue {
                    value: "worker".to_owned(),
                    count: 1
                },
            ]
        );
        // El estado HTTP sale como texto; el incidente sin estado no cuenta.
        let statuses = db.facet(&con_consulta(""), FacetField::Status, 10).unwrap();
        assert_eq!(
            statuses,
            vec![
                FacetValue {
                    value: "200".to_owned(),
                    count: 1
                },
                FacetValue {
                    value: "500".to_owned(),
                    count: 1
                },
            ]
        );
        // El actor solo lo tiene el primero.
        let actors = db
            .facet(&con_consulta(""), FacetField::Text(Field::Actor), 10)
            .unwrap();
        assert_eq!(
            actors,
            vec![FacetValue {
                value: "ana".to_owned(),
                count: 1
            }]
        );
        // Bajo un filtro, la faceta cuenta solo lo filtrado.
        let hosts = db
            .facet(
                &con_consulta("level:ERROR"),
                FacetField::Text(Field::Host),
                10,
            )
            .unwrap();
        assert_eq!(
            hosts,
            vec![FacetValue {
                value: "api-1".to_owned(),
                count: 1
            }]
        );
        // El límite se respeta.
        assert_eq!(
            db.facet(&con_consulta(""), FacetField::Text(Field::Source), 1)
                .unwrap()
                .len(),
            1
        );
    }

    #[test]
    fn los_nombres_de_faceta_se_reconocen_y_los_demas_no() {
        assert_eq!(FacetField::parse("status"), Some(FacetField::Status));
        assert_eq!(
            FacetField::parse(" Source "),
            Some(FacetField::Text(Field::Source))
        );
        assert_eq!(
            FacetField::parse("corr"),
            Some(FacetField::Text(Field::Correlation))
        );
        assert_eq!(
            FacetField::parse("message"),
            None,
            "una faceta por mensaje no agrupa nada"
        );
        assert_eq!(FacetField::parse("id"), None);
        assert_eq!(FacetField::Status.name(), "status");
    }

    #[test]
    fn resolver_lo_filtrado_solo_toca_lo_abierto_que_cumple_el_filtro() {
        let db = db_con_datos();
        // «source:api» son 1 (abierto) y 2 (ya resuelto): solo cambia el 1.
        assert_eq!(
            db.resolve_matching(&con_consulta("source:api"), "ana", 1_700_001_000)
                .unwrap(),
            1
        );
        let first = db.incident_by_id(1).unwrap().unwrap();
        assert!(first.resolved);
        assert_eq!(first.resolved_by.as_deref(), Some("ana"));
        // El 2 conserva a su operador original.
        assert_eq!(
            db.incident_by_id(2)
                .unwrap()
                .unwrap()
                .resolved_by
                .as_deref(),
            Some("operador")
        );
        // El 3 no cumplía el filtro y sigue abierto.
        assert!(!db.incident_by_id(3).unwrap().unwrap().resolved);
        // Repetir no cambia nada.
        assert_eq!(
            db.resolve_matching(&con_consulta("source:api"), "ana", 1_700_001_001)
                .unwrap(),
            0
        );
    }

    #[test]
    fn los_relacionados_son_la_misma_peticion_y_el_mismo_momento() {
        let db = db_con_datos();
        // Otro incidente de la misma petición que el 1, y otro de la misma
        // fuente 50 s después.
        db.insert_incident(&IncidentDraft {
            level: "WARN".to_owned(),
            source: "security".to_owned(),
            message: "misma petición".to_owned(),
            correlation_id: Some("corr-1".to_owned()),
            created_at: 1_700_000_090,
            ..Default::default()
        })
        .unwrap();
        db.insert_incident(&IncidentDraft {
            level: "INFO".to_owned(),
            source: "api".to_owned(),
            message: "misma fuente, poco después".to_owned(),
            created_at: 1_700_000_150,
            ..Default::default()
        })
        .unwrap();

        let related = db.related(1, 60, 50).unwrap();
        assert_eq!(related.incident.as_ref().map(|i| i.id), Some(1));
        assert_eq!(
            related
                .by_correlation
                .iter()
                .map(|i| i.id)
                .collect::<Vec<_>>(),
            vec![4],
            "la misma petición, sin el propio incidente"
        );
        assert_eq!(
            related.around.iter().map(|i| i.id).collect::<Vec<_>>(),
            vec![5],
            "misma fuente a ±60 s; el 2 está a 100 s y queda fuera"
        );
        // Con radio 100 el 2 entra.
        assert_eq!(db.related(1, 100, 50).unwrap().around.len(), 2);
        // Sin correlación, esa lista va vacía; un id inexistente da vacío total.
        assert!(db.related(3, 60, 50).unwrap().by_correlation.is_empty());
        assert_eq!(db.related(999, 60, 50).unwrap(), Related::default());
    }

    #[test]
    fn las_vistas_se_guardan_listan_y_borran_con_nombre_unico() {
        let mut db = Db::in_memory().unwrap();
        schema::apply(&mut db).unwrap();
        let id = db
            .insert_view("Errores", "level:ERROR", "24h", "ana", 1_700_000_000)
            .unwrap();
        db.insert_view("abiertos", "is:open", "1h", "bruno", 1_700_000_001)
            .unwrap();
        // Mismo nombre con otras mayúsculas: rechazado con SQLITE_CONSTRAINT.
        let error = db
            .insert_view("ERRORES", "x", "1h", "ana", 1_700_000_002)
            .unwrap_err();
        assert_eq!(error.code & 0xff, 19, "{error}");

        let views = db.views().unwrap();
        assert_eq!(
            views.iter().map(|v| v.name.as_str()).collect::<Vec<_>>(),
            vec!["abiertos", "Errores"],
            "ordenadas por nombre sin distinguir mayúsculas"
        );
        assert_eq!(views[1].query, "level:ERROR");
        assert_eq!(views[1].created_by, "ana");

        assert!(db.delete_view(id).unwrap());
        assert!(!db.delete_view(id).unwrap());
        assert_eq!(db.views().unwrap().len(), 1);
    }

    #[test]
    fn la_ultima_muestra_de_cada_metrica_es_la_mas_reciente() {
        let mut db = Db::in_memory().unwrap();
        schema::apply(&mut db).unwrap();
        for (name, value, at) in [
            ("cpu", 10.0, 100),
            ("cpu", 30.0, 300),
            ("cpu", 20.0, 200),
            ("mem", 512.0, 150),
        ] {
            db.insert_metric(name, value, "1", Some("h1"), at).unwrap();
        }
        let latest = db.metric_latest().unwrap();
        assert_eq!(latest.len(), 2);
        assert_eq!(latest[0].name, "cpu");
        assert!((latest[0].value - 30.0).abs() < f64::EPSILON);
        assert_eq!(latest[0].created_at, 300);
        assert_eq!(latest[1].name, "mem");
    }
}
