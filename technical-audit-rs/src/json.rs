//! JSON mínimo para el cable de ingesta y las respuestas de la API.
//!
//! # Por qué no `serde_json`
//!
//! Porque este módulo no puede descargar nada (véase `README.md`), y un parser de
//! JSON es de las pocas cosas que se puede escribir a mano sin perder
//! corrección: la gramática es pequeña, cerrada y tiene casos de prueba
//! publicados. Lo que **no** se puede escribir a mano con garantías es la
//! criptografía de contraseñas ni el manejo de memoria, y ahí este módulo usa
//! algoritmos estándar y una capa FFI ya probada.
//!
//! # Límites
//!
//! El parser es recursivo descendente y **limita la profundidad**. Sin ese límite
//! un cuerpo con diez mil corchetes abriría diez mil marcos de pila y tiraría el
//! proceso: un desbordamiento de pila no se puede capturar, así que no habría
//! forma de devolver un error. Con el límite, la entrada maliciosa produce un
//! `Err` y el servicio sigue en pie.
//!
//! Tampoco acepta números fuera de `f64` con precisión completa, ni duplica
//! claves: la última gana, que es lo que hace `serde_json` por defecto.

use std::fmt::Write as _;

/// Profundidad máxima de anidamiento aceptada.
///
/// La ingesta legítima es plana o casi; 32 niveles son margen de sobra y a la vez
/// un techo que no se alcanza por accidente.
const MAX_DEPTH: usize = 32;

/// Longitud máxima de un documento que se parsea.
///
/// El servidor ya corta el cuerpo antes, pero el parser no confía en eso: quien
/// llame a [`parse`] con un `String` gigante obtiene un error, no un consumo de
/// memoria sin límite.
const MAX_INPUT: usize = 1 << 20;

/// Un valor JSON.
#[derive(Debug, Clone, PartialEq)]
pub enum Value {
    /// Ausencia de valor.
    Null,
    /// Verdadero o falso.
    Bool(bool),
    /// Número. JSON no distingue enteros de reales; la distinción la hace quien
    /// lee, con [`Value::as_i64`] o [`Value::as_f64`].
    Number(f64),
    /// Cadena de texto, ya sin comillas ni escapes.
    Str(String),
    /// Lista ordenada de valores.
    Array(Vec<Value>),
    /// Objeto. Se guarda como lista ordenada: conservar el orden hace que
    /// serializar dos veces el mismo valor dé el mismo texto, y eso se puede
    /// comprobar en un test.
    Object(Vec<(String, Value)>),
}

impl Value {
    /// Un entero como valor JSON.
    ///
    /// `Value::Number` es un `f64`: las marcas de tiempo y los recuentos del
    /// módulo son del orden de 1,7e9 y caben en los 53 bits de mantisa de sobra.
    pub fn int(value: i64) -> Value {
        #[allow(clippy::cast_precision_loss)]
        let converted = value as f64;
        Value::Number(converted)
    }

    /// Un recuento como valor JSON.
    pub fn count(value: usize) -> Value {
        Value::int(i64::try_from(value).unwrap_or(0))
    }

    /// El valor como texto, si lo es.
    pub fn as_str(&self) -> Option<&str> {
        match self {
            Value::Str(s) => Some(s),
            _ => None,
        }
    }

    /// El valor como entero, si es un número sin parte fraccionaria.
    ///
    /// Se rechaza el que tiene decimales en vez de truncarlo: un `http_status`
    /// de `200.5` es un dato corrupto y silenciarlo sería esconder el problema.
    pub fn as_i64(&self) -> Option<i64> {
        match self {
            // El `if` ya garantiza que es finito y sin parte fraccionaria. El
            // único caso que quedaría fuera es un valor mayor que `i64::MAX`,
            // y ese se rechaza en vez de devolver un entero recortado.
            Value::Number(n) if n.fract() == 0.0 && n.is_finite() && n.abs() < 9.22e18 => {
                // Acotado por el `if`: por debajo de 9,22e18 cabe en `i64`.
                #[allow(clippy::cast_possible_truncation)]
                Some(*n as i64)
            }
            _ => None,
        }
    }

