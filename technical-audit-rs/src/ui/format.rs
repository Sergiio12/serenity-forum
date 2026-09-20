//! Formato de tiempos y cifras.
//!
//! Sin dependencias no hay `chrono`, así que la conversión de segundos desde la
//! época a fecha civil está hecha aquí. Es el algoritmo de Howard Hinnant, que es
//! el que usan las bibliotecas estándar de varios lenguajes: correcto para todo el
//! rango de fechas del calendario gregoriano, sin tablas y sin casos especiales
//! para los bisiestos.
//!
//! # Todo en UTC
//!
//! Los tiempos se muestran en UTC y no en la zona del operador. No es pereza:
//! una consola de diagnóstico compara la hora de un incidente con la de los
//! registros del servidor, y esos registros están en UTC. Mostrar la hora local
//! invitaría a sumar mentalmente y a equivocarse justo cuando se está buscando
//! una causa. La `Z` del final deja claro de qué zona se habla.

/// Desvío de reloj que se considera ruido.
///
/// Por debajo de esto, una marca ligeramente futura se muestra como «ahora».
pub const CLOCK_SKEW_TOLERANCE: i64 = 60;

/// Segundos que tiene un día.
pub const SECONDS_PER_DAY: i64 = 86_400;

/// Segundos que tiene una hora.
pub const SECONDS_PER_HOUR: i64 = 3_600;

/// Segundos que tiene un minuto.
pub const SECONDS_PER_MINUTE: i64 = 60;

/// Convierte días desde la época en año, mes y día del calendario gregoriano.
///
/// El año que se devuelve es el del año que empieza en marzo, salvo para enero y
/// febrero, donde se corrige: es el truco que hace que el bisiesto caiga al final
/// del año y el cálculo no necesite una rama para el 29 de febrero.
fn civil_from_days(days: i64) -> (i64, u64, u64) {
    let shifted = days + 719_468;
    let era = if shifted >= 0 {
        shifted
    } else {
        shifted - 146_096
    } / 146_097;
    // El resto es no negativo por construcción: `era` se ha elegido justo para
    // eso. Se convierte de forma explícita en vez de con `as`, que convertiría
    // un negativo en un número enorme sin avisar.
    let day_of_era = u64::try_from(shifted - era * 146_097).unwrap_or(0);
    let year_of_era =
        (day_of_era - day_of_era / 1_460 + day_of_era / 36_524 - day_of_era / 146_096) / 365;
    let raw_year = i64::try_from(year_of_era).unwrap_or(0) + era * 400;
    let day_of_year = day_of_era - (365 * year_of_era + year_of_era / 4 - year_of_era / 100);
    let shifted_month = (5 * day_of_year + 2) / 153;
    let day = day_of_year - (153 * shifted_month + 2) / 5 + 1;
    let month = if shifted_month < 10 {
        shifted_month + 3
    } else {
        shifted_month - 9
    };
    let year = if month <= 2 { raw_year + 1 } else { raw_year };
    (year, month, day)
}

/// Parte el tiempo en horas, minutos y segundos del día.
fn time_of_day(seconds: i64) -> (i64, i64, i64) {
    let within_day = seconds.rem_euclid(SECONDS_PER_DAY);
    (
        within_day / SECONDS_PER_HOUR,
        (within_day % SECONDS_PER_HOUR) / SECONDS_PER_MINUTE,
        within_day % SECONDS_PER_MINUTE,
    )
}

/// La hora del día, como `HH:MM`.
///
/// Es la forma que cabe en el eje de una gráfica.
#[must_use]
pub fn clock(seconds: i64) -> String {
    let (hour, minute, _) = time_of_day(seconds);
    format!("{hour:02}:{minute:02}")
}

/// La hora con segundos, como `HH:MM:SS`.
#[must_use]
pub fn clock_full(seconds: i64) -> String {
    let (hour, minute, second) = time_of_day(seconds);
    format!("{hour:02}:{minute:02}:{second:02}")
}

/// La marca completa, como `2026-09-20 14:03:07Z`.
#[must_use]
pub fn stamp(seconds: i64) -> String {
    let (year, month, day) = civil_from_days(seconds.div_euclid(SECONDS_PER_DAY));
    let (hour, minute, second) = time_of_day(seconds);
    format!("{year:04}-{month:02}-{day:02} {hour:02}:{minute:02}:{second:02}Z")
}

/// Solo la fecha, como `2026-09-20`.
#[must_use]
pub fn date(seconds: i64) -> String {
    let (year, month, day) = civil_from_days(seconds.div_euclid(SECONDS_PER_DAY));
    format!("{year:04}-{month:02}-{day:02}")
}

