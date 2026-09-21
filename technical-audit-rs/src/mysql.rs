//! Cliente del protocolo MySQL, sin dependencias.
//!
//! # Por qué está escrito a mano
//!
//! El módulo no descarga crates: se compila con la red cortada y su superficie de
//! suministro es cero. Un backend MySQL no puede ser la excepción, así que esto
//! es el protocolo escrito sobre `std::net::TcpStream`. Es mucho código para lo
//! que parece «conectarse a una base de datos», y conviene decirlo: **la razón de
//! que el backend MySQL sea opcional y SQLite el predeterminado es exactamente
//! esta**. SQLite llega como biblioteca del sistema por FFI, probada por otros
//! durante veinte años; un cliente de protocolo escrito aquí lo mantiene quien
//! mantiene esto.
//!
//! # Qué cubre
//!
//! El **protocolo de texto** (COM_QUERY): suficiente para todo lo que hace el
//! almacén, que son consultas y escrituras con parámetros interpolados de forma
//! segura por este módulo. No cubre el protocolo binario de sentencias preparadas,
//! ni SSL, ni compresión, ni cambios de plugin de autenticación a mitad de sesión.
//!
//! # Autenticación
//!
//! Solo `mysql_native_password`, que es lo que usan MariaDB y MySQL hasta 5.7 y lo
//! único que aceptan muchos despliegues por compatibilidad. MySQL 8 pide
//! `caching_sha2_password` por defecto; ahí la conexión falla con un error que lo
//! dice, en vez de intentarlo a medias. Cambiar el plugin exige `ALTER USER`, y es
//! una decisión de quien despliega, no de este código.
//!
//! # Verificación
//!
//! Las piezas que dependen de la especificación —tramas, enteros de longitud
//! codificada, el cálculo de la autenticación, el análisis del saludo— tienen
//! pruebas de respuesta conocida con vectores calculados de forma independiente.
//! El recorrido completo contra un servidor real no se puede ejecutar en cualquier
//! entorno: véase `README.md`.

use std::io::{Read, Write};
use std::net::TcpStream;
use std::time::Duration;

use crate::Error;
use crate::crypto::{SHA1_LEN, sha1};

/// Comando de consulta del protocolo de texto.
const COM_QUERY: u8 = 0x03;

/// Tamaño máximo de paquete que se declara. El protocolo permite hasta 16 MB;
/// declarar de más no cuesta nada y evita un error al insertar un detalle largo.
const MAX_PACKET: u32 = 16 * 1024 * 1024 - 1;

/// Juego de caracteres UTF-8 (`utf8mb4` en MySQL, número 255).
const CHARSET_UTF8MB4: u8 = 255;

// Banderas de capacidad. Solo las que este cliente declara entender; el resto se
// negocian a cero y el servidor se adapta.
const CLIENT_LONG_PASSWORD: u32 = 0x0000_0001;
const CLIENT_CONNECT_WITH_DB: u32 = 0x0000_0008;
const CLIENT_PROTOCOL_41: u32 = 0x0000_0200;
const CLIENT_SECURE_CONNECTION: u32 = 0x0000_8000;
const CLIENT_PLUGIN_AUTH: u32 = 0x0008_0000;

/// El plugin de autenticación que este cliente sabe responder.
const NATIVE_PASSWORD: &str = "mysql_native_password";

/// Bytes que ocupa el resumen en la respuesta de autenticación: los de SHA-1.
const SCRAMBLE_LEN: u8 = 20;
const _: () = assert!(
    SCRAMBLE_LEN as usize == crate::crypto::SHA1_LEN,
    "el byte de longitud del resumen tiene que seguir midiendo lo que SHA-1"
);

// La cabecera de una trama lleva la longitud en tres bytes; si un día se tocara
// este límite sin tocar la cabecera, el fallo sería una trama corrupta en vez de
// un error de compilación.
const _: () = assert!(
    MAX_PACKET < 1 << 24,
    "el protocolo no pasa de 24 bits de longitud"
);

/// Tiempo de espera por defecto de cada operación de red.
const DEFAULT_TIMEOUT: Duration = Duration::from_secs(10);

/// Una fila como texto.
///
/// El protocolo de texto devuelve todo como cadena o como NULL; convertir a
/// números es tarea de quien lee, que sabe qué columna está mirando.
pub type Row = Vec<Option<String>>;

/// El resultado de una consulta.
#[derive(Debug, Clone, Default)]
pub struct ResultSet {
    /// Nombres de las columnas, en el orden en que vienen.
    pub columns: Vec<String>,
    /// Las filas.
    pub rows: Vec<Row>,
}

impl ResultSet {
    /// Primera fila, si la hay.
    #[must_use]
    pub fn first(&self) -> Option<&Row> {
        self.rows.first()
    }

    /// Valor de una columna por nombre en la primera fila.
    #[must_use]
    pub fn first_value(&self, column: &str) -> Option<&str> {
        let index = self.columns.iter().position(|name| name == column)?;
        self.rows.first()?.get(index)?.as_deref()
    }
}

/// Una conexión abierta con un servidor MySQL.
#[derive(Debug)]
pub struct Conn {
    stream: TcpStream,
    sequence: u8,
    /// `NO_BACKSLASH_ESCAPES` del servidor, preguntado la primera vez que hace
    /// falta. `None` mientras no se haya preguntado.
    sql_mode: Option<bool>,
}

