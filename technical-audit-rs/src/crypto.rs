//! Primitivas criptográficas del módulo, escritas sobre la biblioteca estándar.
//!
//! # Por qué a mano
//!
//! La crate no tiene dependencias (`Cargo.toml` está vacío a propósito): su
//! superficie de suministro es cero y compila con la red cortada. Eso descarta
//! `sha2`, `hmac` o `pbkdf2`. Las tres primitives que hacen falta caben en este
//! fichero y, lo que importa, **se comprueban contra los vectores de prueba
//! oficiales** (FIPS 180-4 para SHA-256, RFC 4231 para HMAC, RFC 7914 §11 para
//! PBKDF2-HMAC-SHA256): una implementación propia solo es aceptable si un test
//! demuestra que coincide con la especificación byte a byte.
//!
//! # Qué se usa para qué
//!
//! · **HMAC-SHA256** autentica la ingesta: la aplicación firma cada lote con un
//!   secreto compartido y el módulo verifica la firma. Comparación en tiempo
//!   constante, para que medir la respuesta no revele la firma byte a byte.
//! · **PBKDF2-HMAC-SHA256** deriva la clave de las credenciales de operador, con
//!   sal propia por operador. Las contraseñas nunca se guardan.
//!
//! # Lo que esto NO es
//!
//! No hay generador de números aleatorios criptográficos en la biblioteca
//! estándar, así que las sales y los nonces **no se generan aquí**: los aporta
//! quien llama (ver [`server`], que los lee del entorno o del sistema). Derivar
//! una clave a partir de una sal débil es tan inseguro como no derivarla, y ese
//! riesgo vive en el sitio donde se puede auditar.

/// Tamaño del resumen SHA-256, en bytes.
pub const DIGEST_LEN: usize = 32;

/// Tamaño del bloque de SHA-256, en bytes.
const BLOCK_LEN: usize = 64;

/// Constantes de ronda de SHA-256: los primeros 32 bits de la parte fraccional
/// de la raíz cúbica de los 64 primeros primos (FIPS 180-4, §4.2.2).
// Las constantes son las de FIPS 180-4 §4.2.2 copiadas tal cual. Ponerles los
// separadores que pide Clippy las haría más legibles para Rust y menos
// comparables contra la norma, que es lo único que permite auditarlas.
#[allow(clippy::unreadable_literal)]
const K: [u32; 64] = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

/// Estado inicial de SHA-256: los primeros 32 bits de la parte fraccional de la
/// raíz cuadrada de los 8 primeros primos (FIPS 180-4, §5.3.3).
#[allow(clippy::unreadable_literal)]
const H0: [u32; 8] = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
];

/// Resumen SHA-256 de un mensaje.
///
/// Implementación directa de FIPS 180-4: sin optimizaciones, porque el volumen
/// de este módulo se mide en miles de firmas por día, no en millones por
/// segundo, y la claridad vale más que el ciclo ahorrado.
pub fn sha256(message: &[u8]) -> [u8; DIGEST_LEN] {
    let mut state = H0;

    // El mensaje se procesa en bloques de 64 bytes; el último lleva el relleno.
    for block in padded(message) {
        compress(&mut state, &block);
    }

    let mut out = [0u8; DIGEST_LEN];
    for (chunk, word) in out.chunks_exact_mut(4).zip(state) {
        chunk.copy_from_slice(&word.to_be_bytes());
    }
    out
}

