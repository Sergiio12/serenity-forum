//! Arranque y ciclo de vida del servicio.
//!
//! Lo que aquí vive es deliberately poco: abrir el zócalo, aceptar conexiones y
//! repartirlas. Toda la lógica está en [`crate::server`], que es lo que prueban
//! las suites; este módulo solo la pone en marcha.
//!
//! # Un hilo por conexión, con tope
//!
//! Sin un modelo asíncrono disponible, un hilo por conexión es lo honesto. El
//! tope existe porque lo contrario es una denegación de servicio gratis: sin él,
//! mil conexiones abiertas y silenciosas crearían mil hilos y agotarían la
//! memoria antes de que el servicio pudiera contestar a nadie. Cuando se alcanza
//! el tope se contesta `503` y se cierra, que es recuperable, en vez de dejar la
//! conexión colgada esperando.
//!
//! # Credenciales del primer arranque
//!
//! Si no hay ningún operador, se genera una contraseña y se escribe en un
//! fichero con permisos `0600`. No se imprime por la salida estándar: los logs
//! se recogen, se reenvían y se leen en sitios donde nadie recuerda que había
//! una contraseña dentro.

use std::io::Read as _;
use std::net::{TcpListener, TcpStream};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};

use crate::Error;
use crate::auth;
use crate::config::Config;
use crate::crypto;
use crate::db::Db;
use crate::http::{self, Response};
use crate::server::Server;

/// Máximo de conexiones atendidas a la vez.
pub const MAX_CONNECTIONS: usize = 64;

/// Nombre del operador que se crea en el primer arranque.
pub const BOOTSTRAP_OPERATOR: &str = "admin";

/// Bytes de entropía de la contraseña generada.
///
/// 18 bytes dan 144 bits, y en hexadecimal son 36 caracteres: por encima de los
/// 12 que exige [`auth::MIN_PASSWORD_LEN`] con margen de sobra.
const BOOTSTRAP_PASSWORD_BYTES: usize = 18;

/// Arranca el servicio y lo deja sirviendo hasta que se le pare.
pub struct Service {
    config: Config,
    listener: TcpListener,
    server: Arc<Server>,
    en_ejecucion: Arc<AtomicBool>,
}

impl Service {
    /// Prepara el servicio: configura, migra, crea el operador inicial y abre el
    /// zócalo. No empieza a servir hasta [`Service::run`].
    ///
    /// Separar la preparación del servicio en sí es lo que permite que un fallo
    /// de arranque (puerto ocupado, base corrupta) se informe antes de haber
    /// aceptado una sola conexión.
    pub fn prepare(config: Config) -> Result<Self, Error> {
        config.ensure_data_dir()?;

        let mut database = Db::open(config.db_path())?;
        let applied = crate::schema::apply(&mut database)?;
        for version in &applied {
            eprintln!("audit-rs: esquema migrado a la versión {version}");
        }

        bootstrap_operator(&mut database, &config)?;

        // El modo WAL se pone aquí y no en el esquema porque es un ajuste de la
        // conexión, no del esquema: no sobrevive en el fichero de la misma forma
        // y cada proceso que abre la base debe pedirlo.
        database.exec("PRAGMA busy_timeout = 5000")?;

        let server = Arc::new(Server::new(database, config.ingest_token().to_owned()));
        let listener = TcpListener::bind(config.bind()).map_err(|cause| {
            Error::Config(format!("no se pudo abrir {}: {cause}", config.bind()))
        })?;

        Ok(Self {
            config,
            listener,
            server,
            en_ejecucion: Arc::new(AtomicBool::new(true)),
        })
    }

    /// Dirección real en la que está escuchando.
    ///
    /// Útil cuando se arranca en el puerto 0, que es lo que hacen las pruebas
    /// para no pelearse por un puerto fijo.
    pub fn local_addr(&self) -> std::io::Result<std::net::SocketAddr> {
        self.listener.local_addr()
    }

    /// Pide al servicio que se detenga tras la conexión en curso.
    pub fn stop(&self) {
        self.en_ejecucion.store(false, Ordering::SeqCst);
    }