impl Conn {
    /// Abre la conexión y se autentica.
    ///
    /// # Errores
    ///
    /// Si no hay servidor, si el saludo no es el esperado, si el servidor pide un
    /// plugin de autenticación que este cliente no sabe responder, o si rechaza las
    /// credenciales.
    pub fn connect(
        host: &str,
        port: u16,
        username: &str,
        password: &str,
        database: Option<&str>,
    ) -> Result<Self, Error> {
        let address = format!("{host}:{port}");
        let stream = TcpStream::connect(&address).map_err(|error| {
            Error::Mysql(format!("no hay servidor MySQL en {address}: {error}"))
        })?;
        stream
            .set_read_timeout(Some(DEFAULT_TIMEOUT))
            .and_then(|()| stream.set_write_timeout(Some(DEFAULT_TIMEOUT)))
            .map_err(|error| {
                Error::Mysql(format!("no se pudo fijar el tiempo de espera: {error}"))
            })?;

        let mut conn = Self {
            stream,
            sequence: 0,
            sql_mode: None,
        };
        let handshake = conn.read_packet()?;
        let greeting = Handshake::parse(&handshake)?;

        if greeting.plugin != NATIVE_PASSWORD {
            return Err(Error::Mysql(format!(
                "el servidor pide «{}» y este cliente solo sabe responder «{NATIVE_PASSWORD}»",
                greeting.plugin
            )));
        }

        // La numeración no se reinicia: la respuesta de autenticación continúa la
        // del saludo del servidor. Si el saludo venía con secuencia 0, esta va con
        // 1; enviar 0 hace que el servidor cierre con «Expected seq(1) got seq(0)».
        let sequence = conn.sequence.wrapping_add(1);
        conn.write_packet(
            sequence,
            &auth_response(username, password, database, &greeting),
        )?;
        let reply = conn.read_packet()?;
        check_reply(&reply).map_err(|error| {
            Error::Mysql(format!("autenticación rechazada por {address}: {error}"))
        })?;
        Ok(conn)
    }

    /// Ejecuta una consulta y devuelve su resultado.
    ///
    /// # Errores
    ///
    /// Si el servidor contesta con un error, si la conexión se corta o si la
    /// respuesta no se puede leer.
    pub fn query(&mut self, sql: &str) -> Result<ResultSet, Error> {
        Ok(match self.command(sql)? {
            Reply::Rows(result) => result,
            // Un `SELECT` siempre trae filas; si el servidor contesta con un
            // paquete OK, el resultado vacío es la respuesta correcta.
            Reply::Done(_) => ResultSet::default(),
        })
    }

    /// Ejecuta una escritura y devuelve cuántas filas afectó.
    ///
    /// # Errores
    ///
    /// Los mismos que [`Conn::query`].
    pub fn execute(&mut self, sql: &str) -> Result<u64, Error> {
        Ok(match self.command(sql)? {
            Reply::Done(affected) => affected,
            Reply::Rows(result) => u64::try_from(result.rows.len()).unwrap_or(u64::MAX),
        })
    }

    /// Consulta con parámetros.
    ///
    /// El protocolo de texto no liga parámetros: los valores se interpolan en la
    /// sentencia. Lo hace este método y no quien llama para que el escapado sea
    /// siempre el mismo; véase [`interpolate`].
    ///
    /// # Errores
    ///
    /// Si no cuadran marcadores y parámetros, o lo que devuelva el servidor.
    pub fn query_params(&mut self, sql: &str, params: &[Value]) -> Result<ResultSet, Error> {
        let escapes = self.no_backslash_escapes()?;
        let statement = interpolate(sql, params, escapes)?;
        self.query(&statement)
    }

    /// Escritura con parámetros: lo mismo que [`Conn::query_params`] devolviendo
    /// el recuento de filas afectadas.
    ///
    /// # Errores
    ///
    /// Si no cuadran marcadores y parámetros, o lo que devuelva el servidor.
    pub fn execute_params(&mut self, sql: &str, params: &[Value]) -> Result<u64, Error> {
        let escapes = self.no_backslash_escapes()?;
        let statement = interpolate(sql, params, escapes)?;
        self.execute(&statement)
    }

    /// Averigua si el servidor trata la barra invertida como carácter corriente
    /// (`NO_BACKSLASH_ESCAPES`) y lo recuerda para no volver a preguntar.
    ///
    /// Se pregunta aquí y no al conectar porque la mayoría de las conexiones no
    /// interpolan nada, y añadir un viaje de ida y vuelta a cada apertura para
    /// ahorrar uno eventual es un mal cambio.
    fn no_backslash_escapes(&mut self) -> Result<bool, Error> {
        if let Some(known) = self.sql_mode {
            return Ok(known);
        }
        let result = self.query("SELECT @@sql_mode AS modo")?;
        let mode = result.first_value("modo").unwrap_or_default();
        let value = mode
            .split(',')
            .any(|part| part.trim().eq_ignore_ascii_case("NO_BACKSLASH_ESCAPES"));
        self.sql_mode = Some(value);
        Ok(value)
    }

    /// Envía una sentencia y lee la respuesta completa.
    fn command(&mut self, sql: &str) -> Result<Reply, Error> {
        self.sequence = 0;
        let mut payload = Vec::with_capacity(sql.len() + 1);
        payload.push(COM_QUERY);
        payload.extend_from_slice(sql.as_bytes());
        self.write_packet(0, &payload)?;

        let first = self.read_packet()?;
        if first.first() == Some(&0xff) {
            return Err(Error::Mysql(describe_error(&first)));
        }
        if first.first() == Some(&0x00) {
            // Una escritura: no hay filas, solo el recuento de afectadas.
            return Ok(Reply::Done(affected_rows(&first)));
        }
        // Cualquier otro primer byte es el número de columnas. No se puede pasar
        // por `check_reply`: un `SELECT` de una sola columna empieza por 0x01, que
        // no es ni un paquete OK ni un paquete de error, y tratarlo como
        // desconocido haría fallar la consulta más sencilla que existe.
        let column_count = usize::try_from(read_lenenc_int(&first, &mut 0).ok_or_else(|| {
            Error::Mysql("la respuesta no traía el número de columnas".to_owned())
        })?)
        .map_err(|_| {
            Error::Mysql("el servidor anunció más columnas de las que caben".to_owned())
        })?;

        let mut columns = Vec::with_capacity(column_count);
        for _ in 0..column_count {
            let definition = self.read_packet()?;
            columns.push(column_name(&definition));
        }
        self.skip_eof()?;

        let mut rows = Vec::new();
        loop {
            let packet = self.read_packet()?;
            match packet.first() {
                Some(&0xfe) if packet.len() < 9 => break, // EOF de fin de filas
                Some(0xff) => return Err(Error::Mysql(describe_error(&packet))),
                _ => rows.push(read_row(&packet, column_count)?),
            }
        }
        Ok(Reply::Rows(ResultSet { columns, rows }))
    }