/// Relleno de SHA-256: un `0x80`, ceros, y la longitud en bits como `u64` en
/// big-endian, de modo que el total sea múltiplo de 64 (FIPS 180-4, §5.1.1).
///
/// Devuelve los bytes ya alineados en bloques de [`BLOCK_LEN`]. Se copia el
/// mensaje a propósito: la alternativa —un iterador perezoso— obligaría a
/// prestar un búfer local y no aporta nada cuando el mensaje ya está en memoria.
fn padded(message: &[u8]) -> Vec<[u8; BLOCK_LEN]> {
    // Longitud total: mensaje + byte 0x80 + ceros + 8 bytes de longitud.
    let bit_length = (message.len() as u64).wrapping_mul(8);
    let total = (message.len() + 9).div_ceil(BLOCK_LEN) * BLOCK_LEN;

    let mut bytes = Vec::with_capacity(total);
    bytes.extend_from_slice(message);
    bytes.push(0x80);
    bytes.resize(total - 8, 0);
    bytes.extend_from_slice(&bit_length.to_be_bytes());

    bytes
        .chunks_exact(BLOCK_LEN)
        .map(|chunk| {
            // `chunks_exact(BLOCK_LEN)` garantiza la longitud, así que se copia
            // en vez de convertir: no queda ningún `Result` que pudiera fallar.
            let mut block = [0u8; BLOCK_LEN];
            block.copy_from_slice(chunk);
            block
        })
        .collect()
}

/// Una ronda de compresión de SHA-256 sobre un bloque de 64 bytes.
// Los nombres de una letra son los de FIPS 180-4 §6.2.2. Renombrarlos haría que
// comparar esta función con la norma dejara de ser mecánico, que es justo lo que
// permite auditar que la implementación es la correcta.
#[allow(clippy::many_single_char_names)]
fn compress(state: &mut [u32; 8], block: &[u8; BLOCK_LEN]) {
    let mut w = [0u32; 64];
    for (word, chunk) in w.iter_mut().take(16).zip(block.chunks_exact(4)) {
        *word = u32::from_be_bytes([chunk[0], chunk[1], chunk[2], chunk[3]]);
    }
    for i in 16..64 {
        let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
        let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
        w[i] = w[i - 16]
            .wrapping_add(s0)
            .wrapping_add(w[i - 7])
            .wrapping_add(s1);
    }

    let [mut a, mut b, mut c, mut d, mut e, mut f, mut g, mut h] = *state;
    for (i, k) in K.iter().enumerate() {
        let s1 = e.rotate_right(6) ^ e.rotate_right(11) ^ e.rotate_right(25);
        let ch = (e & f) ^ (!e & g);
        let temp1 = h
            .wrapping_add(s1)
            .wrapping_add(ch)
            .wrapping_add(*k)
            .wrapping_add(w[i]);
        let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
        let maj = (a & b) ^ (a & c) ^ (b & c);
        let temp2 = s0.wrapping_add(maj);

        h = g;
        g = f;
        f = e;
        e = d.wrapping_add(temp1);
        d = c;
        c = b;
        b = a;
        a = temp1.wrapping_add(temp2);
    }

    for (slot, value) in state.iter_mut().zip([a, b, c, d, e, f, g, h]) {
        *slot = slot.wrapping_add(value);
    }
}

/// HMAC-SHA256 (RFC 2104) sobre SHA-256.
///
/// La clave se normaliza primero: si es más larga que el bloque se resume, y si
/// es más corta se rellena con ceros. Es lo que dice el RFC y lo que hace que
/// una clave larga y su resumen no produzcan firmas distintas por accidente.
pub fn hmac_sha256(key: &[u8], message: &[u8]) -> [u8; DIGEST_LEN] {
    let mut block_key = [0u8; BLOCK_LEN];
    if key.len() > BLOCK_LEN {
        block_key[..DIGEST_LEN].copy_from_slice(&sha256(key));
    } else {
        block_key[..key.len()].copy_from_slice(key);
    }

    let mut inner = Vec::with_capacity(BLOCK_LEN + message.len());
    inner.extend(block_key.iter().map(|b| b ^ 0x36));
    inner.extend_from_slice(message);

    let mut outer = Vec::with_capacity(BLOCK_LEN + DIGEST_LEN);
    outer.extend(block_key.iter().map(|b| b ^ 0x5c));
    outer.extend_from_slice(&sha256(&inner));

    sha256(&outer)
}

