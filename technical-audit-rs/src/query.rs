//! Lenguaje de consulta de la consola.
//!
//! Es lo que se escribe en la barra de búsqueda del explorador: una lista de
//! términos separados por espacios que se combinan con AND. Cada término es un
//! filtro por campo, un texto libre o su negación:
//!
//! ```text
//! level:ERROR,WARN source:api -actor:admin status:5xx path:/api/threads* "tiempo agotado" is:open
//! ```
//!
//! · `campo:valor` filtra por igualdad; `campo:a,b` es «a o b».
//! · Un `*` dentro del valor es un comodín: `path:/api/threads*`.
//! · `-` delante niega el término: `-source:security`.
//! · `status:` admite `404`, `5xx`, `>=500`, `<400` y `500..504`.
//! · `is:open` / `is:resolved` filtran por estado; `id:12` por identificador.
//! · Lo que no lleva `campo:` se busca en mensaje, detalle, ruta y actor.
//! · Las comillas agrupan espacios: `actor:"Juan Pérez"`, `"tiempo agotado"`.
//!
//! # Por qué está aquí y no en JavaScript
//!
//! El texto se analiza en el servidor y es el servidor quien devuelve la lista
//! de cláusulas ya interpretadas. Así la consola pinta las píldoras de filtro a
//! partir de lo que **de verdad** se aplicó a la consulta, y la misma sintaxis
//! sirve desde `curl` sin abrir un navegador. Un analizador duplicado en el
//! cliente acabaría discrepando del de verdad en algún caso raro, y ese caso
//! sería justo el que alguien está depurando.
//!
//! Los valores nunca entran en el SQL como texto: [`Clause`] se traduce en
//! condiciones con parámetros enlazados en `store::build_where`.

use std::fmt::Write as _;

use crate::json::Value;

/// Campos de texto por los que se puede filtrar.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Field {
    /// Nivel: `DEBUG`, `INFO`, `WARN` o `ERROR`. Se normaliza a mayúsculas.
    Level,
    /// Componente que emitió el incidente.
    Source,
    /// Instancia que lo emitió.
    Host,
    /// Usuario implicado.
    Actor,
    /// Ruta HTTP.
    Path,
    /// Método HTTP. Se normaliza a mayúsculas.
    Method,
    /// Identificador de correlación.
    Correlation,
    /// Mensaje principal.
    Message,
}

impl Field {
    /// Todos los campos, para la ayuda de la consola y los mensajes de error.
    pub const ALL: [Field; 8] = [
        Field::Level,
        Field::Source,
        Field::Host,
        Field::Actor,
        Field::Path,
        Field::Method,
        Field::Correlation,
        Field::Message,
    ];

    /// Reconoce un nombre de campo. Acepta los alias que la gente escribe.
    fn parse(name: &str) -> Option<Self> {
        Some(match name.to_ascii_lowercase().as_str() {
            "level" | "nivel" => Field::Level,
            "source" | "fuente" | "src" => Field::Source,
            "host" => Field::Host,
            "actor" | "user" | "usuario" => Field::Actor,
            "path" | "ruta" | "url" => Field::Path,
            "method" | "http_method" | "metodo" | "método" => Field::Method,
            "corr" | "correlation" | "correlation_id" => Field::Correlation,
            "message" | "msg" | "mensaje" => Field::Message,
            _ => return None,
        })
    }