    /// Cierra la conexión. Un fallo aquí no importa: el servidor la cierra igual.
    pub fn close(mut self) {
        let _ = self.write_packet(0, &[0x01]);
    }

    /// Lee una trama completa: tres bytes de longitud, uno de secuencia y el cuerpo.
    fn read_packet(&mut self) -> Result<Vec<u8>, Error> {
        let mut header = [0u8; 4];
        self.stream
            .read_exact(&mut header)
            .map_err(|error| Error::Mysql(format!("se cortó la lectura del servidor: {error}")))?;
        let length =
            usize::from(header[0]) | (usize::from(header[1]) << 8) | (usize::from(header[2]) << 16);
        self.sequence = header[3];

        let mut body = vec![0u8; length];
        self.stream
            .read_exact(&mut body)
            .map_err(|error| Error::Mysql(format!("se cortó la lectura del cuerpo: {error}")))?;
        Ok(body)
    }

    /// Escribe una trama con la secuencia que toca.
    fn write_packet(&mut self, sequence: u8, payload: &[u8]) -> Result<(), Error> {
        let length = u32::try_from(payload.len()).map_err(|_| {
            Error::Mysql("el paquete no cabe en la cabecera del protocolo".to_owned())
        })?;
        if length > MAX_PACKET {
            return Err(Error::Mysql(format!(
                "el paquete pesa {length} bytes y el protocolo no pasa de {MAX_PACKET}"
            )));
        }
        let mut frame = Vec::with_capacity(payload.len() + 4);
        // Los tres bytes bajos de la longitud: el límite de arriba garantiza que
        // no se pierde nada por el camino.
        frame.extend_from_slice(&length.to_le_bytes()[..3]);
        frame.push(sequence);
        frame.extend_from_slice(payload);
        self.stream
            .write_all(&frame)
            .map_err(|error| Error::Mysql(format!("no se pudo escribir al servidor: {error}")))?;
        self.sequence = sequence.wrapping_add(1);
        Ok(())
    }

    /// Descarta el EOF que separa las columnas de las filas.
    fn skip_eof(&mut self) -> Result<(), Error> {
        // Este cliente nunca anuncia CLIENT_DEPRECATE_EOF en sus capacidades, así
        // que el servidor está obligado a enviar el EOF tras las definiciones de
        // columna. Si llega otra cosa, el interlocutor no sigue el protocolo y es
        // mejor decirlo que interpretar una fila como si fuera un separador.
        let packet = self.read_packet()?;
        if packet.first() == Some(&0xfe) && packet.len() < 9 {
            return Ok(());
        }
        Err(Error::Mysql(
            "se esperaba un fin de columnas y llegó otra cosa".to_owned(),
        ))
    }
}

/// Lo que contesta el servidor a una sentencia.
#[derive(Debug)]
enum Reply {
    /// Filas, con sus columnas.
    Rows(ResultSet),
    /// Sin filas: el recuento de afectadas.
    Done(u64),
}

/// Un valor que se interpola en una sentencia.
///
/// El protocolo de texto de MySQL no tiene parámetros ligados: los valores viajan
/// dentro de la propia sentencia. Este tipo existe para que esa interpolación la
/// haga siempre el mismo código, probado, y no cada llamada por su cuenta.
#[derive(Debug, Clone, PartialEq)]
pub enum Value {
    /// Sin valor, que no es lo mismo que una cadena vacía.
    Null,
    /// Entero con signo.
    Int(i64),
    /// Número en coma flotante.
    Float(f64),
    /// Texto.
    Text(String),
    /// Bytes arbitrarios.
    Bytes(Vec<u8>),
}

impl Value {
    /// Texto a partir de una referencia, por comodidad.
    #[must_use]
    pub fn text(value: &str) -> Self {
        Self::Text(value.to_owned())
    }

    /// Lo que hace falta para un `Option<&str>` de la capa de datos: `None` es
    /// NULL, no una cadena vacía.
    #[must_use]
    pub fn optional_text(value: Option<&str>) -> Self {
        value.map_or(Self::Null, |text| Self::Text(text.to_owned()))
    }
}

/// Convierte un valor en su literal de MySQL.
///
/// # Errores
///
/// Ninguno: todo valor tiene representación. Un flotante no finito no la tiene
/// —MySQL no conoce NaN ni infinito— y se representa como `NULL`.
fn literal(value: &Value, no_backslash_escapes: bool) -> String {
    match value {
        Value::Null => "NULL".to_owned(),
        Value::Int(number) => number.to_string(),
        Value::Float(number) if !number.is_finite() => "NULL".to_owned(),
        // `{:?}` y no `{}`: para `1.0` la segunda forma escribe `1`, que MySQL
        // leería como entero y guardaría en una columna DOUBLE sin decir nada.
        Value::Float(number) => format!("{number:?}"),
        Value::Text(text) => {
            let mut out = String::with_capacity(text.len() + 2);
            out.push('\'');
            escape_into(text, no_backslash_escapes, &mut out);
            out.push('\'');
            out
        }
        // `x'…'` es el literal hexadecimal de MySQL, y la única forma de meter
        // bytes arbitrarios sin que el juego de caracteres los reinterprete.
        Value::Bytes(bytes) => {
            let mut out = String::with_capacity(bytes.len() * 2 + 3);
            out.push_str("x'");
            hex_into(bytes, &mut out);
            out.push('\'');
            out
        }
    }
}

