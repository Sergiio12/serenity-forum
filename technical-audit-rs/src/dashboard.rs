//! Cuadro de mando en vivo: lee el servicio y lo dibuja en la terminal.
//!
//! # Qué es y qué no es
//!
//! Es un **cliente** del servicio, no otra cara del mismo proceso: se conecta a
//! `http://equipo:puerto`, inicia sesión con credenciales de operador y consulta
//! las mismas rutas que consultaría cualquier otro cliente. Eso tiene una
//! consecuencia buena —el cuadro de mando puede mirar un servicio que está en
//! otra máquina— y una que se declara: necesita credenciales, como todo lo demás.
//!
//! # Por qué no hay teclado
//!
//! Leer teclas exige poner la terminal en modo crudo, y eso sin crates significa
//! FFI `unsafe` contra libc. En esta crate el `unsafe` está confinado a [`crate::db`]
//! y el compilador vigila esa frontera; ampliarla para poder pulsar `q` no vale lo
//! que cuesta. Así que el cuadro de mando **no es interactivo**: se redibuja cada
//! pocos segundos y se sale con Ctrl-C, que la terminal ya gestiona sola.
//!
//! # Por qué el dibujo está separado de la lectura
//!
//! [`fetch`] habla con la red y [`render`] no. Todo lo que se puede romper al
//! componer la pantalla —un texto que se sale del recuadro, una serie vacía, un
//! nivel desconocido— se prueba sin servicio, sin puerto y sin esperas.

use crate::Error;
use crate::client::Client;
use crate::json::Value;
use crate::ui::charts::sparkline;
use crate::ui::format::{clock, human_count, stamp};
use crate::ui::screen::{Border, Rect, Screen, Style};
use crate::ui::theme::{
    emphasis, level_color, level_glyph, muted, open, panel_border, panel_title, resolved, text,
};

/// Ancho del cuadro de mando.
pub const WIDTH: usize = 104;
/// Alto del cuadro de mando.
pub const HEIGHT: usize = 26;
/// Ancho de la columna izquierda.
const LEFT: usize = 36;
/// Filas que ocupan el resumen y las incidencias; el resto es para las métricas.
const TOP: usize = 9;
/// Columnas que ocupa la chispa de cada serie.
const SPARK_WIDTH: usize = 40;
/// Columnas reservadas al nombre de la serie.
const NAME_WIDTH: usize = 30;
/// Cuántos puntos se piden por serie. Cabe en la chispa sin agrupar, que agrupar
/// sumaría promedios y daría una forma inventada.
const POINTS: usize = 12;

/// Una serie de métricas con sus puntos.
#[derive(Debug, Clone, Default)]
pub struct MetricSeries {
    /// Nombre de la serie, tal y como la publicó la aplicación.
    pub name: String,
    /// Unidad declarada por la aplicación.
    pub unit: String,
    /// Valores, del más antiguo al más reciente.
    pub points: Vec<f64>,
}

impl MetricSeries {
    /// El último valor recibido, que es el que se lee en la columna de la derecha.
    #[must_use]
    pub fn last(&self) -> Option<f64> {
        self.points.last().copied()
    }
}

/// Una fila de la tabla de incidencias.
#[derive(Debug, Clone)]
pub struct IncidentRow {
    /// Identificador dentro del servicio.
    pub id: i64,
    /// DEBUG, INFO, WARN o ERROR.
    pub level: String,
    /// Componente que la emitió.
    pub source: String,
    /// Resumen de una línea.
    pub message: String,
    /// Instante en segundos desde el epoch.
    pub at: i64,
    /// Si ya está resuelta.
    pub open: bool,
}

/// Todo lo que el cuadro de mando necesita para dibujarse una vez.
#[derive(Debug, Clone, Default)]
pub struct Snapshot {
    /// Dirección del servicio, para la cabecera.
    pub origin: String,
    /// Instante de la captura.
    pub fetched_at: i64,
    /// Incidentes totales.
    pub total: i64,
    /// Incidentes abiertos.
    pub open: i64,
    /// Incidencias recientes, las abiertas primero.
    pub incidents: Vec<IncidentRow>,
    /// Series de métricas, en el orden pedido.
    pub metrics: Vec<MetricSeries>,
    /// Qué falló al leer, si algo falló. Se dibuja en vez de ocultarse: un cuadro
    /// de diagnóstico que se queda en blanco cuando no puede leer es peor que uno
    /// que dice por qué.
    pub failure: Option<String>,
}