    /// Nombre canónico, el que se muestra y el que produce [`Clause::to_query`].
    pub fn name(self) -> &'static str {
        match self {
            Field::Level => "level",
            Field::Source => "source",
            Field::Host => "host",
            Field::Actor => "actor",
            Field::Path => "path",
            Field::Method => "method",
            Field::Correlation => "corr",
            Field::Message => "message",
        }
    }

    /// Columna de `incident` que corresponde.
    pub fn column(self) -> &'static str {
        match self {
            Field::Level => "level",
            Field::Source => "source",
            Field::Host => "host",
            Field::Actor => "actor",
            Field::Path => "path",
            Field::Method => "http_method",
            Field::Correlation => "correlation_id",
            Field::Message => "message",
        }
    }

    /// Si la columna admite `NULL`. Importa al negar: `NOT (host = 'a')` con
    /// `host` nulo es «desconocido» en SQL y la fila desaparecería, cuando lo
    /// que se pidió fue «todo menos el host a».
    pub fn nullable(self) -> bool {
        !matches!(self, Field::Level | Field::Source | Field::Message)
    }

    /// Si los valores se comparan en mayúsculas.
    fn uppercase(self) -> bool {
        matches!(self, Field::Level | Field::Method)
    }
}

/// Un término ya interpretado.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Clause {
    /// `campo:a,b`: el campo vale alguno de los valores. Un `*` es comodín.
    Term {
        /// Campo filtrado.
        field: Field,
        /// Valores alternativos, ya normalizados.
        values: Vec<String>,
        /// Si se pidió lo contrario.
        negated: bool,
    },
    /// `status:…`: el estado HTTP cae en alguno de los rangos, ambos inclusive.
    Status {
        /// Rangos alternativos `(desde, hasta)`.
        ranges: Vec<(i64, i64)>,
        /// Si se pidió lo contrario.
        negated: bool,
    },
    /// `is:open` (`false`) o `is:resolved` (`true`).
    Resolved(bool),
    /// `id:n`.
    Id(i64),
    /// Texto libre buscado en mensaje, detalle, ruta y actor.
    Word {
        /// Texto buscado, tal cual.
        text: String,
        /// Si se pidió lo contrario.
        negated: bool,
    },
}

/// Un texto que no se pudo interpretar. El mensaje dice qué y dónde.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParseError(pub String);

impl std::fmt::Display for ParseError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.0)
    }
}

impl std::error::Error for ParseError {}

/// Longitud máxima de una consulta. Más que esto no lo escribe nadie; lo pega
/// un script, y un `LIKE` con un patrón de megabytes es una forma de ocupar la
/// base con una sola petición.
pub const MAX_QUERY_LEN: usize = 2_000;

/// Máximo de términos por consulta, por la misma razón.
pub const MAX_CLAUSES: usize = 32;

/// Analiza una consulta completa.
pub fn parse(input: &str) -> Result<Vec<Clause>, ParseError> {
    if input.len() > MAX_QUERY_LEN {
        return Err(ParseError(format!(
            "la consulta tiene {} caracteres y el máximo es {MAX_QUERY_LEN}",
            input.len()
        )));
    }
    let mut cursor = Cursor::new(input);
    let mut clauses = Vec::new();
    loop {
        cursor.skip_spaces();
        if cursor.at_end() {
            break;
        }
        if clauses.len() >= MAX_CLAUSES {
            return Err(ParseError(format!(
                "la consulta tiene más de {MAX_CLAUSES} términos"
            )));
        }
        clauses.push(cursor.term()?);
    }
    Ok(clauses)
}

/// Lector de caracteres con posición, para los mensajes de error.
struct Cursor<'a> {
    chars: Vec<char>,
    pos: usize,
    input: &'a str,
}

impl<'a> Cursor<'a> {
    fn new(input: &'a str) -> Self {
        Self {
            chars: input.chars().collect(),
            pos: 0,
            input,
        }
    }

    fn at_end(&self) -> bool {
        self.pos >= self.chars.len()
    }

    fn peek(&self) -> Option<char> {
        self.chars.get(self.pos).copied()
    }

    fn skip_spaces(&mut self) {
        while self.peek().is_some_and(char::is_whitespace) {
            self.pos += 1;
        }
    }

    fn error(&self, what: &str) -> ParseError {
        ParseError(format!(
            "{what} (posición {} de «{}»)",
            self.pos + 1,
            self.input.trim()
        ))
    }