/// Escapa un texto para MySQL y lo añade a `out`, sin las comillas que lo rodean.
///
/// # Por qué hay dos modos
///
/// Con el `sql_mode` habitual la barra invertida introduce una secuencia de
/// escape, así que hay que escaparla. Con `NO_BACKSLASH_ESCAPES` es un carácter
/// corriente y escaparla duplicaría cada barra de los datos. Duplicar comillas y
/// escapar barras a ciegas sería seguro contra inyección en los dos modos, pero
/// corrompería cualquier texto con una barra en un servidor configurado así. Por
/// eso se pregunta en vez de suponer.
fn escape_into(text: &str, no_backslash_escapes: bool, out: &mut String) {
    for character in text.chars() {
        match character {
            // Duplicar la comilla vale en los dos modos: es la forma estándar y
            // no depende de cómo se trate la barra invertida.
            '\'' => out.push_str("''"),
            '\\' if !no_backslash_escapes => out.push_str("\\\\"),
            '\0' if !no_backslash_escapes => out.push_str("\\0"),
            '\u{8}' if !no_backslash_escapes => out.push_str("\\b"),
            '\n' if !no_backslash_escapes => out.push_str("\\n"),
            '\r' if !no_backslash_escapes => out.push_str("\\r"),
            '\t' if !no_backslash_escapes => out.push_str("\\t"),
            // Ctrl-Z: fin de fichero en Windows, y MySQL lo escapa por eso.
            '\u{1a}' if !no_backslash_escapes => out.push_str("\\Z"),
            other => out.push(other),
        }
    }
}

/// Añade los bytes en hexadecimal minúsculo.
fn hex_into(bytes: &[u8], out: &mut String) {
    const DIGITOS: &[u8; 16] = b"0123456789abcdef";
    for byte in bytes {
        out.push(char::from(DIGITOS[usize::from(byte >> 4)]));
        out.push(char::from(DIGITOS[usize::from(byte & 0x0f)]));
    }
}

/// El recuento de filas afectadas de un paquete OK.
///
/// Tras el byte `0x00` vienen, en este orden y con longitud codificada, las filas
/// afectadas y el último `AUTO_INCREMENT`.
fn affected_rows(payload: &[u8]) -> u64 {
    read_lenenc_int(payload, &mut 1).unwrap_or(0)
}

/// Sustituye cada `?` de la sentencia por el literal del parámetro que le toca.
///
/// # Por qué recorre la sentencia en vez de reemplazar
///
/// Un `?` dentro de una cadena, de un identificador entre comillas o de un
/// comentario **no es un marcador**. Un reemplazo global convertiría
/// `WHERE nota = '¿?'` en una sentencia rota y, peor, metería el parámetro
/// siguiente en el sitio equivocado: el error no sería visible, sería un dato mal
/// guardado. Por eso se avanza saltando las regiones donde un `?` no cuenta.
///
/// # Errores
///
/// Si no hay tantos marcadores como parámetros, o viceversa. Los dos casos son un
/// fallo de quien llama y no deben adivinarse.
pub fn interpolate(
    sql: &str,
    params: &[Value],
    no_backslash_escapes: bool,
) -> Result<String, Error> {
    let bytes = sql.as_bytes();
    let mut out = String::with_capacity(sql.len() + params.len() * 8);
    // `copied` marca hasta dónde está volcado el original; `cursor`, por dónde va
    // el examen. Van separados porque cada marcador sustituye un byte por un
    // literal de longitud distinta.
    let mut copied = 0usize;
    let mut cursor = 0usize;
    let mut used = 0usize;

    while cursor < bytes.len() {
        match bytes[cursor] {
            b'?' => {
                out.push_str(&sql[copied..cursor]);
                let value = params.get(used).ok_or_else(|| {
                    Error::Mysql(format!(
                        "la sentencia tiene más marcadores que los {used} parámetros dados"
                    ))
                })?;
                out.push_str(&literal(value, no_backslash_escapes));
                used += 1;
                cursor += 1;
                copied = cursor;
            }
            opening @ (b'\'' | b'"' | b'`') => {
                cursor = skip_quoted(bytes, cursor + 1, opening, !no_backslash_escapes);
            }
            b'#' => cursor = skip_line(bytes, cursor),
            b'-' if bytes.get(cursor + 1) == Some(&b'-') => cursor = skip_line(bytes, cursor),
            b'/' if bytes.get(cursor + 1) == Some(&b'*') => cursor = skip_block(bytes, cursor),
            _ => cursor += 1,
        }
    }
    out.push_str(&sql[copied..]);

    if used != params.len() {
        return Err(Error::Mysql(format!(
            "la sentencia usa {used} marcadores y se dieron {} parámetros",
            params.len()
        )));
    }
    Ok(out)
}

/// Avanza hasta justo después del cierre de una cadena o identificador.
///
/// Dos comillas seguidas son una comilla escapada, no el final. La barra
/// invertida también escapa dentro de las cadenas —no dentro de los
/// identificadores entre acentos graves, donde es un carácter más—, y solo cuando
/// el servidor no está en `NO_BACKSLASH_ESCAPES`.
fn skip_quoted(bytes: &[u8], start: usize, closing: u8, backslash_escapes: bool) -> usize {
    let mut index = start;
    while index < bytes.len() {
        if backslash_escapes && closing != b'`' && bytes[index] == b'\\' {
            index += 2;
        } else if bytes[index] == closing {
            if bytes.get(index + 1) == Some(&closing) {
                index += 2;
            } else {
                return index + 1;
            }
        } else {
            index += 1;
        }
    }
    bytes.len()
}

/// Avanza hasta el final de la línea: un comentario `--` o `#`.
fn skip_line(bytes: &[u8], start: usize) -> usize {
    bytes[start..]
        .iter()
        .position(|byte| *byte == b'\n')
        .map_or(bytes.len(), |offset| start + offset + 1)
}

/// Avanza hasta justo después de un `*/`.
///
/// Si el comentario no se cierra se llega al final: la sentencia está mal formada
/// y lo dirá el servidor, que es quien tiene que decirlo.
fn skip_block(bytes: &[u8], start: usize) -> usize {
    let mut index = start + 2;
    while index + 1 < bytes.len() {
        if bytes[index] == b'*' && bytes[index + 1] == b'/' {
            return index + 2;
        }
        index += 1;
    }
    bytes.len()
}