/// Lee el servicio y compone una captura.
///
/// Un fallo no aborta: se guarda en [`Snapshot::failure`] y se dibuja. Quien está
/// mirando el cuadro de mando justo cuando el servicio se cae necesita ver eso, no
/// un proceso que termina.
///
/// # Errores
///
/// Ninguno por fallos de lectura. Solo devuelve error si el propio servicio no
/// acepta la sesión, que es lo único que no se puede dibujar alrededor.
pub fn fetch(client: &Client, token: &str, wanted: &[&str], now: i64) -> Snapshot {
    let mut snapshot = Snapshot {
        origin: client.origin(),
        fetched_at: now,
        ..Snapshot::default()
    };

    match client.get_json("/api/summary", token) {
        Ok(summary) => {
            snapshot.total = summary.get_i64("total").unwrap_or(0);
            snapshot.open = summary.get_i64("open").unwrap_or(0);
        }
        Err(error) => {
            snapshot.failure = Some(error.to_string());
            return snapshot;
        }
    }

    if let Ok(list) = client.get_json(&format!("/api/incidents?limit={POINTS}"), token) {
        snapshot.incidents = list
            .get("items")
            .and_then(Value::as_array)
            .unwrap_or(&[])
            .iter()
            .filter_map(incident_row)
            .collect();
    }

    for name in wanted {
        match client.get_json(&format!("/api/metrics?name={name}&limit={POINTS}"), token) {
            Ok(series) => snapshot.metrics.push(read_series(name, &series)),
            Err(error) => snapshot.failure = Some(error.to_string()),
        }
    }

    snapshot
}

/// Convierte la respuesta de `/api/metrics` en una serie.
fn read_series(name: &str, body: &Value) -> MetricSeries {
    let mut series = MetricSeries {
        name: name.to_owned(),
        unit: String::new(),
        points: Vec::new(),
    };
    let Some(points) = body.get("points").and_then(Value::as_array) else {
        return series;
    };
    for point in points {
        if let Some(value) = point
            .as_f64()
            .or_else(|| point.get("value").and_then(Value::as_f64))
        {
            series.points.push(value);
        }
        if series.unit.is_empty() {
            if let Some(unit) = point.get_str("unit") {
                unit.clone_into(&mut series.unit);
            }
        }
    }
    // El servicio devuelve la serie con el punto más reciente primero, que es
    // cómodo para una lista y al revés para una chispa: el tiempo debe ir de
    // izquierda a derecha.
    series.points.reverse();
    series
}

/// Convierte un elemento de `/api/incidents` en una fila.
fn incident_row(item: &Value) -> Option<IncidentRow> {
    Some(IncidentRow {
        id: item.get_i64("id")?,
        level: item.get_str("level").unwrap_or("INFO").to_owned(),
        source: item.get_str("source").unwrap_or("api").to_owned(),
        message: item.get_str("message").unwrap_or("sin mensaje").to_owned(),
        at: item.get_i64("created_at").unwrap_or(0),
        // `resolved` es lo que dice el servicio; `open` es cómo lo mira la tabla.
        open: !item
            .get("resolved")
            .and_then(Value::as_bool)
            .unwrap_or(false),
    })
}

/// Dibuja la captura y devuelve el texto de la pantalla.
///
/// Pura: no toca la red ni el reloj, así que se puede probar con una captura
/// construida a mano.
#[must_use]
pub fn render(snapshot: &Snapshot) -> String {
    draw(snapshot).to_text()
}

/// Lo mismo que [`render`], con color.
#[must_use]
pub fn render_ansi(snapshot: &Snapshot) -> String {
    crate::ui::ansi::render(&draw(snapshot))
}

fn draw(snapshot: &Snapshot) -> Screen {
    let mut canvas = Screen::new(WIDTH, HEIGHT);
    canvas.clear(text());
    header(&mut canvas, snapshot);

    let body = Rect::at(0, 2, WIDTH, HEIGHT - 4);
    let (top, bottom) = body.split_rows(TOP);
    let (summary_area, incidents_area) = top.split_cols(LEFT);

    draw_summary(&mut canvas, summary_area, snapshot);
    draw_incidents(&mut canvas, incidents_area, snapshot);
    // Las métricas cruzan la pantalla entera: en una columna de 36 no caben a la
    // vez un nombre de serie legible, la chispa y el valor, y recortar el nombre
    // es justo lo que impide saber qué se está mirando.
    draw_metrics(&mut canvas, bottom, snapshot);

    footer(&mut canvas, snapshot);
    canvas
}