    /// Sirve hasta que se pida la parada.
    ///
    /// Un error al aceptar una conexión se registra y se sigue: que un cliente
    /// se desconecte a media negociación no debe tumbar el servicio.
    pub fn run(&self) -> Result<(), Error> {
        let activas = Arc::new(AtomicUsize::new(0));
        eprintln!("audit-rs: escuchando en {}", self.listener.local_addr()?);

        while self.en_ejecucion.load(Ordering::SeqCst) {
            let (stream, peer) = match self.listener.accept() {
                Ok(pair) => pair,
                Err(cause) => {
                    if self.en_ejecucion.load(Ordering::SeqCst) {
                        eprintln!("audit-rs: no se pudo aceptar una conexión: {cause}");
                    }
                    continue;
                }
            };

            let en_curso = activas.load(Ordering::Relaxed);
            if en_curso >= MAX_CONNECTIONS {
                eprintln!("audit-rs: {en_curso} conexiones en curso, se rechaza a {peer}");
                let _ = reject_busy(stream);
                continue;
            }

            activas.fetch_add(1, Ordering::SeqCst);
            let server = Arc::clone(&self.server);
            let activas = Arc::clone(&activas);
            // El hilo se separa en vez de guardarse: el servicio atiende
            // conexiones independientes y no hay nada que reunir al terminar.
            // Cada hilo suelta su cuenta al salir, también si entra en pánico.
            let _ = std::thread::Builder::new()
                .name(format!("conn-{peer}"))
                .spawn(move || {
                    let _guard = ConnectionGuard(activas);
                    serve_connection(stream, &server);
                });
        }
        Ok(())
    }

    /// Ejecuta una pasada de retención.
    pub fn run_retention(&self) -> Result<RetentionReport, Error> {
        let mut database = Db::open(self.config.db_path())?;
        Ok(run_retention(&mut database, &self.config, now()))
    }

    /// Configuración con la que arrancó.
    pub fn config(&self) -> &Config {
        &self.config
    }
}

/// Devuelve la cuenta de conexiones al salir del hilo.
///
/// En el `Drop` y no al final de la función porque un pánico dentro del
/// manejador no debe dejar la cuenta inflada para siempre: con ella subida de
/// más, el servicio acabaría rechazando conexiones sanas sin que nada lo
/// explicara.
struct ConnectionGuard(Arc<AtomicUsize>);

impl Drop for ConnectionGuard {
    fn drop(&mut self) {
        self.0.fetch_sub(1, Ordering::SeqCst);
    }
}

/// Atiende una conexión de principio a fin.
///
/// Los errores se tragan a propósito y se registran: lo que pase en una
/// conexión no afecta a las demás, y un fallo de escritura suele significar
/// simplemente que el cliente se fue.
pub fn serve_connection(stream: TcpStream, server: &Server) {
    let peer = stream
        .peer_addr()
        .map(|address| address.to_string())
        .unwrap_or_default();
    match server.handle_connection(stream) {
        Ok(()) => {}
        Err(cause) => eprintln!("audit-rs: la conexión con {peer} terminó con error: {cause}"),
    }
}

/// Contesta `503` y cierra cuando se ha alcanzado el tope de conexiones.
fn reject_busy(mut stream: TcpStream) -> std::io::Result<()> {
    let response = Response::error(503, "el servicio está atendiendo el máximo de conexiones");
    http::write_response(&mut stream, &response)
}

/// Lo que hizo una pasada de retención.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct RetentionReport {
    /// Incidentes borrados.
    pub incidents: usize,
    /// Muestras de métricas borradas.
    pub metrics: usize,
    /// Sesiones caducadas borradas.
    pub sessions: usize,
}

/// Purga lo que ha pasado la retención.
///
/// Las tres tablas en la misma pasada y con el mismo instante: usar un `now()`
/// distinto para cada una dejaría huecos en los que un incidente sobrevive a las
/// métricas que lo explicaban.
pub fn run_retention(database: &mut Db, config: &Config, now: i64) -> RetentionReport {
    let Some(cutoff) = config.retention_cutoff(now) else {
        return RetentionReport {
            incidents: 0,
            metrics: 0,
            sessions: 0,
        };
    };
    RetentionReport {
        incidents: database.purge_incidents(cutoff).unwrap_or(0),
        metrics: database.purge_metrics(cutoff).unwrap_or(0),
        sessions: database.purge_sessions(now).unwrap_or(0),
    }
}