/// Fecha y hora cortas, como `09-20 14:03`, para columnas estrechas.
#[must_use]
pub fn short_stamp(seconds: i64) -> String {
    let (_, month, day) = civil_from_days(seconds.div_euclid(SECONDS_PER_DAY));
    let (hour, minute, _) = time_of_day(seconds);
    format!("{month:02}-{day:02} {hour:02}:{minute:02}")
}

/// Una duración en las dos unidades más grandes que la describan.
///
/// `3 h 12 min` y no `11520 s`: quien lee quiere saber el orden de magnitud, y
/// una cifra de cinco dígitos en segundos obliga a hacer la cuenta.
#[must_use]
pub fn duration(seconds: i64) -> String {
    if seconds < 0 {
        return format!("-{}", duration(-seconds));
    }
    if seconds < SECONDS_PER_MINUTE {
        return format!("{seconds} s");
    }
    let minutes = seconds / SECONDS_PER_MINUTE;
    if minutes < 60 {
        let rest = seconds % SECONDS_PER_MINUTE;
        return if rest == 0 {
            format!("{minutes} min")
        } else {
            format!("{minutes} min {rest} s")
        };
    }
    let hours = minutes / 60;
    if hours < 24 {
        let rest = minutes % 60;
        return if rest == 0 {
            format!("{hours} h")
        } else {
            format!("{hours} h {rest} min")
        };
    }
    let days = hours / 24;
    let rest = hours % 24;
    if rest == 0 {
        format!("{days} d")
    } else {
        format!("{days} d {rest} h")
    }
}

/// Cuánto hace que pasó algo, en palabras.
///
/// En futuro se marca: un reloj desajustado en el emisor produce marcas por
/// delante del presente, y llamar a eso «hace -3 min» sería esconder el síntoma
/// en vez de mostrarlo.
#[must_use]
pub fn relative(seconds: i64, now: i64) -> String {
    let elapsed = now - seconds;
    if elapsed < 0 {
        // Unos segundos de desvío entre el reloj del emisor y el de la consola
        // son normales y no significan nada. Avisar por ellos acostumbraría a
        // ignorar el aviso, y entonces el desvío grande —el que sí indica un
        // servidor mal puesto en hora— pasaría desapercibido.
        if -elapsed <= CLOCK_SKEW_TOLERANCE {
            return "ahora".to_owned();
        }
        return format!("en {} (reloj adelantado)", duration(-elapsed));
    }
    if elapsed < 5 {
        return "ahora".to_owned();
    }
    format!("hace {}", duration(elapsed))
}

/// Una cuenta con separadores de millares.
///
/// Con punto, que es lo que se lee en castellano. `1234567` y `1.234.567` son el
/// mismo número, pero solo el segundo se lee sin contar cifras.
#[must_use]
pub fn human_count(value: i64) -> String {
    let negative = value < 0;
    let digits = value.unsigned_abs().to_string();
    let mut out = String::with_capacity(digits.len() + digits.len() / 3 + 1);
    if negative {
        out.push('-');
    }
    let length = digits.len();
    for (index, ch) in digits.chars().enumerate() {
        if index > 0 && (length - index) % 3 == 0 {
            out.push('.');
        }
        out.push(ch);
    }
    out
}