    /// Un término: `[-]campo:valores`, `[-]"frase"` o `[-]palabra`.
    fn term(&mut self) -> Result<Clause, ParseError> {
        let negated = if self.peek() == Some('-') {
            self.pos += 1;
            true
        } else {
            false
        };
        if self.peek() == Some('"') {
            let text = self.quoted()?;
            return Ok(Clause::Word { text, negated });
        }
        if self.at_end() || self.peek().is_some_and(char::is_whitespace) {
            return Err(self.error("hay un «-» sin nada detrás"));
        }

        // ¿Es `campo:`? Se mira sin consumir: `http://x` no es un campo y debe
        // buscarse como palabra.
        let start = self.pos;
        let mut end = start;
        while end < self.chars.len()
            && (self.chars[end].is_alphanumeric() || self.chars[end] == '_')
        {
            end += 1;
        }
        // Una URL pegada tal cual (`http://…`) no es un campo: se busca entera.
        let looks_like_url = end + 2 < self.chars.len()
            && self.chars[end] == ':'
            && self.chars[end + 1] == '/'
            && self.chars[end + 2] == '/';
        if end < self.chars.len() && self.chars[end] == ':' && end > start && !looks_like_url {
            let name: String = self.chars[start..end].iter().collect();
            let lower = name.to_ascii_lowercase();
            self.pos = end + 1;
            return match lower.as_str() {
                "status" | "http_status" | "estado" => self.status(negated),
                "is" | "es" => self.state(negated),
                "resolved" | "resuelto" => self.resolved(negated),
                "id" => self.id(negated),
                _ => match Field::parse(&lower) {
                    Some(field) => self.field_term(field, negated),
                    None => Err(self.error(&format!(
                        "el campo «{name}» no existe; valen {}, status, is e id",
                        Field::ALL
                            .iter()
                            .map(|field| field.name())
                            .collect::<Vec<_>>()
                            .join(", ")
                    ))),
                },
            };
        }

        let text = self.bare(false)?;
        Ok(Clause::Word { text, negated })
    }

    /// Un texto entre comillas, con `\"` y `\\` como escapes.
    fn quoted(&mut self) -> Result<String, ParseError> {
        self.pos += 1; // la comilla de apertura
        let mut out = String::new();
        loop {
            match self.peek() {
                None => return Err(self.error("faltan las comillas de cierre")),
                Some('"') => {
                    self.pos += 1;
                    break;
                }
                Some('\\') => {
                    self.pos += 1;
                    match self.peek() {
                        Some(escaped @ ('"' | '\\')) => {
                            out.push(escaped);
                            self.pos += 1;
                        }
                        _ => out.push('\\'),
                    }
                }
                Some(other) => {
                    out.push(other);
                    self.pos += 1;
                }
            }
        }
        if out.trim().is_empty() {
            return Err(self.error("unas comillas vacías no filtran nada"));
        }
        Ok(out)
    }

    /// Un valor sin comillas: hasta el espacio, o hasta la coma si es una lista.
    fn bare(&mut self, in_list: bool) -> Result<String, ParseError> {
        let mut out = String::new();
        while let Some(character) = self.peek() {
            if character.is_whitespace() || (in_list && character == ',') {
                break;
            }
            out.push(character);
            self.pos += 1;
        }
        if out.is_empty() {
            return Err(self.error("falta el valor"));
        }
        Ok(out)
    }

    /// Una lista de valores separados por comas, cada uno con o sin comillas.
    fn values(&mut self) -> Result<Vec<String>, ParseError> {
        let mut values = Vec::new();
        loop {
            let value = if self.peek() == Some('"') {
                self.quoted()?
            } else {
                self.bare(true)?
            };
            values.push(value);
            if self.peek() == Some(',') {
                self.pos += 1;
                continue;
            }
            break;
        }
        Ok(values)
    }

