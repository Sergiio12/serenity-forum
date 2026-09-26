//! Cuadro de mando de ejemplo, para ver la interfaz sin levantar el servicio.
//!
//! ```sh
//! cargo run --example demo            # composición completa
//! cargo run --example demo -- --ansi  # con color, para un terminal de verdad
//! ```
//!
//! Existe por dos razones. La primera es obvia: permite mirar la consola sin base
//! de datos ni puerto. La segunda es la importante —**es una prueba de humo de la
//! composición**: si un panel se sale de su borde, si una gráfica se come el
//! recuadro o si dos columnas se solapan, se ve aquí de un vistazo, y las pruebas
//! unitarias solo cubren cada pieza por separado.
//!
//! Los datos son inventados y se dice en la cabecera. Una consola de diagnóstico
//! que muestre datos de ejemplo sin marcarlos como tales es peor que ninguna.

use audit_rs::ui::ansi;
use audit_rs::ui::charts::{RankedEntry, ranked_bars, stacked_histogram};
use audit_rs::ui::format::{clock, human_count, stamp};
use audit_rs::ui::screen::{BLUE, Border, Rect, Screen, Style};
use audit_rs::ui::theme::{
    bad, emphasis, focused_border, good, header, level_color, level_glyph, muted, open,
    panel_border, panel_title, resolved, text,
};

/// Ancho del cuadro de mando.
const WIDTH: usize = 104;
/// Alto del cuadro de mando.
const HEIGHT: usize = 26;

/// Marca de tiempo de la captura de ejemplo: 2026-09-20 14:03:07 UTC.
const NOW: i64 = 1_789_912_987;
/// Principio de la ventana mostrada, una hora antes.
const FROM: i64 = NOW - 3_600;

/// Una fila de la tabla de incidentes.
struct Row {
    id: i64,
    level: &'static str,
    source: &'static str,
    message: &'static str,
    at: i64,
    open: bool,
}

/// Los incidentes de ejemplo.
const ROWS: &[Row] = &[
    Row {
        id: 1041,
        level: "ERROR",
        source: "api",
        message: "NullPointerException en ThreadService.findBySlug",
        at: NOW - 74,
        open: true,
    },
    Row {
        id: 1040,
        level: "ERROR",
        source: "api",
        message: "Timeout al leer de la base de datos (30 s)",
        at: NOW - 210,
        open: true,
    },
    Row {
        id: 1039,
        level: "WARN",
        source: "security",
        message: "Permiso insuficiente: admin.permissions",
        at: NOW - 402,
        open: true,
    },
    Row {
        id: 1038,
        level: "ERROR",
        source: "api",
        message: "ConstraintViolationException: posts.thread_id",
        at: NOW - 655,
        open: false,
    },
    Row {
        id: 1037,
        level: "WARN",
        source: "security",
        message: "Inicio de sesión fallido para operador desconocido",
        at: NOW - 913,
        open: false,
    },
    Row {
        id: 1036,
        level: "INFO",
        source: "emisor",
        message: "Lote de 32 señales entregado en 41 ms",
        at: NOW - 1_204,
        open: false,
    },
    Row {
        id: 1035,
        level: "ERROR",
        source: "api",
        message: "HttpMessageNotReadableException en /api/threads",
        at: NOW - 1_880,
        open: false,
    },
];

fn main() {
    let ansi_output = std::env::args().any(|argument| argument == "--ansi");
    let mut canvas = Screen::new(WIDTH, HEIGHT);
    canvas.clear(text());
    draw(&mut canvas);

    if ansi_output {
        print!("{}", ansi::render(&canvas));
        println!();
    } else {
        println!("{}", canvas.to_text());
    }
}

/// Compone el cuadro de mando entero sobre el lienzo.
fn draw(canvas: &mut Screen) {
    header_bar(canvas);

    let body = Rect::at(0, 2, WIDTH, HEIGHT - 4);
    let (left_column, right_column) = body.split_cols(34);

    draw_summary(canvas, left_column.split_rows(7).0);
    draw_sources(canvas, left_column.split_rows(7).1);
    let (timeline_area, table_area) = right_column.split_rows(9);
    draw_timeline(canvas, timeline_area);
    draw_table(canvas, table_area);

    footer(canvas);
}

