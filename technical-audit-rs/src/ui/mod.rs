//! La interfaz de la consola de auditoría.
//!
//! # Qué es y qué no es
//!
//! Es una interfaz de **terminal a pantalla completa**: paneles, tablas, gráficas
//! de series temporales y navegación por teclado, en el estilo de `htop` o
//! `btop`. No es una ventana del escritorio, y conviene ser explícito sobre por
//! qué.
//!
//! Este módulo no descarga nada de crates.io —la caja entera tiene cero
//! dependencias y así se compila con la red cortada—, y eso descarta de golpe
//! todos los marcos de interfaz gráfica disponibles en Rust, que son todos
//! externos. Lo que queda, y es lo que se ha construido, es dibujar sobre un
//! terminal, que no necesita ninguna biblioteca.
//!
//! La otra ventaja no es de conveniencia sino de criterio: una interfaz cuya
//! salida es texto determinista **se puede probar**. Cada prueba de este módulo
//! comprueba celdas concretas de un lienzo. Una interfaz de ventanas, aquí, solo
//! se podría compilar.
//!
//! # La separación que hace que eso sea posible
//!
//! ```text
//!   datos ──> estado de la vista ──> lienzo de celdas ──> secuencias ANSI ──> terminal
//!             (puro)                 (puro)              (puro)             (efecto)
//! ```
//!
//! Solo el último paso toca el mundo. Todo lo anterior son funciones de datos a
//! datos, y por eso están probadas. La consecuencia práctica es que cambiar el
//! sitio donde se dibuja —un terminal hoy, otra superficie mañana— no obliga a
//! reescribir la presentación: se cambia el último paso y nada más.
//!
//! # Los módulos
//!
//!   · [`screen`] — el lienzo: celdas, estilos, recuadros y recorte.
//!   · [`ansi`] — el volcado del lienzo a secuencias de escape.
//!   · [`theme`] — qué color significa qué.
//!   · [`charts`] — series temporales, histogramas apilados y barras.
//!   · [`format`] — tiempos en UTC y cifras con separadores.

pub mod ansi;
pub mod charts;
pub mod format;
pub mod screen;
pub mod theme;

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]

    use super::charts::{RankedEntry, ranked_bars, sparkline, stacked_histogram};
    use super::format::{human_count, short_stamp};
    use super::screen::{BLUE, Border, Color, Rect, Screen, Style};
    use super::theme::{level_color, panel_border, panel_title};

    /// Un panel con título, borde y contenido: la composición que se repite en
    /// toda la consola. Se prueba aquí una vez porque si falla, falla todo.
    fn panel(area: Rect, title: &str) -> Screen {
        let mut canvas = Screen::new(area.w, area.h);
        canvas.titled_border(area, title, Border::ROUNDED, panel_border());
        canvas
    }

    #[test]
    fn un_panel_deja_su_interior_libre_para_el_contenido() {
        let canvas = panel(Rect::new(20, 5), "Incidencias");
        let inner = Rect::new(20, 5).inner();
        for y in inner.y..inner.y + inner.h {
            for x in inner.x..inner.x + inner.w {
                assert_eq!(canvas.char_at(x, y), ' ', "celda ({x},{y}) ocupada");
            }
        }
    }

    #[test]
    fn el_titulo_del_panel_se_puede_leer_entero() {
        let canvas = panel(Rect::new(24, 4), "Incidencias");
        assert!(canvas.row_text(0).contains("Incidencias"));
    }

    #[test]
    fn una_grafica_cabe_dentro_de_su_panel_sin_tocar_el_borde() {
        // La composición que más se usa: serie temporal dentro de un panel. Si la
        // gráfica se saliera una columna, se comería el borde y el panel dejaría
        // de estar cerrado.
        let area = Rect::new(24, 6);
        let mut canvas = panel(area, "Última hora");
        let inner = area.inner();
        let chart = inner.split_rows(inner.h - 1).0;
        canvas.text(
            chart.x,
            chart.y,
            &sparkline(&[1, 5, 2, 9, 0, 3], chart.w),
            Style::PLAIN,
        );
        // El borde de la derecha sigue en su sitio.
        assert_eq!(canvas.char_at(area.w - 1, chart.y), '│');
    }

    #[test]
    fn una_consola_minima_se_puede_componer_y_leer() {
        // No es una prueba de aspecto, es de que las piezas encajan: cabecera,
        // resumen, serie, clasificación y pie, sin solaparse.
        let mut canvas = Screen::new(40, 9);
        canvas.text(0, 0, "SERENITY · AUDITORÍA TÉCNICA", panel_title());

        canvas.text(
            0,
            2,
            &format!("Total {}", human_count(12_480)),
            Style::PLAIN,
        );
        canvas.text(
            0,
            3,
            &format!("Abiertos {}", human_count(7)),
            Style::PLAIN.fg(level_color("ERROR")),
        );

        let chart = Rect::at(0, 5, 40, 1);
        canvas.text(
            chart.x,
            chart.y,
            &sparkline(&[0, 2, 1, 8, 3, 0, 1, 4], chart.w),
            Style::PLAIN,
        );

        ranked_bars(
            &mut canvas,
            Rect::at(0, 7, 40, 1),
            &[RankedEntry {
                label: "api".to_owned(),
                count: 9,
            }],
            Style::PLAIN,
            Style::PLAIN.fg(Color::Ansi(BLUE)),
        );
        canvas.text(
            0,
            8,
            &format!("q salir · r refrescar · {}", short_stamp(1_789_912_987)),
            Style::PLAIN,
        );

        let text = canvas.to_text();
        assert!(text.contains("AUDITORÍA TÉCNICA"), "{text}");
        assert!(text.contains("12.480"), "{text}");
        assert!(text.contains("api"), "{text}");
        assert!(text.contains("09-20 14:03"), "{text}");
        assert_eq!(text.lines().count(), 9, "{text}");
    }

    #[test]
    fn los_niveles_se_pueden_distinguir_en_una_tabla_estrecha() {
        let mut canvas = Screen::new(12, 4);
        for (row, level) in ["ERROR", "WARN", "INFO", "DEBUG"].iter().enumerate() {
            canvas.text(
                0,
                row,
                &format!("{} {}", super::theme::level_glyph(level), level),
                Style::PLAIN.fg(level_color(level)),
            );
        }
        // Aunque el terminal no mostrara ningún color, las cuatro filas siguen
        // siendo distinguibles.
        let text = canvas.to_text();
        for level in ["ERROR", "WARN", "INFO", "DEBUG"] {
            assert!(text.contains(level), "{text}");
        }
        assert_eq!(canvas.get(0, 0).unwrap().style.fg, level_color("ERROR"));
        assert_ne!(
            canvas.get(0, 0).unwrap().style.fg,
            canvas.get(0, 3).unwrap().style.fg
        );
    }

    #[test]
    fn el_vuelcado_de_una_consola_entera_es_repetible() {
        let mut canvas = Screen::new(30, 4);
        canvas.titled_border(Rect::new(30, 4), "Fuentes", Border::ROUNDED, panel_border());
        stacked_histogram(
            &mut canvas,
            Rect::at(1, 1, 28, 2),
            &[("ERROR", vec![1, 4, 2]), ("INFO", vec![3, 0, 5])],
            |level| Style::PLAIN.fg(level_color(level)),
        );
        let first = super::ansi::render(&canvas);
        let second = super::ansi::render(&canvas);
        assert_eq!(first, second, "el repintado no es determinista");
        assert!(first.contains("Fuentes"));
    }
}
