//! Las gráficas: series temporales, barras y histogramas.
//!
//! Todo lo de aquí son funciones puras de números a celdas. No consultan la base
//! de datos ni saben qué es un incidente: reciben cuentas y las dibujan. Eso las
//! hace probables sin levantar nada, que es lo que permite afirmar que un pico se
//! dibuja como un pico.
//!
//! # Escala
//!
//! Las barras se escalan contra el **máximo de lo que se está mostrando**, no
//! contra un máximo absoluto. Es una decisión con trampa y conviene tenerla
//! presente: si en la ventana solo ha habido dos avisos, se dibujarán a tamaño
//! completo y parecerán una incidencia. Por eso cada gráfica lleva su cifra al
//! lado —la forma orienta, el número informa.

use super::screen::{Rect, Screen, Style};
use super::theme::{BARS, FULL_BLOCK, LIGHT_SHADE};

/// Una serie temporal de una línea, como las de los monitores.
///
/// Devuelve una cadena de `width` caracteres. Si hay más valores que columnas se
/// **agrupan sumando**, no se muestrean: muestrear una serie de errores puede
/// dejar fuera justamente el pico que se está buscando, y en una consola de
/// diagnóstico ese es el peor fallo posible.
///
/// Si hay menos valores que columnas se alinean a la derecha, que es como se lee
/// una serie que aún está llegando.
#[must_use]
pub fn sparkline(values: &[i64], width: usize) -> String {
    if width == 0 || values.is_empty() {
        return String::new();
    }
    let grouped = group_sum(values, width);
    let peak = grouped.iter().copied().max().unwrap_or(0);
    if peak <= 0 {
        return BARS[0].to_string().repeat(grouped.len());
    }
    grouped
        .iter()
        .map(|value| BARS[scale_index(*value, peak, BARS.len())])
        .collect()
}

/// Estira los valores para que ocupen todo el ancho disponible.
///
/// Cada valor pasa a ocupar varias columnas cuando hay más columnas que valores,
/// y varias columnas se agrupan en un valor cuando hay más valores que columnas.
/// Es lo que necesita un histograma: la serie debe cruzar el panel entero, porque
/// lo que se lee en él es la forma a lo largo del tiempo.
///
/// Se diferencia de [`group_sum`] en el caso corto: aquella alinea a la derecha
/// (correcto para una chispa que aún está llegando) y esta reparte.
fn spread(values: &[i64], width: usize) -> Vec<i64> {
    let width = width.max(1);
    if values.is_empty() {
        return vec![0; width];
    }
    if values.len() > width {
        return group_sum(values, width);
    }
    let mut out = vec![0_i64; width];
    for column in 0..width {
        let index = column * values.len() / width;
        if let (Some(slot), Some(value)) = (out.get_mut(column), values.get(index)) {
            *slot = *value;
        }
    }
    out
}

/// Reparte los valores en `buckets` grupos sumando.
///
/// Si caben todos, cada uno va en su grupo y el resto queda a cero por la
/// izquierda, para que la serie conserve su posición en el tiempo.
fn group_sum(values: &[i64], buckets: usize) -> Vec<i64> {
    let buckets = buckets.max(1);
    if values.len() <= buckets {
        let mut out = vec![0_i64; buckets];
        let offset = buckets - values.len();
        for (index, value) in values.iter().enumerate() {
            out[offset + index] = *value;
        }
        return out;
    }
    // Más valores que columnas: se agrupan sumando. El reparto usa la proporción
    // del índice para que todos los valores caigan en algún grupo y ninguno se
    // pierda por redondeo.
    let mut out = vec![0_i64; buckets];
    for (index, value) in values.iter().enumerate() {
        let bucket = index * buckets / values.len();
        if let Some(slot) = out.get_mut(bucket) {
            *slot += *value;
        }
    }
    out
}

/// En qué escalón de la escala cae un valor, dado el máximo.
///
/// El cero siempre cae en el escalón más bajo y el máximo siempre en el más
/// alto: sin esa garantía, una serie con un solo pico dibujaría el pico a media
/// altura y el resto invisible.
fn scale_index(value: i64, peak: i64, steps: usize) -> usize {
    if peak <= 0 || value <= 0 || steps == 0 {
        return 0;
    }
    let top = steps - 1;
    if value >= peak {
        return top;
    }
    usize::try_from(
        scale(value, peak, i64::try_from(steps).unwrap_or(1))
            .clamp(0, i64::try_from(top).unwrap_or(0)),
    )
    .unwrap_or(0)
}