/// El saludo del servidor, ya analizado.
#[derive(Debug)]
struct Handshake {
    /// Datos de autenticación (la «sal»), 20 bytes en la práctica.
    salt: Vec<u8>,
    /// Nombre del plugin que el servidor quiere.
    plugin: String,
}

impl Handshake {
    /// Analiza un saludo de protocolo 10.
    fn parse(payload: &[u8]) -> Result<Self, Error> {
        if payload.first() == Some(&0xff) {
            return Err(Error::Mysql(describe_error(payload)));
        }
        if payload.first() != Some(&10) {
            return Err(Error::Mysql(format!(
                "se esperaba el protocolo 10 y el servidor anunció {:?}",
                payload.first()
            )));
        }

        // Versión del servidor, terminada en NUL.
        let nul = payload
            .iter()
            .position(|byte| *byte == 0)
            .ok_or_else(|| Error::Mysql("el saludo no traía versión de servidor".to_owned()))?;
        let mut cursor = nul + 1;

        // 4 de identificador de conexión + 8 de la primera parte de la sal + 1 de relleno.
        cursor += 13;
        if payload.len() < cursor + 2 {
            return Err(Error::Mysql(
                "el saludo se corta antes de las capacidades".to_owned(),
            ));
        }
        let mut salt = payload[cursor - 9..cursor - 1].to_vec();
        let low = u16::from_le_bytes([payload[cursor], payload[cursor + 1]]);
        cursor += 2;

        // 1 de juego de caracteres + 2 de estado + 2 de capacidades altas.
        if payload.len() < cursor + 5 {
            return Err(Error::Mysql(
                "el saludo se corta antes del estado".to_owned(),
            ));
        }
        let high = u16::from_le_bytes([payload[cursor + 3], payload[cursor + 4]]);
        let capabilities = u32::from(low) | (u32::from(high) << 16);
        let auth_length = usize::from(payload[cursor + 5]);
        cursor += 6 + 10; // el resto del campo y los diez bytes reservados

        if capabilities & CLIENT_SECURE_CONNECTION != 0 {
            // La segunda parte de la sal: 13 bytes declarados, de los que el
            // último es un NUL que no forma parte de los datos.
            // FIPS no, aquí manda el protocolo de MySQL: la segunda parte mide
            // `max(13, longitud declarada - 8)`, y el último byte es un NUL que
            // no forma parte de los datos.
            let take = auth_length.saturating_sub(8).max(13);
            if payload.len() < cursor + take {
                return Err(Error::Mysql(
                    "el saludo se corta en la segunda parte de la sal".to_owned(),
                ));
            }
            let second = &payload[cursor..cursor + take];
            salt.extend(second.iter().take_while(|byte| **byte != 0));
            cursor += take;
        }

        let plugin = if capabilities & CLIENT_PLUGIN_AUTH != 0 {
            let start = cursor.min(payload.len());
            let end = payload[start..]
                .iter()
                .position(|byte| *byte == 0)
                .map_or(payload.len(), |offset| start + offset);
            String::from_utf8_lossy(&payload[start..end]).into_owned()
        } else {
            NATIVE_PASSWORD.to_owned()
        };

        Ok(Self { salt, plugin })
    }
}

/// Construye el paquete de respuesta a la autenticación.
fn auth_response(
    username: &str,
    password: &str,
    database: Option<&str>,
    handshake: &Handshake,
) -> Vec<u8> {
    let mut capabilities =
        CLIENT_LONG_PASSWORD | CLIENT_PROTOCOL_41 | CLIENT_SECURE_CONNECTION | CLIENT_PLUGIN_AUTH;
    if database.is_some() {
        capabilities |= CLIENT_CONNECT_WITH_DB;
    }

    let mut payload = Vec::with_capacity(128);
    payload.extend_from_slice(&capabilities.to_le_bytes());
    payload.extend_from_slice(&MAX_PACKET.to_le_bytes());
    payload.push(CHARSET_UTF8MB4);
    payload.extend_from_slice(&[0u8; 23]);
    payload.extend_from_slice(username.as_bytes());
    payload.push(0);

    match scramble(password, &handshake.salt) {
        Some(digest) => {
            payload.push(SCRAMBLE_LEN);
            payload.extend_from_slice(&digest);
        }
        None => payload.push(0),
    }

    if let Some(database) = database {
        payload.extend_from_slice(database.as_bytes());
        payload.push(0);
    }
    payload.extend_from_slice(NATIVE_PASSWORD.as_bytes());
    payload.push(0);
    payload
}

/// La prueba de conocimiento de `mysql_native_password`.
///
/// `SHA1(clave) XOR SHA1(sal || SHA1(SHA1(clave)))`. El servidor guarda
/// `SHA1(SHA1(clave))`, así que puede verificar sin conocer la clave y sin que
/// esta viaje por la red.
fn scramble(password: &str, salt: &[u8]) -> Option<[u8; SHA1_LEN]> {
    if password.is_empty() {
        // Una contraseña vacía se responde con cero bytes: enviar un resumen de la
        // cadena vacía haría que el servidor la rechazara.
        return None;
    }
    let first = sha1(password.as_bytes());
    let second = sha1(&first);
    let mut material = Vec::with_capacity(salt.len() + SHA1_LEN);
    material.extend_from_slice(salt);
    material.extend_from_slice(&second);
    let hashed = sha1(&material);

    let mut digest = [0u8; SHA1_LEN];
    for (slot, (left, right)) in digest.iter_mut().zip(first.iter().zip(hashed)) {
        *slot = left ^ right;
    }
    Some(digest)
}