    /// El valor como real, si es un número finito.
    pub fn as_f64(&self) -> Option<f64> {
        match self {
            Value::Number(n) if n.is_finite() => Some(*n),
            _ => None,
        }
    }

    /// El valor como booleano, si lo es.
    pub fn as_bool(&self) -> Option<bool> {
        match self {
            Value::Bool(b) => Some(*b),
            _ => None,
        }
    }

    /// El campo de un objeto, si este valor es un objeto y lo tiene.
    pub fn get(&self, key: &str) -> Option<&Value> {
        match self {
            Value::Object(fields) => fields.iter().find(|(k, _)| k == key).map(|(_, v)| v),
            _ => None,
        }
    }

    /// El campo como texto, si existe y es texto.
    pub fn get_str(&self, key: &str) -> Option<&str> {
        self.get(key)?.as_str()
    }

    /// El campo como entero, si existe y es entero.
    pub fn get_i64(&self, key: &str) -> Option<i64> {
        self.get(key)?.as_i64()
    }

    /// Los elementos, si este valor es un array.
    pub fn as_array(&self) -> Option<&[Value]> {
        match self {
            Value::Array(items) => Some(items),
            _ => None,
        }
    }

    /// Construye un objeto a partir de pares, en orden.
    pub fn object(fields: Vec<(&str, Value)>) -> Value {
        Value::Object(fields.into_iter().map(|(k, v)| (k.to_owned(), v)).collect())
    }

    /// Serializa el valor.
    ///
    /// Las cadenas se escapan siempre con las reglas de la RFC 8259: comilla,
    /// barra invertida, caracteres de control y los cinco escapes con nombre. El
    /// resto del rango de control sale como `\u00XX`, que es obligatorio.
    pub fn to_json(&self) -> String {
        let mut out = String::new();
        self.write(&mut out);
        out
    }

    fn write(&self, out: &mut String) {
        match self {
            Value::Null => out.push_str("null"),
            Value::Bool(true) => out.push_str("true"),
            Value::Bool(false) => out.push_str("false"),
            // Un entero se escribe sin decimales: `200`, no `200.0`. Quien lee
            // esto espera un estado HTTP, no un real.
            Value::Number(n) if n.fract() == 0.0 && n.abs() < 1e15 => {
                // Acotado por el `if`: por debajo de 1e15 cabe en `i64` de sobra.
                #[allow(clippy::cast_possible_truncation)]
                let _ = write!(out, "{}", *n as i64);
            }
            Value::Number(n) => {
                let _ = write!(out, "{n}");
            }
            Value::Str(s) => write_string(out, s),
            Value::Array(items) => {
                out.push('[');
                for (index, item) in items.iter().enumerate() {
                    if index > 0 {
                        out.push(',');
                    }
                    item.write(out);
                }
                out.push(']');
            }
            Value::Object(fields) => {
                out.push('{');
                for (index, (key, value)) in fields.iter().enumerate() {
                    if index > 0 {
                        out.push(',');
                    }
                    write_string(out, key);
                    out.push(':');
                    value.write(out);
                }
                out.push('}');
            }
        }
    }
}

fn write_string(out: &mut String, text: &str) {
    out.push('"');
    for character in text.chars() {
        match character {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            '\u{08}' => out.push_str("\\b"),
            '\u{0c}' => out.push_str("\\f"),
            // El resto del bloque de control no tiene escape con nombre y la RFC
            // obliga a representarlo. Salirlo en crudo produciría un documento
            // inválido que ningún cliente aceptaría.
            other if (other as u32) < 0x20 => {
                let _ = write!(out, "\\u{:04x}", other as u32);
            }
            other => out.push(other),
        }
    }
    out.push('"');
}

/// Error de análisis: qué ha fallado y en qué byte.
#[derive(Debug, PartialEq, Eq)]
pub struct ParseError {
    /// Qué ha fallado, en palabras.
    pub message: String,
    /// Byte del documento donde se ha detectado.
    pub offset: usize,
}

impl std::fmt::Display for ParseError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{} (byte {})", self.message, self.offset)
    }
}

impl std::error::Error for ParseError {}

fn error(message: &str, offset: usize) -> ParseError {
    ParseError {
        message: message.to_owned(),
        offset,
    }
}