/// La cabecera: qué se está mirando y desde cuándo.
fn header_bar(canvas: &mut Screen) {
    canvas.text(1, 0, "SERENITY · AUDITORÍA TÉCNICA", panel_title());
    canvas.text(36, 0, "datos de ejemplo", muted().underline());
    let right = format!("{}  ·  ventana 1 h", stamp(NOW));
    canvas.text(WIDTH - right.chars().count() - 1, 0, &right, muted());
    canvas.hline(0, 1, WIDTH, '─', panel_border());
}

/// Las cuatro cifras que se miran antes que nada.
fn draw_summary(canvas: &mut Screen, area: Rect) {
    canvas.titled_border(area, "Resumen", Border::ROUNDED, panel_border());
    let inner = area.inner();
    let entries: [(&str, &str, Style); 4] = [
        ("Total", "12.480", text()),
        ("Abiertos", "7", open()),
        ("Errores 24 h", "312", bad()),
        ("Resueltos hoy", "305", good()),
    ];
    for (index, (label, value, style)) in entries.iter().enumerate() {
        let y = inner.y + index;
        canvas.text(inner.x + 1, y, label, muted());
        canvas.text(
            inner.x + inner.w - 1 - value.chars().count(),
            y,
            value,
            emphasis().fg(style.fg),
        );
    }
}

/// De dónde vienen los incidentes.
fn draw_sources(canvas: &mut Screen, area: Rect) {
    canvas.titled_border(area, "Fuentes", Border::ROUNDED, panel_border());
    let inner = area.inner();
    ranked_bars(
        canvas,
        Rect::at(inner.x, inner.y, inner.w, inner.h),
        &[
            RankedEntry {
                label: "api".to_owned(),
                count: 287,
            },
            RankedEntry {
                label: "security".to_owned(),
                count: 19,
            },
            RankedEntry {
                label: "emisor".to_owned(),
                count: 4,
            },
            RankedEntry {
                label: "base".to_owned(),
                count: 2,
            },
        ],
        text(),
        Style::PLAIN.fg(audit_rs::ui::screen::Color::Ansi(BLUE)),
    );
}

/// La serie temporal, que es lo que dice si algo está pasando ahora.
fn draw_timeline(canvas: &mut Screen, area: Rect) {
    canvas.titled_border(
        area,
        "Última hora · apilado por nivel",
        Border::ROUNDED,
        focused_border(),
    );
    let inner = area.inner();
    let (chart, axis) = inner.split_rows(inner.h.saturating_sub(1));

    // Veinte intervalos de tres minutos. Los datos son inventados pero con forma
    // de verdad: un pico de errores con avisos alrededor, que es lo que se ve
    // cuando algo se rompe.
    let buckets = 20;
    let errors: Vec<i64> = (0..buckets)
        .map(|index| {
            if index == 13 {
                34
            } else if index == 14 {
                11
            } else {
                index % 3
            }
        })
        .collect();
    let warns: Vec<i64> = (0..buckets)
        .map(|index| if index == 13 { 9 } else { (index * 7) % 5 })
        .collect();
    let infos: Vec<i64> = (0..buckets).map(|index| (index * 3) % 4).collect();

    stacked_histogram(
        canvas,
        Rect::at(chart.x, chart.y, chart.w, chart.h),
        &[("ERROR", errors), ("WARN", warns), ("INFO", infos)],
        |level| Style::PLAIN.fg(level_color(level)),
    );
    audit_rs::ui::charts::time_axis(
        canvas,
        Rect::at(axis.x, axis.y, axis.w, 1),
        FROM,
        NOW,
        muted(),
    );
}