/// Interpreta un paquete de confirmación o de error.
fn check_reply(payload: &[u8]) -> Result<(), String> {
    match payload.first() {
        // 0xfe es la petición de cambiar de plugin a mitad de autenticación; este
        // cliente no lo hace, así que se trata igual que una confirmación.
        Some(0x00 | 0xfe) => Ok(()),
        Some(0xff) => Err(describe_error(payload)),
        _ => Err("el servidor contestó con un paquete no reconocido".to_owned()),
    }
}

/// Extrae el mensaje de un paquete de error.
fn describe_error(payload: &[u8]) -> String {
    if payload.len() < 3 {
        return "error sin detalle".to_owned();
    }
    let code = u16::from_le_bytes([payload[1], payload[2]]);
    // Tras el código viene '#' y cinco bytes de estado SQL, si el servidor los manda.
    let start = if payload.len() > 9 && payload[3] == b'#' {
        9
    } else {
        3
    };
    let message = String::from_utf8_lossy(&payload[start..]);
    format!("[{code}] {message}")
}

/// Lee un entero de longitud codificada y avanza el cursor.
fn read_lenenc_int(payload: &[u8], cursor: &mut usize) -> Option<u64> {
    let first = *payload.get(*cursor)?;
    *cursor += 1;
    match first {
        0xfb => None, // NULL, que no es un entero
        0xfc => {
            let value = u16::from_le_bytes([*payload.get(*cursor)?, *payload.get(*cursor + 1)?]);
            *cursor += 2;
            Some(u64::from(value))
        }
        0xfd => {
            let value = u32::from(*payload.get(*cursor)?)
                | (u32::from(*payload.get(*cursor + 1)?) << 8)
                | (u32::from(*payload.get(*cursor + 2)?) << 16);
            *cursor += 3;
            Some(u64::from(value))
        }
        0xfe => {
            let mut bytes = [0u8; 8];
            for (index, slot) in bytes.iter_mut().enumerate() {
                *slot = *payload.get(*cursor + index)?;
            }
            *cursor += 8;
            Some(u64::from_le_bytes(bytes))
        }
        other => Some(u64::from(other)),
    }
}

/// Lee una cadena de longitud codificada y avanza el cursor.
fn read_lenenc_str<'a>(payload: &'a [u8], cursor: &mut usize) -> Option<&'a [u8]> {
    let length = usize::try_from(read_lenenc_int(payload, cursor)?).ok()?;
    let end = (*cursor).checked_add(length)?;
    let slice = payload.get(*cursor..end)?;
    *cursor = end;
    Some(slice)
}

/// El nombre de la columna dentro de su paquete de definición.
///
/// La definición trae, en este orden: catálogo, esquema, tabla, tabla física,
/// nombre y nombre original, todos de longitud codificada. El nombre es el quinto.
fn column_name(payload: &[u8]) -> String {
    column_name_of(payload).unwrap_or_default()
}

/// Lo mismo, pero pudiendo fallar: si la definición viene truncada no hay nombre
/// que inventar, y una columna sin nombre se vería después como un hueco.
fn column_name_of(payload: &[u8]) -> Option<String> {
    let mut cursor = 0;
    for _ in 0..4 {
        read_lenenc_str(payload, &mut cursor)?;
    }
    let name = read_lenenc_str(payload, &mut cursor)?;
    Some(String::from_utf8_lossy(name).into_owned())
}