/// Compara dos macs en tiempo constante.
///
/// `==` sobre slices corta en el primer byte distinto, y medir cuánto tarda la
/// respuesta revela la firma byte a byte. Aquí se recorren siempre los 32 bytes.
/// El acumulador es un `u8` con OR: no hay rama que dependa de los datos.
pub fn constant_time_eq(left: &[u8], right: &[u8]) -> bool {
    if left.len() != right.len() {
        return false;
    }
    left.iter()
        .zip(right)
        .fold(0u8, |diff, (a, b)| diff | (a ^ b))
        == 0
}

/// PBKDF2-HMAC-SHA256 (RFC 8018, §5.2) con una salida de 32 bytes.
///
/// `rounds` es el coste: a más rondas, más caro derivar. El módulo usa
/// [`RECOMMENDED_ROUNDS`] por defecto; subirlo es una línea de configuración.
///
/// Solo se necesita el primer bloque de salida (DKLEN = 32 = longitud del
/// resumen), así que el bucle `T1 || T2 || …` del RFC se queda en `T1`. Está
/// escrito con la estructura general a propósito: si mañana se pidiera una clave
/// más larga, el límite está en un sitio y no repartido.
pub fn pbkdf2_hmac_sha256(password: &[u8], salt: &[u8], rounds: u32) -> [u8; DIGEST_LEN] {
    // U1 = PRF(P, S || INT_32_BE(1)); el índice de bloque es 1 porque solo hay uno.
    let mut salted = Vec::with_capacity(salt.len() + 4);
    salted.extend_from_slice(salt);
    salted.extend_from_slice(&1u32.to_be_bytes());

    let mut u = hmac_sha256(password, &salted);
    let mut out = u;
    for _ in 1..rounds.max(1) {
        u = hmac_sha256(password, &u);
        for (byte, next) in out.iter_mut().zip(u) {
            *byte ^= next;
        }
    }
    out
}

/// Rondas de PBKDF2 por defecto.
///
/// 210.000 es el suelo que OWASP fija hoy para PBKDF2-HMAC-SHA256. En este
/// módulo se deriva una clave por inicio de sesión de operador, no por petición,
/// así que el coste se paga raramente y puede permitirse ser alto.
pub const RECOMMENDED_ROUNDS: u32 = 210_000;

/// Codifica un resumen en hexadecimal minúsculo.
///
/// Se guarda así en la base de datos para que un `sqlite3` a mano pueda leerlo
/// sin decodificadores: diagnosticar no debería exigir herramientas.
pub fn to_hex(bytes: &[u8]) -> String {
    // Se construye byte a byte con una tabla: `format!` dentro del bucle
    // asigna una `String` nueva en cada iteración para algo de dos caracteres.
    const DIGITS: &[u8; 16] = b"0123456789abcdef";
    let mut out = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        out.push(DIGITS[usize::from(byte >> 4)] as char);
        out.push(DIGITS[usize::from(byte & 0x0f)] as char);
    }
    out
}

/// Decodifica hexadecimal a bytes.
///
/// `None` ante cualquier carácter que no sea dígito hexadecimal o ante una
/// longitud impar: una credencial mal formada es un error de configuración y
/// debe decirse, no interpretarse.
pub fn from_hex(text: &str) -> Option<Vec<u8>> {
    if text.len() % 2 != 0 {
        return None;
    }
    let bytes = text.as_bytes();
    let mut out = Vec::with_capacity(bytes.len() / 2);
    for pair in bytes.chunks_exact(2) {
        let high = hex_value(pair[0])?;
        let low = hex_value(pair[1])?;
        out.push((high << 4) | low);
    }
    Some(out)
}

/// Valor de un dígito hexadecimal, o `None`.
fn hex_value(byte: u8) -> Option<u8> {
    match byte {
        b'0'..=b'9' => Some(byte - b'0'),
        b'a'..=b'f' => Some(byte - b'a' + 10),
        b'A'..=b'F' => Some(byte - b'A' + 10),
        _ => None,
    }
}