/// La tabla de incidentes, con la fila seleccionada.
fn draw_table(canvas: &mut Screen, area: Rect) {
    canvas.titled_border(
        area,
        "Incidencias · ERROR y WARN sin resolver primero",
        Border::ROUNDED,
        panel_border(),
    );
    let inner = area.inner();

    // Las columnas de ancho fijo se declaran primero y el mensaje se lleva lo que
    // quede. Hacerlo al revés —ancho fijo para el mensaje— es lo que rompe la tabla
    // en cuanto el panel es más estrecho de lo que se supuso al escribirla: las
    // últimas columnas se salen y se comen el borde, y lo hacen en silencio.
    let fixed = [6, 2, 11, 7, 9];
    let separators = fixed.len();
    let message_width = inner
        .w
        .saturating_sub(fixed.iter().sum::<usize>() + separators)
        .max(8);
    let widths = [
        fixed[0],
        fixed[1],
        fixed[2],
        message_width,
        fixed[3],
        fixed[4],
    ];
    let labels = ["ID", "", "FUENTE", "MENSAJE", "HORA", "ESTADO"];
    let mut x = inner.x;
    for (width, label) in widths.iter().zip(labels.iter()) {
        if !label.is_empty() {
            canvas.text(x, inner.y, label, header());
        }
        x += width + 1;
    }
    canvas.hline(inner.x, inner.y + 1, inner.w, '─', panel_border());

    let selected_row = 0;
    for (index, row) in ROWS.iter().enumerate() {
        let y = inner.y + 2 + index;
        if y >= inner.y + inner.h {
            break;
        }
        let style = if index == selected_row {
            audit_rs::ui::theme::selected()
        } else {
            text()
        };
        // Se pinta el fondo de la fila entera: una selección que solo invierte el
        // texto parece un cursor, no una fila marcada.
        if index == selected_row {
            canvas.fill(Rect::at(inner.x, y, inner.w, 1), style);
        }
        let mut x = inner.x;
        x += write_cell(
            canvas,
            x,
            y,
            widths[0],
            &row.id.to_string(),
            style.dim(),
            false,
        );
        x += write_cell(
            canvas,
            x,
            y,
            widths[1],
            &level_glyph(row.level).to_string(),
            style.fg(level_color(row.level)).bold(),
            true,
        );
        x += write_cell(canvas, x, y, widths[2], row.source, style.dim(), false);
        x += write_cell(canvas, x, y, widths[3], row.message, style, false);
        x += write_cell(canvas, x, y, widths[4], &clock(row.at), style.dim(), false);
        write_cell(
            canvas,
            x,
            y,
            widths[5],
            if row.open { "ABIERTO" } else { "cerrado" },
            if row.open { open() } else { resolved() },
            false,
        );
    }
}

/// Escribe una celda y devuelve cuántas columnas ha ocupado.
///
/// `centered` existe para el glifo de nivel, que en dos columnas queda mejor
/// centrado que pegado a la izquierda.
fn write_cell(
    canvas: &mut Screen,
    x: usize,
    y: usize,
    width: usize,
    value: &str,
    style: Style,
    centered: bool,
) -> usize {
    let used = value.chars().count().min(width);
    let offset = if centered && used < width {
        (width - used) / 2
    } else {
        0
    };
    canvas.text_in(Rect::at(x + offset, y, width, 1), value, style);
    width + 1
}

/// El pie: qué teclas hacen qué.
fn footer(canvas: &mut Screen) {
    canvas.hline(0, HEIGHT - 2, WIDTH, '─', panel_border());
    let hints = [
        ("q", "salir"),
        ("r", "refrescar"),
        ("f", "filtrar"),
        ("↑↓", "mover"),
        ("enter", "detalle"),
        ("x", "resolver"),
    ];
    let mut x = 1;
    for (key, action) in hints {
        canvas.text(x, HEIGHT - 1, key, emphasis());
        x += key.chars().count();
        canvas.text(x, HEIGHT - 1, " ", text());
        canvas.text(x + 1, HEIGHT - 1, action, muted());
        x += action.chars().count() + 3;
    }
    let right = format!("{} incidentes", human_count(12_480));
    canvas.text(
        WIDTH - right.chars().count() - 1,
        HEIGHT - 1,
        &right,
        emphasis(),
    );
}