/// Lee una fila del protocolo de texto.
fn read_row(payload: &[u8], columns: usize) -> Result<Row, Error> {
    let mut cursor = 0;
    let mut row = Vec::with_capacity(columns);
    for _ in 0..columns {
        // `0xfb` es NULL en el protocolo de texto. Se mira el byte antes de leer la
        // longitud porque las dos cosas empiezan igual y significan lo contrario:
        // una columna de texto vacía no es una columna sin valor.
        if payload.get(cursor) == Some(&0xfb) {
            cursor += 1;
            row.push(None);
            continue;
        }
        let value = read_lenenc_str(payload, &mut cursor)
            .ok_or_else(|| Error::Mysql("una fila se corta a mitad de un valor".to_owned()))?;
        row.push(Some(String::from_utf8_lossy(value).into_owned()));
    }
    Ok(row)
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]
    #![allow(clippy::expect_used)]

    use super::*;

    fn hex(bytes: &[u8]) -> String {
        const DIGITOS: &[u8; 16] = b"0123456789abcdef";
        let mut text = String::with_capacity(bytes.len() * 2);
        for byte in bytes {
            text.push(char::from(DIGITOS[usize::from(byte >> 4)]));
            text.push(char::from(DIGITOS[usize::from(byte & 0x0f)]));
        }
        text
    }

    /// Encapsula un cuerpo en la trama del protocolo: longitud de 3 bytes,
    /// secuencia y cuerpo.
    fn frame(sequence: u8, payload: &[u8]) -> Vec<u8> {
        let length = u32::try_from(payload.len()).expect("cabe en la cabecera");
        let mut packet = Vec::with_capacity(payload.len() + 4);
        packet.extend_from_slice(&length.to_le_bytes()[..3]);
        packet.push(sequence);
        packet.extend_from_slice(payload);
        packet
    }

    /// Un saludo de protocolo 10 con las capacidades que el análisis exige:
    /// `CLIENT_SECURE_CONNECTION` para que venga la segunda parte de la sal y
    /// `CLIENT_PLUGIN_AUTH` para que venga el nombre del plugin.
    fn greeting() -> Vec<u8> {
        let mut body = vec![10u8];
        body.extend_from_slice(b"8.0.29\0");
        body.extend_from_slice(&7u32.to_le_bytes());
        body.extend_from_slice(&(1u8..=8).collect::<Vec<u8>>());
        body.push(0x00);
        body.extend_from_slice(&[0xff, 0xff]); // capacidades, mitad baja
        body.push(0x21);
        body.extend_from_slice(&[0x02, 0x00]);
        body.extend_from_slice(&[0x08, 0x00]); // capacidades, mitad alta
        body.push(21);
        body.extend_from_slice(&[0u8; 10]);
        body.extend_from_slice(&(9u8..=20).collect::<Vec<u8>>());
        body.push(0x00);
        body.extend_from_slice(b"mysql_native_password\0");
        body
    }

    #[test]
    fn la_respuesta_de_autenticacion_continua_la_secuencia_del_saludo() {
        // Un servidor de pega que saluda con secuencia 0 y anota con cuál
        // secuencia responde el cliente. Contestar con 0 en vez de 1 no es un
        // detalle cosmético: el servidor cierra la conexión con
        // «Expected seq(1) got seq(0)» y el fallo parece de las credenciales.
        // Ninguna prueba de trozos sueltos lo detecta; hace falta un interlocutor.
        use std::net::TcpListener;

        let listener = TcpListener::bind("127.0.0.1:0").expect("puerto de prueba");
        let port = listener.local_addr().expect("dirección").port();

        let servidor = std::thread::spawn(move || {
            let (mut socket, _) = listener.accept().expect("aceptar la conexión");
            socket.write_all(&frame(0, &greeting())).expect("saludar");

            let mut header = [0u8; 4];
            socket.read_exact(&mut header).expect("leer la cabecera");
            let length = usize::from(header[0])
                | (usize::from(header[1]) << 8)
                | (usize::from(header[2]) << 16);
            let mut body = vec![0u8; length];
            socket.read_exact(&mut body).expect("leer la respuesta");

            // Paquete OK, para que el cliente no termine en error.
            let ok = [0x00, 0x00, 0x00, 0x02, 0x00, 0x00, 0x00];
            socket.write_all(&frame(2, &ok)).expect("confirmar");
            header[3]
        });

        Conn::connect("127.0.0.1", port, "auditoria", "clave", None).expect("conectar");
        assert_eq!(
            servidor.join().expect("el hilo del servidor"),
            1,
            "la respuesta de autenticación debe ir con secuencia 1"
        );
    }

    #[test]
    fn la_autenticacion_coincide_con_un_vector_independiente() {
        // Calculado aparte con hashlib de Python, no con este código: si ambos
        // estuvieran mal de la misma manera, el test no lo vería.
        let salt: Vec<u8> = (1u8..=20).collect();
        let obtenido = hex(&scramble("clave-de-prueba", &salt).expect("con clave hay resumen"));
        assert_eq!(obtenido, "b8a88490707d1da535758e50a81d247998456239");
    }

    #[test]
    fn una_contrasena_vacia_se_responde_en_blanco() {
        // Enviar el resumen de la cadena vacía haría que el servidor la rechazara,
        // y el fallo parecería de las credenciales.
        assert!(scramble("", &[1, 2, 3]).is_none());
    }

    #[test]
    fn los_enteros_de_longitud_codificada_se_leen_en_sus_cuatro_formas() {
        let corto = [0x05u8];
        let mut cursor = 0;
        assert_eq!(read_lenenc_int(&corto, &mut cursor), Some(5));

        let medio = [0xfcu8, 0x34, 0x12];
        cursor = 0;
        assert_eq!(read_lenenc_int(&medio, &mut cursor), Some(0x1234));

        let largo = [0xfdu8, 0x78, 0x56, 0x34];
        cursor = 0;
        assert_eq!(read_lenenc_int(&largo, &mut cursor), Some(0x0034_5678));

        let nulo = [0xfbu8];
        cursor = 0;
        assert_eq!(read_lenenc_int(&nulo, &mut cursor), None);
    }

    #[test]
    fn el_nombre_de_una_columna_es_el_quinto_campo() {
        // cat, schema, table, org_table, name
        let mut payload = Vec::new();
        for field in ["def", "auditoria", "incident", "incident", "nivel"] {
            let length = u8::try_from(field.len()).expect("los campos de prueba son cortos");
            payload.push(length);
            payload.extend_from_slice(field.as_bytes());
        }
        assert_eq!(column_name(&payload), "nivel");
    }

    #[test]
    fn un_error_del_servidor_se_lee_con_su_codigo_y_su_mensaje() {
        let mut payload = vec![0xff, 0x28, 0x04]; // 1064
        payload.extend_from_slice(b"#42000");
        payload.extend_from_slice("Error de sintaxis".as_bytes());
        let descrito = describe_error(&payload);
        assert!(descrito.contains("1064"), "{descrito}");
        assert!(descrito.contains("Error de sintaxis"), "{descrito}");
    }

    #[test]
    fn un_saludo_que_no_es_del_protocolo_diez_se_rechaza() {
        // Un proxy o un servicio que no es MySQL contesta otra cosa; decirlo vale
        // más que fallar luego en la autenticación.
        let error = Handshake::parse(&[9, 5, 4, 3]).unwrap_err().to_string();
        assert!(error.contains("protocolo 10"), "{error}");
    }

    #[test]
    fn una_fila_distingue_un_valor_vacio_de_un_nulo() {
        // La diferencia importa: una columna de texto vacía no es una columna sin valor.
        let mut payload = vec![0x00]; // cadena vacía
        payload.push(0xfb); // NULL
        let row = read_row(&payload, 2).unwrap();
        assert_eq!(row, vec![Some(String::new()), None]);
    }

    #[test]
    fn el_resultado_encuentra_una_columna_por_nombre() {
        let result = ResultSet {
            columns: vec!["id".to_owned(), "nivel".to_owned()],
            rows: vec![vec![Some("7".to_owned()), Some("ERROR".to_owned())]],
        };
        assert_eq!(result.first_value("nivel"), Some("ERROR"));
        assert_eq!(result.first_value("no-existe"), None);
    }

    #[test]
    fn un_intento_de_inyeccion_queda_dentro_de_un_unico_literal() {
        // El caso que justifica toda esta capa: la comilla que cerraría el literal
        // y daría paso a una segunda sentencia sale duplicada.
        let sql = interpolate(
            "UPDATE incident SET nota = ? WHERE id = ?",
            &[Value::text("'; DROP TABLE incident; --"), Value::Int(7)],
            false,
        )
        .expect("los marcadores cuadran");
        assert_eq!(
            sql,
            "UPDATE incident SET nota = '''; DROP TABLE incident; --' WHERE id = 7"
        );
    }

    #[test]
    fn los_caracteres_de_control_tienen_su_secuencia() {
        let mut out = String::new();
        escape_into("\0\u{8}\n\r\t\u{1a}\\", false, &mut out);
        assert_eq!(out, r"\0\b\n\r\t\Z\\");
    }

    #[test]
    fn en_modo_no_backslash_escapes_solo_se_duplican_las_comillas() {
        // Escapar también las barras duplicaría cada una de los datos: en este
        // modo la barra es un carácter corriente.
        let mut out = String::new();
        escape_into("a'\\b", true, &mut out);
        assert_eq!(out, "a''\\b");
    }

    #[test]
    fn una_barra_invertida_alarga_la_cadena_o_no_segun_el_modo() {
        // En el modo habitual `\'` no cierra la cadena, así que el `?` queda
        // dentro y no es un marcador. Sustituirlo habría roto la sentencia.
        let sentencia = r"SELECT 'a\' AS nota, ?";
        let fallo = interpolate(sentencia, &[Value::Int(1)], false)
            .expect_err("el marcador está dentro de la cadena");
        assert!(fallo.to_string().contains("marcadores"), "{fallo}");

        // Con NO_BACKSLASH_ESCAPES la barra no escapa nada: la cadena termina
        // antes y el marcador sí lo es. Por eso el modo se pregunta y no se supone.
        let sql = interpolate(sentencia, &[Value::Int(1)], true).expect("aquí sí cuadra");
        assert_eq!(sql, r"SELECT 'a\' AS nota, 1");
    }

    #[test]
    fn un_interrogante_dentro_de_una_cadena_no_es_un_marcador() {
        // Un reemplazo global habría sustituido el de dentro de la cadena y
        // dejado el de verdad sin parámetro: un dato mal guardado, no un error.
        let sql = interpolate(
            "SELECT * FROM t WHERE nota = '¿?' AND id = ?",
            &[Value::Int(3)],
            false,
        )
        .expect("un marcador, un parámetro");
        assert_eq!(sql, "SELECT * FROM t WHERE nota = '¿?' AND id = 3");
    }

    #[test]
    fn una_comilla_duplicada_dentro_de_una_cadena_no_la_cierra() {
        let sql = interpolate(
            "SELECT * FROM t WHERE a = 'x''?' AND b = ?",
            &[Value::Int(1)],
            false,
        )
        .expect("un marcador, un parámetro");
        assert_eq!(sql, "SELECT * FROM t WHERE a = 'x''?' AND b = 1");
    }

    #[test]
    fn un_interrogante_dentro_de_un_identificador_no_es_un_marcador() {
        // Entre acentos graves la barra invertida no escapa: es un identificador,
        // no una cadena.
        let sql = interpolate("SELECT `¿?` FROM t WHERE id = ?", &[Value::Int(4)], false)
            .expect("un marcador, un parámetro");
        assert_eq!(sql, "SELECT `¿?` FROM t WHERE id = 4");
    }

    #[test]
    fn un_interrogante_dentro_de_un_comentario_no_es_un_marcador() {
        for (sentencia, esperado) in [
            ("-- ¿?\nSELECT ?", "-- ¿?\nSELECT 1"),
            ("# ¿?\nSELECT ?", "# ¿?\nSELECT 1"),
            ("/* ¿? */ SELECT ?", "/* ¿? */ SELECT 1"),
        ] {
            let sql = interpolate(sentencia, &[Value::Int(1)], false).expect("cuadra");
            assert_eq!(sql, esperado, "en {sentencia:?}");
        }
    }

    #[test]
    fn los_marcadores_y_los_parametros_tienen_que_cuadrar() {
        let pocos =
            interpolate("SELECT ? , ?", &[Value::Int(1)], false).expect_err("faltan parámetros");
        assert!(pocos.to_string().contains("más marcadores"), "{pocos}");

        let muchos = interpolate("SELECT ?", &[Value::Int(1), Value::Int(2)], false)
            .expect_err("sobran parámetros");
        assert!(muchos.to_string().contains("se dieron 2"), "{muchos}");
    }

    #[test]
    fn cada_tipo_tiene_su_literal() {
        assert_eq!(literal(&Value::Null, false), "NULL");
        assert_eq!(literal(&Value::Int(-7), false), "-7");
        // `1.0` y no `1`: sin el decimal MySQL lo leería como entero.
        assert_eq!(literal(&Value::Float(1.0), false), "1.0");
        assert_eq!(literal(&Value::Float(66.8), false), "66.8");
        assert_eq!(
            literal(&Value::Bytes(vec![0x00, 0xff, 0x41]), false),
            "x'00ff41'"
        );
        assert_eq!(literal(&Value::Bytes(vec![]), false), "x''");
    }

    #[test]
    fn un_flotante_no_finito_es_null_porque_mysql_no_lo_conoce() {
        // Escribir «NaN» daría un error de sintaxis en el servidor, y muy lejos de
        // aquí: mejor decidirlo en el sitio donde se sabe qué se está guardando.
        assert_eq!(literal(&Value::Float(f64::NAN), false), "NULL");
        assert_eq!(literal(&Value::Float(f64::INFINITY), false), "NULL");
    }

    #[test]
    fn la_cadena_vacia_no_es_null() {
        // La misma distinción que comprueba la prueba de integración contra el
        // servidor, pero en la dirección contraria: la de escribir.
        assert_eq!(literal(&Value::optional_text(None), false), "NULL");
        assert_eq!(literal(&Value::optional_text(Some("")), false), "''");
    }

    #[test]
    fn el_recuento_de_afectadas_sale_del_paquete_ok() {
        // 0x00, filas afectadas = 5, último AUTO_INCREMENT = 0, estado, avisos.
        let paquete = [0x00, 0x05, 0x00, 0x02, 0x00, 0x00, 0x00];
        assert_eq!(affected_rows(&paquete), 5);
    }
}