    fn field_term(&mut self, field: Field, negated: bool) -> Result<Clause, ParseError> {
        let mut values = self.values()?;
        if field.uppercase() {
            for value in &mut values {
                *value = value.to_ascii_uppercase();
            }
        }
        if field == Field::Level {
            for value in &values {
                if value.contains('*') {
                    continue;
                }
                if !crate::store::LEVELS.contains(&value.as_str()) {
                    return Err(self.error(&format!(
                        "el nivel «{value}» no existe; valen DEBUG, INFO, WARN y ERROR"
                    )));
                }
            }
        }
        Ok(Clause::Term {
            field,
            values,
            negated,
        })
    }

    fn status(&mut self, negated: bool) -> Result<Clause, ParseError> {
        let values = self.values()?;
        let mut ranges = Vec::with_capacity(values.len());
        for value in values {
            ranges.push(status_range(&value).ok_or_else(|| {
                self.error(&format!(
                    "«{value}» no es un estado HTTP; valen 404, 5xx, >=500, <400 o 500..504"
                ))
            })?);
        }
        Ok(Clause::Status { ranges, negated })
    }

    fn state(&mut self, negated: bool) -> Result<Clause, ParseError> {
        let value = self.bare(false)?;
        let resolved = match value.to_ascii_lowercase().as_str() {
            "open" | "abierto" | "abiertos" | "pending" => false,
            "resolved" | "resuelto" | "resueltos" | "closed" => true,
            _ => {
                return Err(self.error(&format!(
                    "«is:{value}» no se entiende; valen is:open e is:resolved"
                )));
            }
        };
        Ok(Clause::Resolved(resolved != negated))
    }

    fn resolved(&mut self, negated: bool) -> Result<Clause, ParseError> {
        let value = self.bare(false)?;
        let resolved = match value.to_ascii_lowercase().as_str() {
            "true" | "1" | "yes" | "si" | "sí" => true,
            "false" | "0" | "no" => false,
            _ => {
                return Err(self.error(&format!(
                    "«resolved:{value}» no se entiende; valen true y false"
                )));
            }
        };
        Ok(Clause::Resolved(resolved != negated))
    }

    fn id(&mut self, negated: bool) -> Result<Clause, ParseError> {
        let value = self.bare(false)?;
        if negated {
            return Err(self.error("id: no se puede negar"));
        }
        value
            .parse()
            .map(Clause::Id)
            .map_err(|_| self.error(&format!("«{value}» no es un identificador numérico")))
    }
}

/// Interpreta un valor de `status:` como rango inclusivo.
fn status_range(value: &str) -> Option<(i64, i64)> {
    let value = value.trim();
    if let Some(rest) = value.strip_prefix(">=") {
        return Some((rest.parse().ok()?, 999));
    }
    if let Some(rest) = value.strip_prefix("<=") {
        return Some((0, rest.parse().ok()?));
    }
    if let Some(rest) = value.strip_prefix('>') {
        return Some((rest.parse::<i64>().ok()? + 1, 999));
    }
    if let Some(rest) = value.strip_prefix('<') {
        return Some((0, rest.parse::<i64>().ok()? - 1));
    }
    if let Some((from, to)) = value.split_once("..") {
        let (from, to): (i64, i64) = (from.parse().ok()?, to.parse().ok()?);
        return (from <= to).then_some((from, to));
    }
    let lower = value.to_ascii_lowercase();
    if lower.len() == 3 && lower.ends_with("xx") {
        let hundreds: i64 = lower[..1].parse().ok()?;
        if (1..=5).contains(&hundreds) {
            return Some((hundreds * 100, hundreds * 100 + 99));
        }
        return None;
    }
    let exact: i64 = value.parse().ok()?;
    (100..=999).contains(&exact).then_some((exact, exact))
}