/// Analiza un documento JSON.
///
/// Rechaza lo que va detrás del valor de más alto nivel: `{"a":1} basura` no es
/// un documento, y aceptarlo dejaría entrar cuerpos mal formados que luego
/// fallarían de formas menos explicables.
pub fn parse(input: &str) -> Result<Value, ParseError> {
    if input.len() > MAX_INPUT {
        return Err(error("el documento supera el tamaño máximo", 0));
    }
    let bytes = input.as_bytes();
    let mut cursor = Parser { bytes, offset: 0 };
    cursor.skip_whitespace();
    let value = cursor.value(0)?;
    cursor.skip_whitespace();
    if cursor.offset != bytes.len() {
        return Err(error("hay datos después del valor", cursor.offset));
    }
    Ok(value)
}

struct Parser<'a> {
    bytes: &'a [u8],
    offset: usize,
}

impl Parser<'_> {
    fn peek(&self) -> Option<u8> {
        self.bytes.get(self.offset).copied()
    }

    fn skip_whitespace(&mut self) {
        while matches!(self.peek(), Some(b' ' | b'\t' | b'\n' | b'\r')) {
            self.offset += 1;
        }
    }

    fn literal(&mut self, expected: &str, value: Value) -> Result<Value, ParseError> {
        if self.bytes[self.offset..].starts_with(expected.as_bytes()) {
            self.offset += expected.len();
            Ok(value)
        } else {
            Err(error("se esperaba un literal", self.offset))
        }
    }

    fn value(&mut self, depth: usize) -> Result<Value, ParseError> {
        if depth >= MAX_DEPTH {
            return Err(error("el documento anida demasiado", self.offset));
        }
        self.skip_whitespace();
        match self.peek() {
            None => Err(error("el documento se corta", self.offset)),
            Some(b'{') => self.object(depth),
            Some(b'[') => self.array(depth),
            Some(b'"') => Ok(Value::Str(self.string()?)),
            Some(b't') => self.literal("true", Value::Bool(true)),
            Some(b'f') => self.literal("false", Value::Bool(false)),
            Some(b'n') => self.literal("null", Value::Null),
            Some(byte) if byte == b'-' || byte.is_ascii_digit() => self.number(),
            Some(_) => Err(error(
                "carácter donde debería empezar un valor",
                self.offset,
            )),
        }
    }

    fn object(&mut self, depth: usize) -> Result<Value, ParseError> {
        self.offset += 1; // '{'
        let mut fields = Vec::new();
        self.skip_whitespace();
        if self.peek() == Some(b'}') {
            self.offset += 1;
            return Ok(Value::Object(fields));
        }
        loop {
            self.skip_whitespace();
            if self.peek() != Some(b'"') {
                return Err(error("se esperaba el nombre de un campo", self.offset));
            }
            let key = self.string()?;
            self.skip_whitespace();
            if self.peek() != Some(b':') {
                return Err(error(
                    "faltan los dos puntos después del campo",
                    self.offset,
                ));
            }
            self.offset += 1;
            let value = self.value(depth + 1)?;
            // Clave duplicada: gana la última. Es el comportamiento habitual y
            // rechazar el documento sería más estricto de lo que pide la RFC.
            if let Some(existing) = fields.iter_mut().find(|(k, _)| k == &key) {
                existing.1 = value;
            } else {
                fields.push((key, value));
            }
            self.skip_whitespace();
            match self.peek() {
                Some(b',') => self.offset += 1,
                Some(b'}') => {
                    self.offset += 1;
                    return Ok(Value::Object(fields));
                }
                _ => return Err(error("falta una coma o el cierre del objeto", self.offset)),
            }
        }
    }

    fn array(&mut self, depth: usize) -> Result<Value, ParseError> {
        self.offset += 1; // '['
        let mut items = Vec::new();
        self.skip_whitespace();
        if self.peek() == Some(b']') {
            self.offset += 1;
            return Ok(Value::Array(items));
        }
        loop {
            items.push(self.value(depth + 1)?);
            self.skip_whitespace();
            match self.peek() {
                Some(b',') => self.offset += 1,
                Some(b']') => {
                    self.offset += 1;
                    return Ok(Value::Array(items));
                }
                _ => return Err(error("falta una coma o el cierre del array", self.offset)),
            }
        }
    }

    fn string(&mut self) -> Result<String, ParseError> {
        self.offset += 1; // '"' inicial
        let mut out = String::new();
        loop {
            let byte = self
                .peek()
                .ok_or_else(|| error("la cadena no se cierra", self.offset))?;
            match byte {
                b'"' => {
                    self.offset += 1;
                    return Ok(out);
                }
                b'\\' => {
                    self.offset += 1;
                    let escape = self
                        .peek()
                        .ok_or_else(|| error("el escape se corta", self.offset))?;
                    self.offset += 1;
                    match escape {
                        b'"' => out.push('"'),
                        b'\\' => out.push('\\'),
                        b'/' => out.push('/'),
                        b'n' => out.push('\n'),
                        b'r' => out.push('\r'),
                        b't' => out.push('\t'),
                        b'b' => out.push('\u{08}'),
                        b'f' => out.push('\u{0c}'),
                        b'u' => out.push(self.unicode_escape()?),
                        _ => return Err(error("escape desconocido", self.offset - 1)),
                    }
                }
                // Los caracteres de control en crudo están prohibidos en una
                // cadena JSON. Aceptarlos dejaría pasar documentos que otros
                // parsers rechazan, y el resultado dependería del cliente.
                byte if byte < 0x20 => {
                    return Err(error("carácter de control sin escapar", self.offset));
                }
                _ => {
                    // Se copia el carácter completo, no el byte: cortar un UTF-8
                    // multibyte a la mitad produciría texto inválido.
                    let rest = std::str::from_utf8(&self.bytes[self.offset..])
                        .map_err(|_| error("texto que no es UTF-8 válido", self.offset))?;
                    let character = rest
                        .chars()
                        .next()
                        .ok_or_else(|| error("la cadena se corta", self.offset))?;
                    out.push(character);
                    self.offset += character.len_utf8();
                }
            }
        }
    }

    fn unicode_escape(&mut self) -> Result<char, ParseError> {
        let start = self.offset;
        if self.offset + 4 > self.bytes.len() {
            return Err(error("el escape \\u se corta", start));
        }
        let digits = std::str::from_utf8(&self.bytes[start..start + 4])
            .map_err(|_| error("escape \\u no válido", start))?;
        let code = u32::from_str_radix(digits, 16)
            .map_err(|_| error("escape \\u no hexadecimal", start))?;
        self.offset += 4;

        // Los caracteres fuera del plano básico llegan como par sustituto: dos
        // escapes \u seguidos. Reconstruirlos es obligatorio para que un emoji o
        // un ideograma viajen intactos.
        if (0xD800..0xDC00).contains(&code) {
            if self.bytes.get(self.offset) == Some(&b'\\')
                && self.bytes.get(self.offset + 1) == Some(&b'u')
            {
                self.offset += 2;
                let low_start = self.offset;
                if self.offset + 4 > self.bytes.len() {
                    return Err(error("el par sustituto se corta", low_start));
                }
                let low_digits = std::str::from_utf8(&self.bytes[low_start..low_start + 4])
                    .map_err(|_| error("par sustituto no válido", low_start))?;
                let low = u32::from_str_radix(low_digits, 16)
                    .map_err(|_| error("par sustituto no hexadecimal", low_start))?;
                if !(0xDC00..0xE000).contains(&low) {
                    return Err(error("falta el segundo elemento del par", low_start));
                }
                self.offset += 4;
                let combined = 0x10000 + ((code - 0xD800) << 10) + (low - 0xDC00);
                return char::from_u32(combined)
                    .ok_or_else(|| error("punto de código fuera de rango", low_start));
            }
            return Err(error("par sustituto sin pareja", start));
        }
        if (0xDC00..0xE000).contains(&code) {
            return Err(error("segundo elemento de par sustituto suelto", start));
        }
        char::from_u32(code).ok_or_else(|| error("punto de código fuera de rango", start))
    }

    fn number(&mut self) -> Result<Value, ParseError> {
        let start = self.offset;
        if self.peek() == Some(b'-') {
            self.offset += 1;
        }
        // La parte entera no puede empezar por cero seguido de dígitos: `01` no
        // es un número JSON, y aceptarlo daría lugar a dos lecturas distintas
        // según el cliente.
        match self.peek() {
            Some(b'0') => {
                self.offset += 1;
                if matches!(self.peek(), Some(b) if b.is_ascii_digit()) {
                    return Err(error("el número tiene un cero a la izquierda", start));
                }
            }
            Some(b) if b.is_ascii_digit() => {
                while matches!(self.peek(), Some(b) if b.is_ascii_digit()) {
                    self.offset += 1;
                }
            }
            _ => return Err(error("el número no tiene parte entera", start)),
        }
        if self.peek() == Some(b'.') {
            self.offset += 1;
            let digits_start = self.offset;
            while matches!(self.peek(), Some(b) if b.is_ascii_digit()) {
                self.offset += 1;
            }
            if self.offset == digits_start {
                return Err(error("el número no tiene decimales tras el punto", start));
            }
        }
        if matches!(self.peek(), Some(b'e' | b'E')) {
            self.offset += 1;
            if matches!(self.peek(), Some(b'+' | b'-')) {
                self.offset += 1;
            }
            let digits_start = self.offset;
            while matches!(self.peek(), Some(b) if b.is_ascii_digit()) {
                self.offset += 1;
            }
            if self.offset == digits_start {
                return Err(error("el exponente no tiene dígitos", start));
            }
        }
        let text = std::str::from_utf8(&self.bytes[start..self.offset])
            .map_err(|_| error("el número no es texto válido", start))?;
        let value: f64 = text
            .parse()
            .map_err(|_| error("el número está fuera de rango", start))?;
        Ok(Value::Number(value))
    }
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used, clippy::float_cmp)]

    use super::*;

    #[test]
    fn analiza_los_tipos_basicos() {
        assert_eq!(parse("null").unwrap(), Value::Null);
        assert_eq!(parse("true").unwrap(), Value::Bool(true));
        assert_eq!(parse("false").unwrap(), Value::Bool(false));
        assert_eq!(parse("42").unwrap(), Value::Number(42.0));
        assert_eq!(parse("-3.5").unwrap(), Value::Number(-3.5));
        assert_eq!(parse("1e3").unwrap(), Value::Number(1000.0));
        assert_eq!(parse("\"hola\"").unwrap(), Value::Str("hola".to_owned()));
    }

    #[test]
    fn analiza_un_objeto_plano_como_los_que_llegan_por_ingesta() {
        let value =
            parse(r#"{"level":"ERROR","http_status":500,"resolved":false,"detail":null}"#).unwrap();
        assert_eq!(value.get_str("level"), Some("ERROR"));
        assert_eq!(value.get_i64("http_status"), Some(500));
        assert_eq!(value.get("resolved").and_then(Value::as_bool), Some(false));
        assert_eq!(value.get("detail"), Some(&Value::Null));
        assert_eq!(value.get("no_existe"), None);
    }

    #[test]
    fn los_espacios_entre_elementos_no_importan() {
        assert_eq!(
            parse(" { \"a\" : [ 1 , 2 ] , \"b\" : { } } ").unwrap(),
            Value::object(vec![
                (
                    "a",
                    Value::Array(vec![Value::Number(1.0), Value::Number(2.0)])
                ),
                ("b", Value::Object(Vec::new())),
            ])
        );
    }

    #[test]
    fn el_texto_con_acentos_y_emojis_va_y_vuelve() {
        let original = "Registros del sistema ⚠️";
        let json = Value::Str(original.to_owned()).to_json();
        assert_eq!(parse(&json).unwrap().as_str(), Some(original));
    }

    /// El par sustituto es el caso fácil de romper: un emoji llega como dos
    /// escapes `\u`, y reconstruirlo mal devuelve un carácter inválido.
    #[test]
    fn reconstruye_un_par_sustituto() {
        assert_eq!(parse(r#""\ud83d\ude00""#).unwrap().as_str(), Some("😀"));
    }

    #[test]
    fn un_par_sustituto_a_mitad_es_un_error_y_no_un_caracter_raro() {
        assert!(parse(r#""\ud83d""#).is_err());
        assert!(parse(r#""\ude00""#).is_err());
    }

    #[test]
    fn los_escapes_con_nombre_se_descodifican() {
        assert_eq!(
            parse(r#""a\nb\tc\"d\\e\/f""#).unwrap().as_str(),
            Some("a\nb\tc\"d\\e/f")
        );
    }

    /// Serializar y volver a analizar tiene que devolver lo mismo. Es la
    /// propiedad que garantiza que lo que el módulo escribe se puede leer.
    #[test]
    fn serializar_y_reanalizar_es_idempotente() {
        let value = Value::object(vec![
            ("nivel", Value::Str("ERROR".to_owned())),
            ("estado", Value::Number(500.0)),
            ("abierto", Value::Bool(true)),
            ("detalle", Value::Null),
            (
                "etiquetas",
                Value::Array(vec![Value::Str("a\nb".to_owned())]),
            ),
        ]);
        let text = value.to_json();
        assert_eq!(parse(&text).unwrap(), value);
        assert_eq!(
            text,
            r#"{"nivel":"ERROR","estado":500,"abierto":true,"detalle":null,"etiquetas":["a\nb"]}"#
        );
    }

    #[test]
    fn los_caracteres_de_control_se_escapan_al_serializar() {
        let text = Value::Str("a\u{01}b".to_owned()).to_json();
        assert_eq!(text, r#""a\u0001b""#);
        assert_eq!(parse(&text).unwrap().as_str(), Some("a\u{01}b"));
    }

    /// La entrada maliciosa tiene que producir un error, no un cuelgue ni una
    /// caída. Estos son los casos que un parser permisivo deja pasar.
    #[test]
    fn rechaza_los_documentos_mal_formados() {
        for bad in [
            "",
            "   ",
            "{",
            "[]]",
            "{,}",
            r#"{"a"}"#,
            r#"{"a":}"#,
            r#"{"a":1,}"#,
            "[1,]",
            "tru",
            "nul",
            "01",
            "1.",
            "1e",
            "-",
            "\"sin cerrar",
            "\"\\q\"",
            "\"\n\"",
            "{\"a\":1} basura",
            "[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[1]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]]",
        ] {
            assert!(parse(bad).is_err(), "debería rechazar: {bad:?}");
        }
    }

    /// El límite de profundidad es la defensa contra el desbordamiento de pila,
    /// que es lo único que aquí no se puede capturar.
    #[test]
    fn el_anidamiento_excesivo_se_rechaza_en_vez_de_desbordar_la_pila() {
        let profundo = "[".repeat(MAX_DEPTH * 2) + &"]".repeat(MAX_DEPTH * 2);
        assert!(parse(&profundo).is_err());

        let justo = "[".repeat(MAX_DEPTH - 1) + &"]".repeat(MAX_DEPTH - 1);
        assert!(parse(&justo).is_ok(), "dentro del límite debe aceptarse");
    }

    /// Un entero se escribe sin decimales. Un cliente que espere `200` y reciba
    /// `200.0` puede fallar al compararlo con un número entero.
    #[test]
    fn los_enteros_se_escriben_sin_parte_decimal() {
        assert_eq!(Value::Number(200.0).to_json(), "200");
        assert_eq!(Value::Number(-7.0).to_json(), "-7");
        assert_eq!(Value::Number(2.5).to_json(), "2.5");
    }

    /// `as_i64` rechaza los decimales en vez de truncarlos: truncar `200.5` a 200
    /// convertiría un dato corrupto en un estado HTTP plausible.
    #[test]
    fn un_numero_con_decimales_no_se_lee_como_entero() {
        assert_eq!(Value::Number(200.5).as_i64(), None);
        assert_eq!(Value::Number(200.0).as_i64(), Some(200));
        assert_eq!(Value::Number(f64::NAN).as_i64(), None);
        assert_eq!(Value::Number(f64::INFINITY).as_f64(), None);
    }

    /// Con claves duplicadas gana la última. Es una decisión, y está probada para
    /// que nadie la cambie por accidente.
    #[test]
    fn con_claves_duplicadas_gana_la_ultima() {
        assert_eq!(parse(r#"{"a":1,"a":2}"#).unwrap().get_i64("a"), Some(2));
    }
}
