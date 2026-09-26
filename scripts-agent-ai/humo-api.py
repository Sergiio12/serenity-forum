#!/usr/bin/env python3
"""Humo de la API en marcha: recorre los flujos reales y señala lo que falla.

No sustituye a la suite (293 pruebas de integración con contexto completo):
la complementa donde la suite es fina. Hay 88 peticiones HTTP repartidas entre
28 controladores y 85 endpoints de escritura, así que lo que este script busca
es precisamente lo que esa proporción deja fuera: errores de la capa web al
ejecutar flujos completos de punta a punta sobre un servidor real.

Clasifica cada respuesta:
  · 5xx            -> fallo del servidor. Siempre es un defecto.
  · 4xx esperado   -> el endpoint rechaza la entrada a propósito (se indica cuál).
  · 4xx inesperado -> sospechoso: o el contrato cambió o falta algo.
"""
import json
import urllib.error
import urllib.request

BASE = "http://localhost:8080"
TOKEN = None
FALLOS = []
SOSPECHAS = []
BIEN = 0


def llamar(metodo, ruta, cuerpo=None, token=None, espera=(200, 201, 204)):
    """Hace una petición y devuelve (código, cuerpo parseado o texto)."""
    global BIEN
    url = BASE + ruta
    datos = json.dumps(cuerpo).encode() if cuerpo is not None else None
    peticion = urllib.request.Request(url, data=datos, method=metodo)
    peticion.add_header("Content-Type", "application/json")
    if token:
        peticion.add_header("Authorization", "Bearer " + token)
    try:
        with urllib.request.urlopen(peticion, timeout=30) as respuesta:
            codigo = respuesta.status
            bruto = respuesta.read().decode()
    except urllib.error.HTTPError as error:
        codigo = error.code
        bruto = error.read().decode()
    except Exception as error:  # noqa: BLE001 - interesa cualquier excepción de red
        FALLOS.append(f"{metodo} {ruta} -> EXCEPCIÓN {error}")
        return 0, None

    try:
        parseado = json.loads(bruto) if bruto else None
    except json.JSONDecodeError:
        parseado = bruto[:300]

    if codigo in espera:
        BIEN += 1
        return codigo, parseado
    if 500 <= codigo < 600:
        FALLOS.append(f"{metodo} {ruta} -> {codigo} {str(parseado)[:260]}")
    else:
        SOSPECHAS.append(f"{metodo} {ruta} -> {codigo} {str(parseado)[:200]}")
    return codigo, parseado


def paso(nombre, codigo, dato, claves=()):
    """Muestra el resultado y devuelve el dato si trae lo que se necesita."""
    estado = "ok " if codigo and codigo < 400 else "MAL"
    extra = ""
    if isinstance(dato, dict) and claves:
        extra = " " + ", ".join(f"{k}={dato.get(k)}" for k in claves if k in dato)
    print(f"  [{estado}] {nombre}: {codigo}{extra}")
    return dato


print("=== Flujos de usuario ===")
c, r = llamar("POST", "/api/auth/register",
              {"username": "humo_usuario", "email": "humo@serenity.local",
               "password": "ContrasenaSegura123", "acceptRules": True})
paso("registro", c, r)

c, r = llamar("POST", "/api/auth/login",
              {"identifier": "humo_usuario", "password": "ContrasenaSegura123"})
paso("login", c, r, ("token",))
TOKEN = r.get("token") if isinstance(r, dict) else None
if not TOKEN:
    c, r = llamar("POST", "/api/auth/login",
                  {"identifier": "admin", "password": "Serenidad2026"})
    TOKEN = r.get("token") if isinstance(r, dict) else None
    print("  (usando admin: el registro nuevo no dio token)")

c, categorias = llamar("GET", "/api/categories", token=TOKEN)
slug = None
if isinstance(categorias, list) and categorias:
    for cat in categorias:
        for foro in cat.get("forums", []) or []:
            slug = foro.get("slug")
            if slug:
                break
        if slug:
            break
    if not slug:
        slug = categorias[0].get("slug")
print(f"  [..] foro de pruebas: {slug}")

c, r = llamar("POST", f"/api/categories/{slug}/threads",
              {"title": "Hilo del humo", "content": "Contenido del hilo de prueba."},
              token=TOKEN, espera=(200, 201))
hilo = paso("crear hilo", c, r, ("id", "slug"))
HILO = r.get("id") if isinstance(r, dict) else None

if HILO:
    c, r = llamar("POST", f"/api/threads/{HILO}/posts",
                  {"content": "Primera respuesta del humo."}, token=TOKEN, espera=(200, 201))
    respuesta = paso("responder al hilo", c, r, ("id",))
    POST = r.get("id") if isinstance(r, dict) else None

    if POST:
        paso("reaccionar", *llamar("POST", f"/api/posts/{POST}/react",
                                   {"type": "LIKE"}, token=TOKEN, espera=(200, 201, 204)))
        paso("editar respuesta", *llamar("PUT", f"/api/posts/{POST}",
                                         {"content": "Respuesta editada por el humo."},
                                         token=TOKEN))
        paso("historial de edición", *llamar("GET", f"/api/posts/{POST}/edit-history",
                                             token=TOKEN))
        paso("marcar como spam", *llamar("POST", f"/api/posts/{POST}/spam",
                                         {"reason": "Prueba del humo."},
                                         token=TOKEN, espera=(200, 201, 202, 204, 403, 409)))

    paso("marcar hilo", *llamar("POST", f"/api/threads/{HILO}/bookmark", token=TOKEN,
                                espera=(200, 201, 204)))
    paso("vigilar hilo", *llamar("POST", f"/api/threads/{HILO}/watch", token=TOKEN,
                                 espera=(200, 201, 204)))
    paso("visitar foro", *llamar("POST", f"/api/categories/{slug}/visit", token=TOKEN,
                                 espera=(200, 204)))