/// Series que se piden por defecto: las que publica la aplicación.
pub const DEFAULT_SERIES: &[&str] = &[
    "http.requests",
    "http.requests.server_errors",
    "http.requests.client_errors",
    "http.requests.duration.avg",
    "http.requests.duration.max",
    "jvm.memory.heap.used",
    "jvm.threads.live",
    "audit.incidents.pending",
    "audit.incidents.dropped",
];

/// Cómo arrancar el cuadro de mando.
#[derive(Debug, Clone)]
pub struct Options {
    /// Dirección del servicio.
    pub url: String,
    /// Operador con el que iniciar sesión.
    pub username: String,
    /// Su contraseña.
    pub password: String,
    /// Segundos entre refrescos.
    pub interval_secs: u64,
    /// Series que se quieren ver, en orden.
    pub series: Vec<String>,
    /// Con color.
    pub ansi: bool,
}

/// Bucle en vivo: leer, borrar la pantalla, dibujar, esperar.
///
/// # Errores
///
/// Solo al iniciar sesión. Un fallo de lectura posterior no sale de aquí: se
/// dibuja dentro del cuadro, que es donde quien mira puede verlo.
pub fn run_live(options: &Options) -> Result<(), Error> {
    let client = Client::from_url(&options.url)?;
    let token = client.login(&options.username, &options.password)?;
    let wanted: Vec<&str> = options.series.iter().map(String::as_str).collect();
    let pause = std::time::Duration::from_secs(options.interval_secs.max(1));

    loop {
        let snapshot = fetch(&client, &token, &wanted, now());
        // Borrar y volver al origen en vez de imprimir líneas nuevas: un cuadro de
        // mando que desplaza la pantalla deja de ser un cuadro de mando.
        print!("\x1b[2J\x1b[H");
        if options.ansi {
            println!("{}", render_ansi(&snapshot));
        } else {
            println!("{}", render(&snapshot));
        }
        let _ = std::io::Write::flush(&mut std::io::stdout());
        std::thread::sleep(pause);
    }
}

fn now() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|elapsed| i64::try_from(elapsed.as_secs()).unwrap_or(0))
        .unwrap_or(0)
}

fn header(canvas: &mut Screen, snapshot: &Snapshot) {
    canvas.text(1, 0, "SERENITY · AUDITORÍA TÉCNICA", panel_title());
    canvas.text(31, 0, &snapshot.origin, emphasis());
    let right = format!("{}  ·  en vivo", stamp(snapshot.fetched_at));
    canvas.text(WIDTH - right.chars().count() - 1, 0, &right, muted());
    canvas.hline(0, 1, WIDTH, '─', panel_border());
}

fn draw_summary(canvas: &mut Screen, area: Rect, snapshot: &Snapshot) {
    canvas.titled_border(area, "Resumen", Border::ROUNDED, panel_border());
    let inner = area.inner();
    let series = count(snapshot.metrics.len());
    let points = count(
        snapshot
            .metrics
            .iter()
            .map(|m| m.points.len())
            .sum::<usize>(),
    );
    let rows: [(&str, String, Style); 4] = [
        ("Total", human_count(snapshot.total), text()),
        ("Abiertos", human_count(snapshot.open), open()),
        ("Series", human_count(series), text()),
        ("Puntos", human_count(points), text()),
    ];
    for (index, (label, value, style)) in rows.iter().enumerate() {
        let y = inner.y + index;
        canvas.text(inner.x + 1, y, label, muted());
        canvas.text(
            inner.x + inner.w - value.chars().count() - 1,
            y,
            value,
            *style,
        );
    }
}

fn draw_metrics(canvas: &mut Screen, area: Rect, snapshot: &Snapshot) {
    canvas.titled_border(area, "Métricas", Border::ROUNDED, panel_border());
    let inner = area.inner();
    if snapshot.metrics.is_empty() {
        canvas.text_in(
            Rect::at(inner.x + 1, inner.y, inner.w - 2, inner.h),
            "sin series todavía",
            muted(),
        );
        return;
    }
    for (index, series) in snapshot.metrics.iter().enumerate() {
        if index >= inner.h {
            break;
        }
        let y = inner.y + index;
        // El nombre se recorta a lo que cabe antes de la chispa: un nombre largo
        // no debe empujar el dibujo fuera del recuadro.
        let name = Screen::fit(&series.name, NAME_WIDTH);
        canvas.text(inner.x + 1, y, &name, text());

        let spark = sparkline(&scaled(&series.points), SPARK_WIDTH);
        canvas.text(inner.x + NAME_WIDTH + 2, y, &spark, emphasis());

        let value = match series.last() {
            Some(value) => format_number(value, &series.unit),
            None => "—".to_owned(),
        };
        canvas.text(
            inner.x + inner.w - value.chars().count() - 1,
            y,
            &value,
            muted(),
        );
    }
}