/// Entrecomilla un valor si hace falta para que se vuelva a leer igual.
fn quote_if_needed(value: &str) -> String {
    let needs = value.is_empty()
        || value
            .chars()
            .any(|character| character.is_whitespace() || matches!(character, ',' | '"'))
        || value.starts_with('-');
    if !needs {
        return value.to_owned();
    }
    let mut out = String::with_capacity(value.len() + 2);
    out.push('"');
    for character in value.chars() {
        if matches!(character, '"' | '\\') {
            out.push('\\');
        }
        out.push(character);
    }
    out.push('"');
    out
}

fn format_range((from, to): (i64, i64)) -> String {
    if from == to {
        return from.to_string();
    }
    if from % 100 == 0 && to == from + 99 {
        return format!("{}xx", from / 100);
    }
    if to >= 999 {
        return format!(">={from}");
    }
    if from <= 0 {
        return format!("<={to}");
    }
    format!("{from}..{to}")
}

impl Clause {
    /// Texto canónico del término: volver a analizarlo da la misma cláusula.
    ///
    /// La consola lo usa para reconstruir la barra de búsqueda cuando se quita
    /// una píldora: borra la cláusula de la lista y une lo que queda.
    pub fn to_query(&self) -> String {
        let mut out = String::new();
        match self {
            Clause::Term {
                field,
                values,
                negated,
            } => {
                if *negated {
                    out.push('-');
                }
                let _ = write!(
                    out,
                    "{}:{}",
                    field.name(),
                    values
                        .iter()
                        .map(|value| quote_if_needed(value))
                        .collect::<Vec<_>>()
                        .join(",")
                );
            }
            Clause::Status { ranges, negated } => {
                if *negated {
                    out.push('-');
                }
                let _ = write!(
                    out,
                    "status:{}",
                    ranges
                        .iter()
                        .map(|range| format_range(*range))
                        .collect::<Vec<_>>()
                        .join(",")
                );
            }
            Clause::Resolved(true) => out.push_str("is:resolved"),
            Clause::Resolved(false) => out.push_str("is:open"),
            Clause::Id(id) => {
                let _ = write!(out, "id:{id}");
            }
            Clause::Word { text, negated } => {
                if *negated {
                    out.push('-');
                }
                // Una palabra que parece `campo:` o empieza por `-` tiene que
                // ir entre comillas para no cambiar de significado al releerla.
                let looks_like_field = text.split_once(':').is_some_and(|(name, _)| {
                    !name.is_empty() && name.chars().all(|c| c.is_alphanumeric() || c == '_')
                });
                if looks_like_field {
                    out.push_str(&quote_if_needed(&format!(" {text}")).replacen("\" ", "\"", 1));
                } else {
                    out.push_str(&quote_if_needed(text));
                }
            }
        }
        out
    }

    /// Representación JSON para la consola: qué es, qué texto lo reproduce y
    /// una etiqueta corta para la píldora.
    pub fn to_json(&self) -> Value {
        let (kind, field, negated, label) = match self {
            Clause::Term {
                field,
                values,
                negated,
            } => (
                "term",
                field.name(),
                *negated,
                format!("{}: {}", field.name(), values.join(" | ")),
            ),
            Clause::Status { ranges, negated } => (
                "status",
                "status",
                *negated,
                format!(
                    "status: {}",
                    ranges
                        .iter()
                        .map(|range| format_range(*range))
                        .collect::<Vec<_>>()
                        .join(" | ")
                ),
            ),
            Clause::Resolved(resolved) => (
                "state",
                "is",
                false,
                if *resolved {
                    "resueltos".to_owned()
                } else {
                    "abiertos".to_owned()
                },
            ),
            Clause::Id(id) => ("id", "id", false, format!("id: {id}")),
            Clause::Word { text, negated } => ("word", "", *negated, format!("«{text}»")),
        };
        Value::object(vec![
            ("kind", Value::Str(kind.to_owned())),
            ("field", Value::Str(field.to_owned())),
            ("negated", Value::Bool(negated)),
            ("label", Value::Str(label)),
            ("text", Value::Str(self.to_query())),
        ])
    }
}