paso("denunciar", *llamar("POST", "/api/reports",
                          {"targetType": "POST", "targetId": 1, "reason": "Prueba"},
                          token=TOKEN, espera=(200, 201, 400, 404, 409)))

paso("muro de admin", *llamar("POST", "/api/members/admin/wall",
                              {"content": "Mensaje de humo en el muro."},
                              token=TOKEN, espera=(200, 201)))
paso("seguir a admin", *llamar("POST", "/api/members/admin/follow", token=TOKEN,
                               espera=(200, 201, 204)))
paso("estado de ánimo", *llamar("PUT", "/api/mood/today",
                                {"mood": "CALM", "note": "Humo."}, token=TOKEN,
                                espera=(200, 201, 204, 400)))
paso("presencia", *llamar("POST", "/api/presence/ping", token=TOKEN,
                          espera=(200, 204)))
paso("notificaciones", *llamar("GET", "/api/notifications", token=TOKEN))
paso("leer todas", *llamar("POST", "/api/notifications/read-all", token=TOKEN,
                           espera=(200, 204)))
paso("ticket de stream", *llamar("POST", "/api/notifications/stream-ticket",
                                 token=TOKEN, espera=(200, 201)))
paso("perfil propio", *llamar("PUT", "/api/members/me",
                              {"bio": "Biografía del humo."}, token=TOKEN,
                              espera=(200, 400)))
paso("ajustes propios", *llamar("PUT", "/api/members/me/settings",
                                {"emailNotifications": True}, token=TOKEN,
                                espera=(200, 400)))
paso("buscar", *llamar("GET", "/api/search?q=humo", token=TOKEN))
paso("estadísticas", *llamar("GET", "/api/stats", token=TOKEN))
paso("novedades", *llamar("GET", "/api/whats-new", token=TOKEN))
paso("miembros", *llamar("GET", "/api/members", token=TOKEN))
paso("trofeos", *llamar("GET", "/api/trophies", token=TOKEN))
paso("etiquetas", *llamar("GET", "/api/tags", token=TOKEN))
paso("config del sitio", *llamar("GET", "/api/site", token=TOKEN,
                                 espera=(200, 404)))

print()
print("=== Flujos de conversación ===")
c, r = llamar("POST", "/api/conversations",
              {"participants": ["admin"], "title": "Humo", "content": "Hola."},
              token=TOKEN, espera=(200, 201, 400))
paso("crear conversación", c, r, ("id",))
CONV = r.get("id") if isinstance(r, dict) else None
if CONV:
    paso("responder conversación", *llamar("POST", f"/api/conversations/{CONV}/messages",
                                           {"content": "Segundo mensaje."}, token=TOKEN,
                                           espera=(200, 201)))
    paso("marcar leída", *llamar("POST", f"/api/conversations/{CONV}/read", token=TOKEN,
                                 espera=(200, 204)))

print()
print("=== Flujos de moderación y administración (admin) ===")
c, r = llamar("POST", "/api/auth/login", {"identifier": "admin", "password": "Serenidad2026"})
ADMIN = r.get("token") if isinstance(r, dict) else None
paso("login admin", c, r, ("token",) if not ADMIN else ())

paso("denuncias", *llamar("GET", "/api/reports", token=ADMIN, espera=(200, 404)))
paso("apelaciones", *llamar("GET", "/api/appeals", token=ADMIN, espera=(200, 404)))
paso("avisar", *llamar("POST", "/api/moderation/users/humo_usuario/warn",
                       {"reason": "Aviso de humo."}, token=ADMIN,
                       espera=(200, 201, 400, 404)))
paso("notas del miembro", *llamar("POST", "/api/moderation/users/humo_usuario/notes",
                                  {"content": "Nota de humo."}, token=ADMIN,
                                  espera=(200, 201, 400, 404)))
paso("cuentas relacionadas", *llamar("GET", "/api/moderation/related?username=humo_usuario",
                                     token=ADMIN, espera=(200, 400, 404)))
paso("invitaciones", *llamar("POST", "/api/admin/invites", {"uses": 1}, token=ADMIN,
                             espera=(200, 201, 400)))
paso("filtro de palabras", *llamar("POST", "/api/admin/word-filters",
                                   {"word": "humoprohibida", "action": "REPLACE"},
                                   token=ADMIN, espera=(200, 201, 400)))
paso("config del sitio (admin)", *llamar("PUT", "/api/admin/site",
                                         {"forumTitle": "Serenity"}, token=ADMIN,
                                         espera=(200, 204, 400)))
paso("registro de auditoría", *llamar("GET", "/api/admin/records", token=ADMIN,
                                      espera=(200, 404)))
paso("permisos", *llamar("PUT", "/api/admin/users/humo_usuario/permissions",
                         {"permissions": []}, token=ADMIN, espera=(200, 204, 400, 404)))

print()
print("=== Resultado ===")
print(f"  peticiones correctas : {BIEN}")
print(f"  fallos del servidor  : {len(FALLOS)}")
print(f"  respuestas sospechosas: {len(SOSPECHAS)}")
for f in FALLOS:
    print("  [5xx] " + f)
for s in SOSPECHAS:
    print("  [???] " + s)