fn draw_incidents(canvas: &mut Screen, area: Rect, snapshot: &Snapshot) {
    canvas.titled_border(
        area,
        "Incidencias recientes",
        Border::ROUNDED,
        panel_border(),
    );
    let inner = area.inner();
    if let Some(failure) = &snapshot.failure {
        canvas.text_in(
            Rect::at(inner.x + 1, inner.y, inner.w - 2, inner.h),
            &Screen::fit(&format!("no se pudo leer: {failure}"), inner.w - 2),
            muted(),
        );
        return;
    }
    if snapshot.incidents.is_empty() {
        canvas.text_in(
            Rect::at(inner.x + 1, inner.y, inner.w - 2, inner.h),
            "sin incidencias registradas",
            muted(),
        );
        return;
    }
    for (index, row) in snapshot.incidents.iter().enumerate() {
        if index >= inner.h {
            break;
        }
        let y = inner.y + index;
        canvas.text(inner.x + 1, y, &format!("{:>5}", row.id), muted());
        let glyph = level_glyph(&row.level).to_string();
        canvas.text(
            inner.x + 7,
            y,
            &glyph,
            Style::PLAIN.fg(level_color(&row.level)),
        );
        let message = Screen::fit(&row.message, inner.w - 34);
        canvas.text(inner.x + 9, y, &message, text());
        canvas.text(inner.x + inner.w - 15, y, &clock(row.at), muted());
        let state = if row.open { "ABIERTO" } else { "cerrado" };
        let style = if row.open { open() } else { resolved() };
        canvas.text(inner.x + inner.w - 8, y, state, style);
    }
}

fn footer(canvas: &mut Screen, snapshot: &Snapshot) {
    canvas.hline(0, HEIGHT - 2, WIDTH, '─', panel_border());
    canvas.text(1, HEIGHT - 1, "Ctrl-C salir  ·  solo lectura", muted());
    let right = format!("{} incidentes", human_count(snapshot.total));
    canvas.text(
        WIDTH - right.chars().count() - 1,
        HEIGHT - 1,
        &right,
        muted(),
    );
}

/// Lleva una serie de `f64` a enteros para la chispa.
///
/// La chispa normaliza por el pico, así que lo único que hay que conservar es la
/// proporción entre puntos. Se escala sobre el mayor valor para que series de
/// fracciones —una latencia en milisegundos, una tasa— no se aplasten todas a cero
/// y pierdan la forma.
fn scaled(points: &[f64]) -> Vec<i64> {
    let peak = points
        .iter()
        .fold(0.0_f64, |acc, value| acc.max(value.abs()));
    if peak <= 0.0 {
        return vec![0; points.len()];
    }
    points
        .iter()
        .map(|value| to_int((value.abs() / peak) * 10_000.0))
        .collect()
}

/// Convierte un recuento o una magnitud a entero sin desbordar.
///
/// `TryFrom` y no `as`: con `as` un valor fuera de rango se envuelve en silencio
/// y un resumen puede acabar mostrando una cifra negativa.
fn to_int(value: f64) -> i64 {
    if !value.is_finite() {
        return 0;
    }
    // Por su representación decimal y no con un molde: `as` sobre un flotante
    // fuera de rango se envuelve en silencio, y un resumen de diagnóstico puede
    // acabar mostrando una cifra negativa. Pasar por el texto lo hace imposible,
    // y son unos pocos valores por refresco.
    format!("{value:.0}").parse::<i64>().unwrap_or(0)
}

/// Lo mismo para recuentos, que llegan como `usize`.
fn count(value: usize) -> i64 {
    i64::try_from(value).unwrap_or(i64::MAX)
}