/// Une varias cláusulas en una consulta.
pub fn to_query(clauses: &[Clause]) -> String {
    clauses
        .iter()
        .map(Clause::to_query)
        .collect::<Vec<_>>()
        .join(" ")
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]

    use super::*;

    fn term(field: Field, values: &[&str], negated: bool) -> Clause {
        Clause::Term {
            field,
            values: values.iter().map(|v| (*v).to_owned()).collect(),
            negated,
        }
    }

    #[test]
    fn una_consulta_vacia_no_tiene_clausulas() {
        assert!(parse("").unwrap().is_empty());
        assert!(parse("   \t ").unwrap().is_empty());
    }

    #[test]
    fn un_termino_por_campo_con_varios_valores_es_una_disyuncion() {
        let clauses = parse("level:error,warn source:api").unwrap();
        assert_eq!(
            clauses,
            vec![
                term(Field::Level, &["ERROR", "WARN"], false),
                term(Field::Source, &["api"], false),
            ]
        );
    }

    #[test]
    fn el_guion_niega_y_las_comillas_agrupan() {
        let clauses = parse(r#"-actor:"Juan Pérez" "tiempo agotado" -ruido"#).unwrap();
        assert_eq!(
            clauses,
            vec![
                term(Field::Actor, &["Juan Pérez"], true),
                Clause::Word {
                    text: "tiempo agotado".to_owned(),
                    negated: false
                },
                Clause::Word {
                    text: "ruido".to_owned(),
                    negated: true
                },
            ]
        );
    }

    #[test]
    fn los_alias_en_castellano_y_los_cortos_se_aceptan() {
        let clauses =
            parse("nivel:info fuente:api usuario:ana ruta:/x metodo:get corr:c1 msg:hola").unwrap();
        let fields: Vec<Field> = clauses
            .iter()
            .map(|clause| match clause {
                Clause::Term { field, .. } => *field,
                other => panic!("no es un término: {other:?}"),
            })
            .collect();
        assert_eq!(
            fields,
            vec![
                Field::Level,
                Field::Source,
                Field::Actor,
                Field::Path,
                Field::Method,
                Field::Correlation,
                Field::Message
            ]
        );
        // El método se normaliza a mayúsculas, como el nivel.
        assert_eq!(clauses[4], term(Field::Method, &["GET"], false));
    }

    #[test]
    fn el_estado_http_admite_todas_las_formas_documentadas() {
        let clauses = parse("status:404 status:5xx status:>=500 status:<400 status:500..504 status:>499 status:<=399").unwrap();
        let ranges: Vec<Vec<(i64, i64)>> = clauses
            .iter()
            .map(|clause| match clause {
                Clause::Status { ranges, .. } => ranges.clone(),
                other => panic!("no es un estado: {other:?}"),
            })
            .collect();
        assert_eq!(
            ranges,
            vec![
                vec![(404, 404)],
                vec![(500, 599)],
                vec![(500, 999)],
                vec![(0, 399)],
                vec![(500, 504)],
                vec![(500, 999)],
                vec![(0, 399)],
            ]
        );
        assert_eq!(
            parse("status:401,403").unwrap(),
            vec![Clause::Status {
                ranges: vec![(401, 401), (403, 403)],
                negated: false
            }]
        );
    }

    #[test]
    fn un_estado_que_no_lo_es_se_rechaza_con_explicacion() {
        let error = parse("status:muchos").unwrap_err();
        assert!(error.0.contains("no es un estado HTTP"), "{error}");
        assert!(parse("status:9xx").is_err());
        assert!(parse("status:600..500").is_err());
        assert!(parse("status:42").is_err());
    }

    #[test]
    fn is_y_resolved_dan_la_misma_clausula_y_la_negacion_la_invierte() {
        assert_eq!(parse("is:open").unwrap(), vec![Clause::Resolved(false)]);
        assert_eq!(parse("is:resolved").unwrap(), vec![Clause::Resolved(true)]);
        assert_eq!(parse("-is:open").unwrap(), vec![Clause::Resolved(true)]);
        assert_eq!(
            parse("resolved:true").unwrap(),
            vec![Clause::Resolved(true)]
        );
        assert_eq!(parse("resolved:0").unwrap(), vec![Clause::Resolved(false)]);
        assert!(parse("is:quizá").is_err());
    }

    #[test]
    fn el_identificador_es_numerico_y_no_se_niega() {
        assert_eq!(parse("id:42").unwrap(), vec![Clause::Id(42)]);
        assert!(parse("id:abc").is_err());
        assert!(parse("-id:42").is_err());
    }

    #[test]
    fn un_campo_desconocido_es_un_error_que_enumera_los_validos() {
        let error = parse("color:rojo").unwrap_err();
        assert!(error.0.contains("«color» no existe"), "{error}");
        assert!(error.0.contains("level, source, host"), "{error}");
    }

    #[test]
    fn una_url_no_se_confunde_con_un_campo() {
        // `http` no es un campo: se busca como palabra entera, con sus dos puntos.
        assert_eq!(
            parse("http://x/y").unwrap(),
            vec![Clause::Word {
                text: "http://x/y".to_owned(),
                negated: false
            }]
        );
    }

    #[test]
    fn un_nivel_inventado_se_rechaza_salvo_con_comodin() {
        assert!(parse("level:critical").is_err());
        assert_eq!(
            parse("level:err*").unwrap(),
            vec![term(Field::Level, &["ERR*"], false)]
        );
    }

    #[test]
    fn los_errores_de_forma_dicen_donde() {
        assert!(
            parse("\"sin cerrar")
                .unwrap_err()
                .0
                .contains("comillas de cierre")
        );
        assert!(parse("- suelto").unwrap_err().0.contains("«-» sin nada"));
        assert!(parse("source:").unwrap_err().0.contains("falta el valor"));
        assert!(parse("\"  \"").unwrap_err().0.contains("vacías"));
        let error = parse("level:ERROR fuente:").unwrap_err();
        assert!(error.0.contains("posición 20"), "{error}");
    }

    #[test]
    fn hay_un_tope_de_longitud_y_de_terminos() {
        let long = "a".repeat(MAX_QUERY_LEN + 1);
        assert!(parse(&long).unwrap_err().0.contains("caracteres"));
        let many = vec!["x"; MAX_CLAUSES + 1].join(" ");
        assert!(parse(&many).unwrap_err().0.contains("términos"));
    }

    /// El texto canónico tiene que volver a leerse igual: es lo que hace la
    /// consola al quitar una píldora.
    #[test]
    fn el_texto_canonico_se_vuelve_a_leer_igual() {
        for input in [
            "level:ERROR,WARN -source:security status:5xx,404 is:open id:7",
            r#"actor:"Juan Pérez" "tiempo agotado" -ruido path:/api/threads*"#,
            "status:>=500 status:<=399 status:500..504",
            r#""level:falso" "-guion" corr:"a,b""#,
            "http://x/y",
        ] {
            let first = parse(input).unwrap();
            let text = to_query(&first);
            let second = parse(&text).unwrap();
            assert_eq!(first, second, "«{input}» → «{text}»");
        }
    }

    #[test]
    fn el_json_de_una_clausula_lleva_etiqueta_y_texto() {
        let clause = &parse("-source:api,web").unwrap()[0];
        let json = clause.to_json();
        assert_eq!(json.get_str("kind"), Some("term"));
        assert_eq!(json.get_str("field"), Some("source"));
        assert_eq!(json.get("negated").and_then(Value::as_bool), Some(true));
        assert_eq!(json.get_str("label"), Some("source: api | web"));
        assert_eq!(json.get_str("text"), Some("-source:api,web"));
        assert_eq!(
            parse("is:open").unwrap()[0].to_json().get_str("label"),
            Some("abiertos")
        );
    }
}