/// Escala `value` contra `peak` dentro de un tramo de `span`, redondeando.
///
/// Aritmética entera y no proporciones en coma flotante. No es puritanismo del
/// lint: una cuenta de incidentes cabe en un `i64` con margen de sobra, y así el
/// escalón que le toca a un valor no depende de cómo redondee la coma flotante,
/// que es distinto entre plataformas. Dos consolas mirando los mismos datos deben
/// dibujar el mismo pico.
fn scale(value: i64, peak: i64, span: i64) -> i64 {
    if peak <= 0 || span <= 0 {
        return 0;
    }
    let numerator = value.saturating_mul(span).saturating_mul(2);
    numerator.saturating_add(peak) / (2 * peak)
}

/// Escala hacia arriba: cualquier resto cuenta como una unidad más.
///
/// Es lo que necesita la altura de una columna del histograma, donde redondear
/// hacia abajo haría desaparecer un intervalo con un solo incidente al lado de
/// otro con cincuenta —y ese incidente único es justamente el que se busca.
fn scale_up(value: i64, peak: i64, span: i64) -> i64 {
    if peak <= 0 || span <= 0 {
        return 0;
    }
    let numerator = value.saturating_mul(span).saturating_add(peak - 1);
    numerator / peak
}

/// Dibuja un histograma apilado por niveles.
///
/// Cada columna es un intervalo de tiempo y su altura la cuenta de incidentes,
/// partida por niveles de más grave a menos grave: el `ERROR` abajo, para que una
/// columna con errores se reconozca por tener la base roja aunque el total sea
/// pequeño.
///
/// `series` lleva una entrada por nivel, todas con el mismo número de intervalos,
/// en el orden en que se quieren apilar de abajo arriba.
pub fn stacked_histogram(
    screen: &mut Screen,
    area: Rect,
    series: &[(&str, Vec<i64>)],
    style_of: impl Fn(&str) -> Style,
) {
    if area.w == 0 || area.h == 0 || series.is_empty() {
        return;
    }
    let buckets = series[0].1.len();
    if buckets == 0 {
        return;
    }
    // Se reparte a lo ancho del panel y no se alinea a la derecha como la
    // chispa: un histograma con cuarenta columnas vacías delante del dato parece
    // un fallo de dibujo, y además esconde cuánto intervalo cubre cada columna.
    let totals: Vec<i64> = (0..buckets)
        .map(|index| {
            series
                .iter()
                .map(|(_, values)| values.get(index).copied().unwrap_or(0))
                .sum()
        })
        .collect();
    let grouped = spread(&totals, area.w);
    let peak_grouped = grouped.iter().copied().max().unwrap_or(0);

    for column in 0..area.w {
        let total = grouped.get(column).copied().unwrap_or(0);
        if peak_grouped <= 0 || total <= 0 {
            continue;
        }
        // Altura en filas: al menos una si hay algo, o un intervalo con un solo
        // incidente en una gráfica alta desaparecería.
        let rows = i64::try_from(area.h).unwrap_or(1);
        let height =
            usize::try_from(scale_up(total, peak_grouped, rows).clamp(1, rows)).unwrap_or(1);

        // Reparto por niveles, de abajo arriba, proporcional a lo que aporta cada
        // uno al total de esta columna.
        let mut remaining = height;
        let mut row = area.y + area.h;
        for (level, values) in series {
            let share = values.get(column).copied().unwrap_or(0);
            if share <= 0 || remaining == 0 {
                continue;
            }
            let rows = i64::try_from(height).unwrap_or(0);
            let portion = usize::try_from(scale(share, total, rows).clamp(0, rows)).unwrap_or(0);
            let portion = portion.min(remaining);
            for _ in 0..portion {
                row -= 1;
                screen.put(area.x + column, row, FULL_BLOCK, style_of(level));
            }
            remaining -= portion;
        }
        // Lo que sobre por redondeo se rellena con el nivel más grave presente,
        // porque perder altura en la base es perder la señal que importa.
        while remaining > 0 {
            row -= 1;
            let level = series
                .iter()
                .find(|(_, values)| values.get(column).copied().unwrap_or(0) > 0)
                .map_or("", |(name, _)| *name);
            screen.put(area.x + column, row, FULL_BLOCK, style_of(level));
            remaining -= 1;
        }
    }
}