/// Comprueba que la composición no se rompe, que es lo que las pruebas de cada
/// pieza por separado no pueden ver.
#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]

    use super::*;

    fn composed() -> Screen {
        let mut canvas = Screen::new(WIDTH, HEIGHT);
        canvas.clear(text());
        draw(&mut canvas);
        canvas
    }

    #[test]
    fn la_composicion_cabe_en_el_lienzo() {
        let canvas = composed();
        assert_eq!(canvas.width(), WIDTH);
        assert_eq!(canvas.to_text().lines().count(), HEIGHT);
    }

    #[test]
    fn los_bordes_de_los_paneles_sobreviven_al_contenido() {
        // Es el fallo que más se repite al componer: una gráfica o una tabla que
        // se alarga una columna y se come el borde derecho del panel.
        let canvas = composed();
        let body = Rect::at(0, 2, WIDTH, HEIGHT - 4);
        let (left_column, right_column) = body.split_cols(34);
        for (area, name) in [
            (left_column.split_rows(7).0, "Resumen"),
            (left_column.split_rows(7).1, "Fuentes"),
            (right_column.split_rows(9).0, "Última hora"),
            (right_column.split_rows(9).1, "Incidencias"),
        ] {
            assert_eq!(canvas.char_at(area.x, area.y), '╭', "esquina de {name}");
            assert_eq!(
                canvas.char_at(area.x + area.w - 1, area.y),
                '╮',
                "esquina derecha de {name}"
            );
            assert_eq!(
                canvas.char_at(area.x + area.w - 1, area.y + area.h - 1),
                '╯',
                "esquina inferior de {name}"
            );
        }
    }

    #[test]
    fn las_cabeceras_de_columna_no_se_solapan() {
        let canvas = composed();
        let header_row = canvas.row_text(12);
        for label in ["ID", "FUENTE", "MENSAJE", "HORA", "ESTADO"] {
            assert!(header_row.contains(label), "falta {label} en {header_row}");
        }
    }

    #[test]
    fn la_fila_seleccionada_ocupa_todo_su_ancho() {
        // Una selección que solo invierte el texto parece un cursor. Quien usa la
        // consola con la vista en otra pantalla necesita ver la fila marcada.
        //
        // Las coordenadas se calculan desde la composición y no se escriben a
        // mano: con números fijos esta prueba miraba el panel de al lado y pasaba
        // por la razón equivocada.
        let canvas = composed();
        let body = Rect::at(0, 2, WIDTH, HEIGHT - 4);
        let table = body.split_cols(34).1.split_rows(9).1;
        let inner = table.inner();
        let row = inner.y + 2;
        assert!(
            canvas.get(inner.x, row).unwrap().style.reverse,
            "sin invertir a la izquierda"
        );
        assert!(
            canvas
                .get(inner.x + inner.w - 1, row)
                .unwrap()
                .style
                .reverse,
            "sin invertir a la derecha"
        );
        // Y la fila de abajo no, que si no la selección no señala nada.
        assert!(
            !canvas.get(inner.x, row + 1).unwrap().style.reverse,
            "la selección se ha corrido una fila"
        );
    }

    #[test]
    fn el_pico_de_la_serie_se_ve() {
        // El pico está en el intervalo 13 de 20, así que debe caer algo a la
        // derecha del centro y llegar arriba del panel.
        let canvas = composed();
        let body = Rect::at(0, 2, WIDTH, HEIGHT - 4);
        let chart = body.split_cols(34).1.split_rows(9).0;
        let top_row = chart.y + 1;
        let filled: Vec<usize> = (chart.x..chart.x + chart.w)
            .filter(|x| canvas.char_at(*x, top_row) == '█')
            .collect();
        assert!(!filled.is_empty(), "el pico no llega arriba");
        assert!(
            filled.iter().any(|x| *x > chart.x + chart.w / 2),
            "el pico debería estar en la segunda mitad: {filled:?}"
        );
    }

    #[test]
    fn el_aviso_de_datos_de_ejemplo_esta_a_la_vista() {
        // Una consola de diagnóstico que muestra cifras inventadas sin decirlo es
        // peor que ninguna: alguien acabaría tomando una decisión sobre ellas.
        let canvas = composed();
        assert!(canvas.row_text(0).contains("datos de ejemplo"));
    }

    #[test]
    fn el_estado_se_lee_sin_color() {
        let canvas = composed();
        let text_only = canvas.to_text();
        assert!(text_only.contains("ABIERTO"), "{text_only}");
        assert!(text_only.contains("cerrado"), "{text_only}");
    }
}