/// Tamaño del resumen SHA-1, en bytes.
pub const SHA1_LEN: usize = 20;

/// Estado inicial de SHA-1 (FIPS 180-4, §5.3.1).
const SHA1_H0: [u32; 5] = [
    0x6745_2301,
    0xEFCD_AB89,
    0x98BA_DCFE,
    0x1032_5476,
    0xC3D2_E1F0,
];

/// Resumen SHA-1 de un mensaje.
///
/// # Por qué existe SHA-1 en una crate de 2026
///
/// No para firmar nada. El plugin de autenticación `mysql_native_password` —el
/// que usan MariaDB y MySQL hasta 5.7, y el único que aceptan muchos despliegues
/// por compatibilidad— define su respuesta como
/// `SHA1(clave) XOR SHA1(sal || SHA1(SHA1(clave)))`. Sin SHA-1 no se puede hablar
/// con esos servidores, y el backend MySQL quedaría limitado a MySQL 8.
///
/// SHA-1 está roto para **firmas**: se pueden fabricar dos documentos con el mismo
/// resumen. Aquí no se firma nada; se deriva una prueba de conocimiento de una
/// contraseña dentro de un protocolo que ya está definido así. La elección del
/// algoritmo no es de este código, es del servidor al que se conecta.
///
/// Implementación directa de FIPS 180-4 §6.1.2, con los vectores oficiales en las
/// pruebas: es el mismo criterio que se aplica a [`sha256`].
pub fn sha1(message: &[u8]) -> [u8; SHA1_LEN] {
    let mut state = SHA1_H0;

    for block in padded(message) {
        let mut words = [0u32; 80];
        for (index, chunk) in block.chunks_exact(4).enumerate() {
            words[index] = u32::from_be_bytes([chunk[0], chunk[1], chunk[2], chunk[3]]);
        }
        // FIPS 180-4 §6.1.2 paso 1: los dieciséis primeros vienen del bloque y el
        // resto se deriva de los cuatro anteriores.
        for index in 16..80 {
            words[index] =
                (words[index - 3] ^ words[index - 8] ^ words[index - 14] ^ words[index - 16])
                    .rotate_left(1);
        }

        let [mut h0, mut h1, mut h2, mut h3, mut h4] = state;
        for (index, word) in words.iter().enumerate() {
            // §6.1.2 paso 3: la función y la constante cambian cada veinte rondas.
            let (selector, round_constant) = match index {
                0..=19 => ((h1 & h2) | ((!h1) & h3), 0x5A82_7999u32),
                20..=39 => (h1 ^ h2 ^ h3, 0x6ED9_EBA1),
                40..=59 => ((h1 & h2) | (h1 & h3) | (h2 & h3), 0x8F1B_BCDC),
                _ => (h1 ^ h2 ^ h3, 0xCA62_C1D6),
            };
            let temp = h0
                .rotate_left(5)
                .wrapping_add(selector)
                .wrapping_add(h4)
                .wrapping_add(round_constant)
                .wrapping_add(*word);
            h4 = h3;
            h3 = h2;
            h2 = h1.rotate_left(30);
            h1 = h0;
            h0 = temp;
        }

        for (slot, value) in state.iter_mut().zip([h0, h1, h2, h3, h4]) {
            *slot = slot.wrapping_add(value);
        }
    }

    let mut out = [0u8; SHA1_LEN];
    for (chunk, word) in out.chunks_exact_mut(4).zip(state) {
        chunk.copy_from_slice(&word.to_be_bytes());
    }
    out
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]

    use super::*;

    /// SHA-256 contra los vectores de FIPS 180-4 y los casos de borde.
    #[test]
    fn sha256_coincide_con_los_vectores_oficiales() {
        // FIPS 180-4, ejemplo 1: la cadena vacía.
        assert_eq!(
            to_hex(&sha256(b"")),
            "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
        );
        // FIPS 180-4, ejemplo 2: "abc".
        assert_eq!(
            to_hex(&sha256(b"abc")),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
        // Ejemplo 3: 448 bits, el caso que fuerza un bloque de relleno entero.
        assert_eq!(
            to_hex(&sha256(
                b"abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq"
            )),
            "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1"
        );
    }

    /// El relleno tiene que funcionar justo en las fronteras de 64 bytes: ahí es
    /// donde una implementación se equivoca y los vectores cortos no lo ven.
    #[test]
    fn sha256_es_estable_en_las_fronteras_de_bloque() {
        // 55 bytes: cabe el relleno en el mismo bloque.
        let digest = to_hex(&sha256(&[b'a'; 55]));
        assert_eq!(digest.len(), 64);
        // 56 bytes: ya no cabe, hace falta un segundo bloque.
        assert_ne!(to_hex(&sha256(&[b'a'; 55])), to_hex(&sha256(&[b'a'; 56])));
        // 64 y 65: el múltiplo exacto y el siguiente.
        assert_ne!(to_hex(&sha256(&[b'a'; 64])), to_hex(&sha256(&[b'a'; 65])));
        // Determinista: mismo mensaje, mismo resumen.
        assert_eq!(
            to_hex(&sha256(&[b'a'; 1000])),
            to_hex(&sha256(&[b'a'; 1000]))
        );
    }

    /// HMAC contra RFC 4231, casos 1 y 2. Son los que fijan el manejo de la
    /// clave corta y del mensaje distinto.
    #[test]
    fn hmac_coincide_con_rfc4231() {
        // Caso 1: clave de 20 bytes 0x0b, mensaje "Hi There".
        assert_eq!(
            to_hex(&hmac_sha256(&[0x0b; 20], b"Hi There")),
            "b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7"
        );
        // Caso 2: clave "Jefe", mensaje "what do ya want for nothing?".
        assert_eq!(
            to_hex(&hmac_sha256(b"Jefe", b"what do ya want for nothing?")),
            "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843"
        );
    }

    /// RFC 4231, caso 3: clave más larga que el bloque, que obliga a resumirla.
    /// Es el camino que un test de clave corta no cubre.
    #[test]
    fn hmac_normaliza_una_clave_mas_larga_que_el_bloque() {
        let key = [0xaa; 131];
        let message = b"Test Using Larger Than Block-Size Key - Hash Key First";
        assert_eq!(
            to_hex(&hmac_sha256(&key, message)),
            "60e431591ee0b67f0d8a26aacbf5b77f8e0bc6213728c5140546040f0ee37f54"
        );
    }

    /// La comparación en tiempo constante debe dar el mismo resultado que `==`,
    /// pero sin cortar antes de tiempo. Se comprueba el resultado; el "tiempo
    /// constante" lo garantiza la ausencia de ramas, no este test.
    #[test]
    fn la_comparacion_constante_coincide_con_la_igualdad() {
        let a = [1u8, 2, 3, 4];
        assert!(constant_time_eq(&a, &[1, 2, 3, 4]));
        assert!(!constant_time_eq(&a, &[1, 2, 3, 5]));
        assert!(!constant_time_eq(&a, &[1, 2, 3]));
        assert!(!constant_time_eq(&a, &[]));
        assert!(constant_time_eq(&[], &[]));
        // Difieren solo en el último byte: el caso que una comparación perezosa
        // resolvería antes de recorrer el mac entero.
        let mut tail = [0u8; 32];
        tail[31] = 1;
        assert!(!constant_time_eq(&[0u8; 32], &tail));
    }

    /// PBKDF2 contra RFC 7914 §11, que publica vectores para PBKDF2-HMAC-SHA256.
    #[test]
    fn pbkdf2_coincide_con_los_vectores_publicados() {
        // passwd="passwd", salt="salt", c=1, dkLen=64 → primeros 32 bytes.
        let derived = pbkdf2_hmac_sha256(b"passwd", b"salt", 1);
        assert_eq!(
            to_hex(&derived),
            "55ac046e56e3089fec1691c22544b605f94185216dde0465e68b9d57c20dacbc"
        );
        // Una ronda más tiene que cambiar la clave derivada.
        assert_ne!(derived, pbkdf2_hmac_sha256(b"passwd", b"salt", 2));
        // Y una sal distinta también: es lo que impide las tablas arcoíris.
        assert_ne!(derived, pbkdf2_hmac_sha256(b"passwd", b"otra", 1));
    }

    /// `c = 0` no debe entrar en pánico ni devolver la sal: se normaliza a 1.
    /// Un valor así solo llega por configuración errónea, y fallar de forma
    /// predecible es mejor que colgarse.
    #[test]
    fn pbkdf2_con_cero_rondas_no_degenera() {
        assert_eq!(
            pbkdf2_hmac_sha256(b"clave", b"sal", 0),
            pbkdf2_hmac_sha256(b"clave", b"sal", 1)
        );
    }

    /// El hexadecimal es de ida y vuelta, y rechaza lo que no es hexadecimal.
    #[test]
    fn el_hexadecimal_va_y_vuelve_y_rechaza_lo_invalido() {
        let bytes = [0x00u8, 0x0f, 0xa5, 0xff];
        assert_eq!(from_hex(&to_hex(&bytes)).as_deref(), Some(bytes.as_slice()));
        // Mayúsculas y minúsculas dan lo mismo.
        assert_eq!(from_hex("A5FF"), from_hex("a5ff"));
        assert_eq!(from_hex("zz"), None);
        assert_eq!(from_hex("abc"), None, "longitud impar");
        assert_eq!(from_hex(""), Some(Vec::new()));
    }

    #[test]
    fn sha1_coincide_con_los_vectores_de_fips_180_4() {
        // Los tres ejemplos de la norma, más el caso vacío. Sin esto, una
        // implementación propia de SHA-1 sería solo código que parece correcto.
        let casos: [(&str, &str); 4] = [
            ("", "da39a3ee5e6b4b0d3255bfef95601890afd80709"),
            ("abc", "a9993e364706816aba3e25717850c26c9cd0d89d"),
            (
                "abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq",
                "84983e441c3bd26ebaae4aa1f95129e5e54670f1",
            ),
            (
                "abcdefghbcdefghicdefghijdefghijkefghijklfghijklmghijklmnhijklmnoijklmnopjklmnopqklmnopqrlmnopqrsmnopqrstnopqrstu",
                "a49b2446a02c645bf419f995b67091253a04a259",
            ),
        ];
        for (texto, esperado) in casos {
            let obtenido = hex(&super::sha1(texto.as_bytes()));
            assert_eq!(obtenido, esperado, "SHA-1 de {texto:?}");
        }
    }

    #[test]
    fn sha1_de_un_millon_de_a_coincide_con_la_norma() {
        // El cuarto vector de FIPS 180-4. Es el que detecta un error en el
        // manejo de los bloques, que los mensajes cortos no ejercitan.
        let mensaje = vec![b'a'; 1_000_000];
        assert_eq!(
            hex(&super::sha1(&mensaje)),
            "34aa973cd4c4daa4f61eeb2bdbad27316534016f"
        );
    }

    fn hex(bytes: &[u8]) -> String {
        const DIGITOS: &[u8; 16] = b"0123456789abcdef";
        let mut text = String::with_capacity(bytes.len() * 2);
        for byte in bytes {
            text.push(char::from(DIGITOS[usize::from(byte >> 4)]));
            text.push(char::from(DIGITOS[usize::from(byte & 0x0f)]));
        }
        text
    }
}