/// Una entrada de una clasificación: etiqueta y cuenta.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RankedEntry {
    /// La etiqueta, normalmente el componente que produjo los incidentes.
    pub label: String,
    /// Cuántos.
    pub count: i64,
}

/// Dibuja una clasificación como barras horizontales.
///
/// Cada fila lleva la etiqueta recortada, la barra y la cifra. La cifra va
/// **siempre**, aunque la barra ocupe todo el ancho: una barra sin número es una
/// afirmación sin evidencia, y aquí las decisiones se toman sobre cuentas.
pub fn ranked_bars(
    screen: &mut Screen,
    area: Rect,
    entries: &[RankedEntry],
    style: Style,
    bar_style: Style,
) {
    if area.w == 0 || area.h == 0 {
        return;
    }
    let peak = entries.iter().map(|entry| entry.count).max().unwrap_or(0);
    // Se reserva sitio para la cifra más ancha y un separador; el resto se reparte
    // entre etiqueta y barra a partes desiguales, porque una etiqueta cortada a la
    // mitad no identifica el componente.
    let count_width = entries
        .iter()
        .map(|entry| entry.count.to_string().len())
        .max()
        .unwrap_or(1)
        .max(1);
    let label_width = (area.w / 3).min(area.w.saturating_sub(count_width + 3));
    let bar_width = area.w.saturating_sub(label_width + count_width + 2);

    for (index, entry) in entries.iter().enumerate().take(area.h) {
        let y = area.y + index;
        screen.text_in(Rect::at(area.x, y, label_width, 1), &entry.label, style);
        let span = i64::try_from(bar_width).unwrap_or(0);
        let filled = if peak <= 0 || entry.count <= 0 {
            0
        } else {
            usize::try_from(scale(entry.count, peak, span).clamp(0, span)).unwrap_or(0)
        };
        let bar_x = area.x + label_width + 1;
        for offset in 0..bar_width {
            let ch = if offset < filled {
                FULL_BLOCK
            } else {
                LIGHT_SHADE
            };
            screen.put(bar_x + offset, y, ch, bar_style);
        }
        let number = entry.count.to_string();
        // El ancho va en una variable llamada `width` porque es el nombre que
        // busca la sintaxis de relleno de `format!`.
        let width = count_width;
        screen.text(
            bar_x + bar_width + 1,
            y,
            &format!("{number:>width$}"),
            style,
        );
    }
}