/// Formatea el último valor con su unidad, sin más decimales de los que caben.
fn format_number(value: f64, unit: &str) -> String {
    let number = if value.abs() >= 1000.0 {
        human_count(to_int(value))
    } else if value.fract() == 0.0 {
        format!("{value:.0}")
    } else {
        format!("{value:.1}")
    };
    if unit.is_empty() || unit == "1" {
        number
    } else {
        format!("{number} {unit}")
    }
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]

    use super::*;

    fn sample() -> Snapshot {
        Snapshot {
            origin: "127.0.0.1:8792".to_owned(),
            fetched_at: 1_789_912_987,
            total: 12_480,
            open: 7,
            incidents: vec![IncidentRow {
                id: 1041,
                level: "ERROR".to_owned(),
                source: "api".to_owned(),
                message: "NullPointerException en ThreadService.findBySlug".to_owned(),
                at: 1_789_912_900,
                open: true,
            }],
            metrics: vec![MetricSeries {
                name: "http.requests".to_owned(),
                unit: "1".to_owned(),
                points: vec![1.0, 0.0, 8.0, 3.0],
            }],
            failure: None,
        }
    }

    #[test]
    fn dibuja_cada_fila_dentro_de_su_ancho() {
        // La propiedad que las pruebas por pieza no ven: nada se sale del lienzo.
        for line in render(&sample()).lines() {
            assert!(
                line.chars().count() <= WIDTH,
                "fila de {} caracteres: {line:?}",
                line.chars().count()
            );
        }
    }

    #[test]
    fn muestra_el_servicio_las_cifras_y_la_serie() {
        let drawn = render(&sample());
        assert!(drawn.contains("127.0.0.1:8792"), "{drawn}");
        assert!(drawn.contains("12.480"), "{drawn}");
        assert!(drawn.contains("http.requests"), "{drawn}");
        assert!(drawn.contains("NullPointerException"), "{drawn}");
        assert!(drawn.contains("ABIERTO"), "{drawn}");
    }

    #[test]
    fn sin_metricas_lo_dice_en_vez_de_dejar_el_panel_en_blanco() {
        let mut snapshot = sample();
        snapshot.metrics.clear();
        assert!(render(&snapshot).contains("sin series todavía"));
    }

    #[test]
    fn un_fallo_de_lectura_se_dibuja_en_vez_de_ocultarse() {
        let mut snapshot = sample();
        snapshot.failure = Some("no hay servicio en 127.0.0.1:1".to_owned());
        let drawn = render(&snapshot);
        assert!(drawn.contains("no se pudo leer"), "{drawn}");
        assert!(drawn.contains("127.0.0.1:1"), "{drawn}");
    }

    #[test]
    fn una_serie_vacia_no_rompe_el_dibujo() {
        let mut snapshot = sample();
        snapshot.metrics = vec![MetricSeries {
            name: "jvm.memory.heap.used".to_owned(),
            unit: "bytes".to_owned(),
            points: Vec::new(),
        }];
        let drawn = render(&snapshot);
        assert!(drawn.contains("jvm.memory.heap.used"));
        assert!(drawn.contains('—'), "{drawn}");
    }

    #[test]
    fn conserva_la_forma_de_una_serie_de_fracciones() {
        // Una latencia en milisegundos escalada a cero daría una chisga plana y
        // escondería justamente el pico que se está buscando.
        let scaled = scaled(&[0.001, 0.004, 0.002]);
        assert_eq!(scaled, vec![2500, 10_000, 5000]);
    }

    #[test]
    fn la_serie_se_lee_de_izquierda_a_derecha() {
        // El servicio devuelve el punto más reciente primero; la chispa necesita
        // lo contrario.
        let body = crate::json::parse(
            r#"{"name":"http.requests","points":[
                 {"at":3,"value":8,"unit":"1"},
                 {"at":2,"value":0,"unit":"1"},
                 {"at":1,"value":1,"unit":"1"}]}"#,
        )
        .unwrap();
        let series = read_series("http.requests", &body);
        assert_eq!(series.points, vec![1.0, 0.0, 8.0]);
        assert_eq!(series.last(), Some(8.0));
        assert_eq!(series.unit, "1");
    }

    #[test]
    fn una_incidencia_resuelta_se_lee_como_cerrada() {
        let body = crate::json::parse(
            r#"{"id":9,"level":"WARN","source":"security","message":"x",
                "created_at":5,"resolved":true}"#,
        )
        .unwrap();
        let row = incident_row(&body).unwrap();
        assert!(!row.open);
        assert_eq!(row.level, "WARN");
    }
}