/// Un porcentaje de una parte sobre un total, sin decimales.
///
/// Con total cero devuelve `0` y no una división imposible: un panel que no ha
/// recibido datos aún debe poder pintarse.
#[must_use]
pub fn percent(part: i64, total: i64) -> String {
    if total <= 0 {
        return "0 %".to_owned();
    }
    // `parte * 200 + total` sobre `2 * total` es el redondeo a medio entero, en
    // enteros. Evita la coma flotante y con ella la duda de si un 66,6 % se
    // muestra como 66 o como 67 según la plataforma.
    let ratio = part.saturating_mul(200).saturating_add(total) / (2 * total);
    format!("{ratio} %")
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]

    use super::*;

    /// 2026-09-20 14:03:07 UTC, calculado aparte y puesto aquí como ancla: si el
    /// algoritmo de fechas cambia, estas pruebas dicen cuál de las dos mitades se
    /// ha movido.
    const ANCHOR: i64 = 1_789_912_987;

    #[test]
    fn la_epoca_es_el_uno_de_enero_de_1970() {
        assert_eq!(stamp(0), "1970-01-01 00:00:00Z");
        assert_eq!(date(0), "1970-01-01");
        assert_eq!(clock(0), "00:00");
    }

    #[test]
    fn la_fecha_del_ancla_es_la_esperada() {
        assert_eq!(stamp(ANCHOR), "2026-09-20 14:03:07Z");
        assert_eq!(short_stamp(ANCHOR), "09-20 14:03");
        assert_eq!(clock_full(ANCHOR), "14:03:07");
    }

    #[test]
    fn el_veintinueve_de_febrero_se_trata_bien() {
        // El caso que rompe los cálculos de fecha hechos a mano. 2024 fue bisiesto
        // y 2023 no.
        assert_eq!(date(1_709_164_800), "2024-02-29");
        assert_eq!(date(1_709_251_200), "2024-03-01");
        assert_eq!(date(1_677_628_800), "2023-03-01");
    }

    #[test]
    fn el_cambio_de_ano_no_se_atrasa() {
        // 2025-12-31 23:59:59 UTC y el segundo siguiente.
        assert_eq!(stamp(1_767_225_599), "2025-12-31 23:59:59Z");
        assert_eq!(stamp(1_767_225_600), "2026-01-01 00:00:00Z");
    }

    #[test]
    fn los_anos_de_cuatrocientos_cierran_el_ciclo() {
        // El calendario gregoriano no es bisiesto en los años divisibles por cien
        // salvo los divisibles por cuatrocientos. 2000 lo fue y 1900 no.
        assert_eq!(date(-2_203_891_200), "1900-03-01");
        assert_eq!(date(-2_203_977_600), "1900-02-28");
        assert_eq!(date(951_782_400), "2000-02-29");
    }

    #[test]
    fn la_hora_del_dia_no_se_sale_de_rango() {
        for offset in 0..SECONDS_PER_DAY {
            let (hour, minute, second) = time_of_day(offset);
            assert!(hour < 24 && minute < 60 && second < 60, "offset {offset}");
        }
    }

    #[test]
    fn las_duraciones_usan_las_dos_unidades_que_importan() {
        assert_eq!(duration(7), "7 s");
        assert_eq!(duration(60), "1 min");
        assert_eq!(duration(95), "1 min 35 s");
        assert_eq!(duration(3_600), "1 h");
        assert_eq!(duration(11_520), "3 h 12 min");
        assert_eq!(duration(86_400), "1 d");
        assert_eq!(duration(90_000), "1 d 1 h");
    }

    #[test]
    fn una_duracion_negativa_se_lee_como_negativa() {
        assert_eq!(duration(-95), "-1 min 35 s");
    }

    #[test]
    fn el_relativo_senal_un_reloj_adelantado_en_lugar_de_esconderlo() {
        // Un emisor con el reloj desajustado produce marcas en el futuro. Decir
        // «hace -3 min» taparía el síntoma; la consola debe señalarlo.
        assert_eq!(relative(1_000, 1_000), "ahora");
        assert_eq!(relative(1_003, 1_000), "ahora");
        assert_eq!(relative(700, 1_000), "hace 5 min");
        // Un desvío de segundos es ruido y no se señala...
        assert_eq!(relative(1_030, 1_000), "ahora");
        // ...pero uno grande sí, porque indica un servidor mal puesto en hora.
        assert!(relative(2_000, 1_000).contains("reloj adelantado"));
        // El borde exacto: hasta la tolerancia es ruido, un segundo más ya no.
        assert_eq!(relative(1_000 + CLOCK_SKEW_TOLERANCE, 1_000), "ahora");
        assert!(relative(1_000 + CLOCK_SKEW_TOLERANCE + 1, 1_000).contains("adelantado"));
    }

    #[test]
    fn las_cuentas_llevan_separador_de_millares() {
        assert_eq!(human_count(0), "0");
        assert_eq!(human_count(999), "999");
        assert_eq!(human_count(1_000), "1.000");
        assert_eq!(human_count(1_234_567), "1.234.567");
        assert_eq!(human_count(-1_234), "-1.234");
    }

    #[test]
    fn el_porcentaje_de_cero_no_divide_entre_cero() {
        // Un panel recién abierto no ha recibido datos y aun así debe pintarse.
        assert_eq!(percent(0, 0), "0 %");
        assert_eq!(percent(5, 0), "0 %");
        assert_eq!(percent(1, 4), "25 %");
        assert_eq!(percent(1, 3), "33 %");
        assert_eq!(percent(2, 3), "67 %");
    }

    #[test]
    fn el_relojo_cabe_en_un_eje() {
        // Cinco caracteres: es lo que cabe entre dos marcas de un eje de ochenta
        // columnas sin solaparse.
        assert_eq!(clock(ANCHOR).len(), 5);
        assert_eq!(short_stamp(ANCHOR).len(), 11);
    }
}