/// Dibuja el eje de tiempos bajo un histograma: principio, mitad y fin.
///
/// Solo tres marcas y a propósito. Un eje con doce etiquetas en ochenta columnas
/// es ilegible, y lo que se necesita saber de una serie temporal es qué intervalo
/// cubre y dónde está el pico, no leer la hora de cada columna.
pub fn time_axis(screen: &mut Screen, area: Rect, from: i64, to: i64, style: Style) {
    if area.w < 12 {
        return;
    }
    let labels = [
        (0, super::format::clock(from)),
        // `from + (to - from) / 2` y no `(from + to) / 2`: sumar dos marcas de
        // época desborda un `i64` antes de lo que parece.
        (area.w / 2, super::format::clock(from + (to - from) / 2)),
        (area.w.saturating_sub(1), super::format::clock(to)),
    ];
    // De derecha a izquierda: si las etiquetas se solapan en un terminal estrecho,
    // se prefiere conservar el principio y el final, que son los que dicen qué
    // ventana se está mirando.
    for (offset, label) in labels.into_iter().rev() {
        let x = if offset == area.w.saturating_sub(1) {
            area.x + offset + 1 - label.len().min(offset + 1)
        } else {
            area.x + offset
        };
        screen.text(x, area.y, &label, style);
    }
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]

    use super::*;
    use crate::ui::screen::Style;

    const PLAIN: Style = Style::PLAIN;

    #[test]
    fn el_pico_se_dibuja_alto_y_los_valles_bajos() {
        let line = sparkline(&[0, 0, 9, 0, 0], 5);
        assert_eq!(line.chars().nth(2), Some('█'), "{line}");
        assert_eq!(line.chars().next(), Some('▁'), "{line}");
    }

    #[test]
    fn el_maximo_llega_al_bloque_entero() {
        // Sin esta garantía, el pico de una serie se dibujaría a media altura y
        // parecería que hay margen donde no lo hay.
        assert!(sparkline(&[1, 2, 3, 4], 4).ends_with('█'));
        assert!(sparkline(&[100], 1).ends_with('█'));
    }

    #[test]
    fn agrupar_suma_en_lugar_de_muestrear() {
        // Muestrear una serie de errores puede dejar fuera el pico, que es justo
        // lo que se viene a buscar. Se comprueba que nada se pierde: la suma total
        // de los grupos es la suma de los valores.
        let values: Vec<i64> = (0..60)
            .map(|index| if index == 37 { 50 } else { 1 })
            .collect();
        let grouped = group_sum(&values, 10);
        assert_eq!(grouped.iter().sum::<i64>(), values.iter().sum::<i64>());
        assert!(
            grouped.iter().copied().max().unwrap_or(0) > 10,
            "el pico del intervalo 37 debe notarse: {grouped:?}"
        );
    }

    #[test]
    fn estirar_llena_todo_el_ancho() {
        // Cuatro valores en doce columnas: cada uno ocupa tres. Si se alinearan a
        // la derecha quedarían ocho columnas vacías delante y el histograma
        // parecería roto.
        let stretched = spread(&[1, 2, 3, 4], 12);
        assert_eq!(stretched.len(), 12);
        assert_eq!(&stretched[0..3], &[1, 1, 1]);
        assert_eq!(&stretched[9..12], &[4, 4, 4]);
        assert!(stretched.iter().all(|value| *value > 0), "{stretched:?}");
    }

    #[test]
    fn estirar_agrupa_cuando_hay_mas_valores_que_columnas() {
        let values: Vec<i64> = (0..40).map(i64::from).collect();
        let stretched = spread(&values, 10);
        assert_eq!(stretched.len(), 10);
        // Nada se pierde al agrupar.
        assert_eq!(stretched.iter().sum::<i64>(), values.iter().sum::<i64>());
    }

    #[test]
    fn una_serie_corta_se_alinea_a_la_derecha() {
        // Una serie que aún está llegando se lee de izquierda a derecha; si se
        // alineara a la izquierda parecería que los datos nuevos son los viejos.
        let grouped = group_sum(&[1, 2, 3], 5);
        assert_eq!(grouped, vec![0, 0, 1, 2, 3]);
    }

    #[test]
    fn una_serie_vacia_o_de_ancho_cero_no_pinta_nada() {
        assert_eq!(sparkline(&[], 10), "");
        assert_eq!(sparkline(&[1, 2, 3], 0), "");
    }

    #[test]
    fn una_serie_todo_ceros_es_plana_y_no_desaparece() {
        // Una línea vacía y una línea de ceros son cosas distintas: la primera
        // dice «no hay datos» y la segunda «los hay y son cero».
        assert_eq!(sparkline(&[0, 0, 0], 3), "▁▁▁");
    }

    #[test]
    fn las_barras_llevan_su_cifra_aunque_llenen_todo() {
        let mut canvas = Screen::new(30, 2);
        ranked_bars(
            &mut canvas,
            Rect::new(30, 2),
            &[
                RankedEntry {
                    label: "api".to_owned(),
                    count: 40,
                },
                RankedEntry {
                    label: "seguridad".to_owned(),
                    count: 7,
                },
            ],
            PLAIN,
            PLAIN,
        );
        let first = canvas.row_text(0);
        assert!(first.contains("api"), "{first}");
        assert!(first.trim_end().ends_with('0'), "falta la cifra: {first}");
        assert!(first.contains('█'), "falta la barra: {first}");
    }

    #[test]
    fn una_barra_de_cero_se_ve_vacia_pero_se_numera() {
        let mut canvas = Screen::new(24, 1);
        ranked_bars(
            &mut canvas,
            Rect::new(24, 1),
            &[RankedEntry {
                label: "nada".to_owned(),
                count: 0,
            }],
            PLAIN,
            PLAIN,
        );
        let row = canvas.row_text(0);
        assert!(!row.contains('█'), "no debe haber barra llena: {row}");
        assert!(row.contains('0'), "el cero debe escribirse: {row}");
    }

    #[test]
    fn las_barras_no_desbordan_el_area() {
        // Un componente con un nombre larguísimo no debe empujar la barra fuera
        // del panel y comerse el borde.
        let mut canvas = Screen::new(20, 1);
        ranked_bars(
            &mut canvas,
            Rect::new(20, 1),
            &[RankedEntry {
                label: "un-componente-con-un-nombre-descomunal".to_owned(),
                count: 5,
            }],
            PLAIN,
            PLAIN,
        );
        assert_eq!(canvas.row_text(0).chars().count(), 20);
    }

    #[test]
    fn el_histograma_apila_los_niveles_con_el_error_abajo() {
        let mut canvas = Screen::new(4, 3);
        stacked_histogram(
            &mut canvas,
            Rect::new(4, 3),
            &[("ERROR", vec![3, 0, 0, 0]), ("INFO", vec![1, 0, 0, 0])],
            |_| PLAIN,
        );
        // La columna del pico llega arriba del todo.
        assert_eq!(canvas.char_at(0, 0), '█');
        assert_eq!(canvas.char_at(0, 2), '█');
        // Y las columnas sin datos quedan vacías, no a cero de altura.
        assert_eq!(canvas.char_at(1, 2), ' ');
    }

    #[test]
    fn un_intervalo_con_un_solo_incidente_no_desaparece() {
        // En una gráfica alta, redondear hacia abajo haría invisible un pico de
        // un solo error al lado de otro de cincuenta, y ese error es justo el que
        // se está buscando.
        let mut canvas = Screen::new(2, 5);
        stacked_histogram(
            &mut canvas,
            Rect::new(2, 5),
            &[("ERROR", vec![1, 50])],
            |_| PLAIN,
        );
        assert_eq!(canvas.char_at(0, 4), '█', "el intervalo pequeño debe verse");
    }

    #[test]
    fn un_histograma_sin_datos_no_pinta_nada() {
        let mut canvas = Screen::new(4, 3);
        stacked_histogram(
            &mut canvas,
            Rect::new(4, 3),
            &[("ERROR", vec![0, 0])],
            |_| PLAIN,
        );
        assert_eq!(canvas.to_text().trim(), "");
        stacked_histogram(&mut canvas, Rect::new(4, 3), &[], |_| PLAIN);
        stacked_histogram(&mut canvas, Rect::new(4, 3), &[("ERROR", vec![])], |_| {
            PLAIN
        });
    }

    #[test]
    fn el_histograma_no_se_sale_del_area() {
        let mut canvas = Screen::new(6, 4);
        stacked_histogram(
            &mut canvas,
            Rect::at(1, 1, 4, 2),
            &[("ERROR", vec![1, 2, 3, 4, 5, 6, 7, 8])],
            |_| PLAIN,
        );
        // Nada fuera del rectángulo pedido.
        assert_eq!(canvas.char_at(0, 0), ' ');
        assert_eq!(canvas.char_at(5, 3), ' ');
        assert_eq!(canvas.char_at(0, 3), ' ');
    }

    #[test]
    fn el_eje_de_tiempos_marca_principio_y_fin() {
        let mut canvas = Screen::new(30, 1);
        // 2026-09-20 00:00:00 UTC y una hora después.
        time_axis(
            &mut canvas,
            Rect::new(30, 1),
            1_789_948_800,
            1_789_952_400,
            PLAIN,
        );
        let row = canvas.row_text(0);
        assert!(row.contains("00:00"), "{row}");
        assert!(row.contains("01:00"), "{row}");
    }

    #[test]
    fn el_eje_no_se_dibuja_si_no_cabe() {
        // Tres etiquetas de cinco caracteres en ocho columnas se solaparían y
        // acabarían diciendo una hora que no es ninguna de las tres.
        let mut canvas = Screen::new(8, 1);
        time_axis(
            &mut canvas,
            Rect::new(8, 1),
            1_789_948_800,
            1_789_952_400,
            PLAIN,
        );
        assert_eq!(canvas.row_text(0), "        ");
    }
}