/// Un segundo de época, en UTC.
pub fn now() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|elapsed| i64::try_from(elapsed.as_secs()).unwrap_or(0))
        .unwrap_or(0)
}

/// Crea el operador inicial si no hay ninguno.
///
/// Devuelve `true` si lo creó. No se hace siempre: sobreescribir la contraseña
/// de un operador existente en cada arranque dejaría fuera a quien ya la cambió.
pub fn bootstrap_operator(database: &mut Db, config: &Config) -> Result<bool, Error> {
    let existentes = database.operators()?;
    if !existentes.is_empty() {
        return Ok(false);
    }

    let password = generate_password()?;
    auth::create_operator(database, BOOTSTRAP_OPERATOR, &password, now())
        .map_err(|cause| Error::Config(format!("no se pudo crear el operador inicial: {cause}")))?;
    write_credentials(config.credentials_path(), BOOTSTRAP_OPERATOR, &password)?;

    eprintln!(
        "audit-rs: operador {BOOTSTRAP_OPERATOR} creado; credenciales en {} (cámbielas al entrar)",
        config.credentials_path().display()
    );
    Ok(true)
}

/// Genera una contraseña aleatoria.
fn generate_password() -> Result<String, Error> {
    let mut bytes = vec![0u8; BOOTSTRAP_PASSWORD_BYTES];
    // `/dev/urandom` y no una semilla derivada de la hora: una contraseña
    // predecible en el primer arranque es la puerta trasera más barata que
    // existe, y además nadie la cambiaría porque «ya funciona».
    let mut source = std::fs::File::open("/dev/urandom")
        .map_err(|cause| Error::Config(format!("no se pudo leer /dev/urandom: {cause}")))?;
    source
        .read_exact(&mut bytes)
        .map_err(|cause| Error::Config(format!("no se pudo generar la contraseña: {cause}")))?;

    let hex = crypto::to_hex(&bytes);
    // Guiones cada 8 caracteres: no añaden entropía, pero hacen que copiarla a
    // mano no sea una fuente de errores silenciosos.
    Ok(hex
        .as_bytes()
        .chunks(8)
        .map(|chunk| String::from_utf8_lossy(chunk).into_owned())
        .collect::<Vec<_>>()
        .join("-"))
}

