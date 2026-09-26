"""Servidor MySQL de prueba para verificar el cliente Rust del módulo de auditoría.

No es MySQL: es `mysql-mimic`, que implementa el protocolo en Python puro. Sirve
para comprobar el saludo, la autenticación y la lectura de resultados sin instalar
un servidor, que en un entorno aislado no siempre es posible.

Arranque:  python3 mysql_fixture.py
Prueba:    SERENITY_AUDIT_TEST_MYSQL=127.0.0.1:13306 \
           SERENITY_AUDIT_TEST_MYSQL_USER=auditoria \
           SERENITY_AUDIT_TEST_MYSQL_PASSWORD=clave-de-prueba \
           cargo test --test mysql_en_vivo
"""
import asyncio
import hashlib

from mysql_mimic import (
    IdentityProvider,
    MysqlServer,
    NativePasswordAuthPlugin,
    Session,
    User,
)

CLAVE = "clave-de-prueba"
USUARIO = "auditoria"

# `mysql_native_password` guarda SHA1(SHA1(clave)), igual que MySQL.
AUTH_STRING = hashlib.sha1(hashlib.sha1(CLAVE.encode()).digest()).hexdigest()


class Identidad(IdentityProvider):
    def get_plugins(self):
        return [NativePasswordAuthPlugin()]

    def get_default_plugin(self):
        # Una instancia, no el nombre: el servidor le pide el estado inicial.
        return NativePasswordAuthPlugin()

    async def get_user(self, username):
        if username != USUARIO:
            return None
        return User(
            name=USUARIO,
            auth_string=AUTH_STRING,
            auth_plugin=NativePasswordAuthPlugin.name,
        )


class Sesion(Session):
    async def query(self, expression, sql, attrs):
        # mysql-mimic 3.x no acepta una lista de dicts: `ensure_result_set` solo
        # entiende None, un ResultSet, o una tupla (filas, columnas). Una lista
        # falla con «Unexpected result set type».
        texto = sql.strip().upper()
        if texto.startswith("SELECT 1"):
            return ([[1]], ["uno"])
        if "@@SQL_MODE" in texto:
            # Modo por defecto: la barra invertida escapa. El cliente lo pregunta
            # la primera vez que interpola un parámetro, y de la respuesta depende
            # cómo escape, así que hay que contestarlo.
            return ([[""]], ["modo"])
        if "FROM ECHO" in texto:
            # Devuelve la sentencia TAL COMO LLEGÓ. Es lo que permite comprobar el
            # escapado sobre el texto que cruzó la red en vez de sobre lo que el
            # cliente cree haber escrito, que es justo el error que un test escrito
            # por quien escribe el cliente no detecta.
            return ([[sql]], ["sentencia"])
        if texto.startswith("SELECT"):
            # La segunda fila importa tanto como la primera: `detalle` es NULL en
            # una y `vacio` es cadena vacía en las dos. Si el cliente los confunde,
            # una columna sin valor y una columna con valor vacío serían lo mismo.
            return (
                [[1, "ERROR", None, ""], [2, "WARN", "con texto", "x"]],
                ["id", "nivel", "detalle", "vacio"],
            )
        return None


async def main():
    await MysqlServer(
        session_factory=Sesion, identity_provider=Identidad()
    ).serve_forever(host="127.0.0.1", port=13306)


asyncio.run(main())
