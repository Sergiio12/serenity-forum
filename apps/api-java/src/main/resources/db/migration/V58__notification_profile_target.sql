-- Las notificaciones de muro recuerdan el perfil donde ocurrió el evento.
-- Las anteriores no lo saben y permanecen NULL; no se inventa su destino.
-- Sin clave foránea: la notificación sobrevive al perfil y a su contenido.
ALTER TABLE notifications ADD COLUMN target_profile_username VARCHAR(20);
ALTER TABLE notifications_aud ADD COLUMN target_profile_username VARCHAR(20);