/// Escribe las credenciales en un fichero legible solo por su dueño.
///
/// El modo `0600` se pone al crear, no después con `set_permissions`: entre las
/// dos llamadas hay una ventana en la que el fichero existe con los permisos por
/// defecto del proceso, que suelen ser `0644`.
fn write_credentials(path: &std::path::Path, username: &str, password: &str) -> Result<(), Error> {
    use std::io::Write as _;

    let contenido = format!(
        "# Credenciales del servicio de auditoría técnica.\n\
         # Generadas en el primer arranque. Cámbielas y borre este fichero.\n\
         # Este fichero no debe entrar en el repositorio.\n\
         \n\
         username={username}\n\
         password={password}\n"
    );

    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        let mut file = std::fs::OpenOptions::new()
            .create(true)
            .write(true)
            .truncate(true)
            .mode(0o600)
            .open(path)?;
        file.write_all(contenido.as_bytes())?;
    }
    #[cfg(not(unix))]
    {
        std::fs::write(path, contenido)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]

    use super::*;
    use crate::schema;
    use crate::store::IncidentDraft;
    use std::io::Write as _;

    fn db() -> Db {
        let mut database = Db::in_memory().unwrap();
        schema::apply(&mut database).unwrap();
        database
    }

    fn config_en(dir: &std::path::Path) -> Config {
        Config::with_db_path(dir.join("audit.sqlite3"))
            .with_credentials_path(dir.join("credenciales.txt"))
    }

    // ---- arranque del operador --------------------------------------------

    #[test]
    fn el_primer_arranque_crea_un_operador_y_escribe_sus_credenciales() {
        let dir = std::env::temp_dir().join(format!("audit-rs-boot-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let config = config_en(&dir);

        let mut database = db();
        assert!(bootstrap_operator(&mut database, &config).unwrap());

        let operators = database.operators().unwrap();
        assert_eq!(operators.len(), 1);
        assert_eq!(operators[0].username, BOOTSTRAP_OPERATOR);

        let contenido = std::fs::read_to_string(config.credentials_path()).unwrap();
        assert!(contenido.contains("username=admin"), "{contenido}");
        assert!(contenido.contains("password="), "{contenido}");

        std::fs::remove_dir_all(&dir).unwrap();
    }

    /// La contraseña escrita tiene que servir de verdad. Si no, el fichero es
    /// papel mojado y nadie entra en la consola.
    #[test]
    fn la_contraseña_del_fichero_permite_entrar() {
        let dir = std::env::temp_dir().join(format!("audit-rs-login-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let config = config_en(&dir);

        let mut database = db();
        bootstrap_operator(&mut database, &config).unwrap();

        let contenido = std::fs::read_to_string(config.credentials_path()).unwrap();
        let password = contenido
            .lines()
            .find_map(|line| line.strip_prefix("password="))
            .unwrap();

        let session = match auth::login(&mut database, BOOTSTRAP_OPERATOR, password, 1_700_000_000)
        {
            Ok(session) => session,
            Err(cause) => panic!("la contraseña del fichero debería servir: {cause}"),
        };
        assert_eq!(session.username, BOOTSTRAP_OPERATOR);

        std::fs::remove_dir_all(&dir).unwrap();
    }

    /// Arrancar dos veces no debe regenerar la contraseña: dejaría fuera a quien
    /// ya la cambió, y ese es justo el usuario que hizo lo correcto.
    #[test]
    fn el_segundo_arranque_no_toca_las_credenciales() {
        let dir = std::env::temp_dir().join(format!("audit-rs-doble-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let config = config_en(&dir);

        let mut database = db();
        bootstrap_operator(&mut database, &config).unwrap();
        let primero = std::fs::read_to_string(config.credentials_path()).unwrap();

        assert!(!bootstrap_operator(&mut database, &config).unwrap());
        let segundo = std::fs::read_to_string(config.credentials_path()).unwrap();
        assert_eq!(primero, segundo, "el fichero no debería reescribirse");
        assert_eq!(database.operators().unwrap().len(), 1);

        std::fs::remove_dir_all(&dir).unwrap();
    }

    /// Dos generaciones no pueden dar la misma contraseña.
    #[test]
    fn las_contraseñas_generadas_son_distintas_y_suficientemente_largas() {
        let una = generate_password().unwrap();
        let otra = generate_password().unwrap();
        assert_ne!(una, otra);
        assert!(
            una.len() >= auth::MIN_PASSWORD_LEN,
            "debe superar el mínimo exigido: {una:?}"
        );
        // Se comprueba que pasa la validación real, no solo que parece larga.
        assert!(auth::validate_password(&una).is_ok());
    }

    /// El fichero no puede ser legible por el resto de usuarios: contiene la
    /// llave de la consola que ve todos los fallos internos de la aplicación.
    #[cfg(unix)]
    #[test]
    fn el_fichero_de_credenciales_solo_lo_lee_su_dueno() {
        use std::os::unix::fs::PermissionsExt;

        let dir = std::env::temp_dir().join(format!("audit-rs-perm-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        write_credentials(&dir.join("cred.txt"), "admin", "secreto").unwrap();

        let mode = std::fs::metadata(dir.join("cred.txt"))
            .unwrap()
            .permissions()
            .mode();
        assert_eq!(
            mode & 0o777,
            0o600,
            "los permisos deberían ser 0600, son {:o}",
            mode & 0o777
        );

        std::fs::remove_dir_all(&dir).unwrap();
    }

    // ---- retención ---------------------------------------------------------

    fn config_con_retencion(dias: i64) -> Config {
        Config::with_db_path("irrelevante.sqlite3").with_retention_days(dias)
    }

    #[test]
    fn la_retencion_purga_las_tres_tablas_con_el_mismo_corte() {
        let mut database = db();
        // Un incidente viejo y uno reciente.
        database
            .insert_incident(&IncidentDraft {
                level: "ERROR".to_owned(),
                source: "api".to_owned(),
                message: "viejo".to_owned(),
                created_at: 1_700_000_000,
                ..Default::default()
            })
            .unwrap();
        database
            .insert_incident(&IncidentDraft {
                level: "ERROR".to_owned(),
                source: "api".to_owned(),
                message: "reciente".to_owned(),
                created_at: 1_800_000_000,
                ..Default::default()
            })
            .unwrap();
        database
            .insert_metric("vieja", 1.0, "ms", None, 1_700_000_000)
            .unwrap();
        database
            .insert_metric("reciente", 1.0, "ms", None, 1_800_000_000)
            .unwrap();
        database.insert_operator("ana", "h", "s", 1, 1).unwrap();
        database.insert_session("muerta", 1, 1, 10).unwrap();
        database
            .insert_session("viva", 1, 1, 1_900_000_000)
            .unwrap();

        let report = run_retention(&mut database, &config_con_retencion(30), 1_800_500_000);
        assert_eq!(report.incidents, 1);
        assert_eq!(report.metrics, 1);
        assert_eq!(report.sessions, 1);

        // Y lo reciente sigue ahí: purgar de más es peor que purgar de menos.
        assert_eq!(
            database
                .count_incidents(&crate::store::IncidentFilter {
                    limit: 10,
                    offset: 0,
                    ..Default::default()
                })
                .unwrap(),
            1
        );
        assert_eq!(
            database.metric_names().unwrap(),
            vec!["reciente".to_owned()]
        );
    }

    #[test]
    fn con_la_retencion_desactivada_no_se_borra_nada() {
        let mut database = db();
        database
            .insert_incident(&IncidentDraft {
                level: "INFO".to_owned(),
                source: "api".to_owned(),
                message: "x".to_owned(),
                created_at: 1,
                ..Default::default()
            })
            .unwrap();
        let report = run_retention(&mut database, &config_con_retencion(0), 1_800_000_000);
        assert_eq!(
            report,
            RetentionReport {
                incidents: 0,
                metrics: 0,
                sessions: 0
            }
        );
    }

    // ---- servicio completo -------------------------------------------------

    /// El servicio entero: arranca en el puerto 0, responde a `/health`, ingiere
    /// un incidente y se para. Es la prueba de que las piezas encajan de verdad
    /// y no solo por separado.
    #[test]
    fn el_servicio_arranca_responde_y_se_para() {
        let dir = std::env::temp_dir().join(format!("audit-rs-svc-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();

        let config = config_en(&dir).with_bind("127.0.0.1:0".parse().unwrap());
        let service = Service::prepare(config).unwrap();
        let address = service.local_addr().unwrap();
        assert_ne!(address.port(), 0, "el puerto 0 se resuelve a uno real");

        let handle = {
            let service = &service;
            std::thread::scope(|scope| {
                let server = scope.spawn(move || service.run());

                // /health no pide credenciales.
                let body = peticion(address, "GET /health HTTP/1.1\r\nHost: x\r\n\r\n");
                assert!(body.starts_with("HTTP/1.1 200"), "{body}");

                // Sin token, la ingesta se rechaza.
                let body = peticion(
                    address,
                    "POST /ingest/incidents HTTP/1.1\r\nHost: x\r\nContent-Length: 2\r\n\r\n{}",
                );
                assert!(body.starts_with("HTTP/1.1 401"), "{body}");

                // Con el token de prueba que pone `with_db_path`, entra.
                let payload = r#"{"level":"ERROR","source":"api","message":"desde la prueba"}"#;
                let request = format!(
                    "POST /ingest/incidents HTTP/1.1\r\nHost: x\r\n\
                     X-Ingest-Token: token-de-prueba\r\nContent-Length: {}\r\n\r\n{payload}",
                    payload.len()
                );
                let body = peticion(address, &request);
                assert!(body.starts_with("HTTP/1.1 201"), "{body}");

                service.stop();
                // `accept` está bloqueado; una conexión más lo despierta para que
                // vea la bandera de parada.
                let _ = TcpStream::connect(address);
                server.join().unwrap()
            })
        };
        handle.unwrap();

        std::fs::remove_dir_all(&dir).unwrap();
    }

    /// Hace una petición real por TCP y devuelve la respuesta en texto.
    fn peticion(address: std::net::SocketAddr, request: &str) -> String {
        let mut stream = TcpStream::connect(address).unwrap();
        stream
            .set_read_timeout(Some(std::time::Duration::from_secs(5)))
            .unwrap();
        stream.write_all(request.as_bytes()).unwrap();
        let mut respuesta = Vec::new();
        let _ = stream.read_to_end(&mut respuesta);
        String::from_utf8_lossy(&respuesta).into_owned()
    }
}
