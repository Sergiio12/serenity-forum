#!/usr/bin/env python3
"""Enriquece la semilla de demostración de una API en marcha para las capturas.

`DiscoverySeeder` crea las cuentas y los ocho hilos de la portada, pero deja
vacías las superficies que se ven con contenido en un foro vivo: la bandeja de
mensajes privados, las reacciones, el muro de un perfil, los seguidores, la
cola de denuncias o la cuarentena. Este script las rellena con unas pocas
llamadas HTTP reales (solo biblioteca estándar) para que la revisión visual
pantalla a pantalla —`scripts-agent-ai/ui-shots.sh`— tenga algo que enseñar.

Es idempotente en la práctica: repetirlo añade respuestas y mensajes nuevos,
no rompe nada. Uso:

    scripts-agent-ai/api-run.sh 8080      # en otra terminal
    python3 scripts-agent-ai/semilla-demo.py [http://localhost:8080]
"""
import json
import sys
import urllib.error
import urllib.parse
import urllib.request

BASE = sys.argv[1].rstrip("/") if len(sys.argv) > 1 else "http://localhost:8080"
PASSWORD = "Serenidad2026"


def llamar(metodo, ruta, cuerpo=None, token=None):
    """Una petición JSON; devuelve (código, cuerpo parseado o texto)."""
    datos = json.dumps(cuerpo).encode() if cuerpo is not None else None
    peticion = urllib.request.Request(BASE + ruta, data=datos, method=metodo)
    peticion.add_header("Content-Type", "application/json")
    if token:
        peticion.add_header("Authorization", "Bearer " + token)
    try:
        with urllib.request.urlopen(peticion, timeout=30) as respuesta:
            codigo, bruto = respuesta.status, respuesta.read().decode()
    except urllib.error.HTTPError as error:
        codigo, bruto = error.code, error.read().decode()
    try:
        return codigo, json.loads(bruto) if bruto else None
    except ValueError:
        return codigo, bruto


def entrar(usuario):
    codigo, cuerpo = llamar("POST", "/api/auth/login", {"identifier": usuario, "password": PASSWORD})
    if codigo != 200 or not cuerpo or not cuerpo.get("token"):
        sys.exit(f"No se pudo iniciar sesión como {usuario}: {codigo} {cuerpo}")
    return cuerpo["token"]


def paso(etiqueta, codigo, esperado=(200, 201, 204)):
    marca = "✔" if codigo in esperado else "✖"
    print(f"{marca} {etiqueta} → {codigo}")


def hilo_de(titulo_parcial, token):
    """El primer hilo del foro cuyo título contiene el texto."""
    codigo, cuerpo = llamar("GET", "/api/search?q=" + urllib.request.quote(titulo_parcial), token=token)
    if codigo == 200 and cuerpo and cuerpo.get("threads", {}).get("items"):
        return cuerpo["threads"]["items"][0]
    return None


def main():
    paso_a_paso = entrar("paso_a_paso")
    piano = entrar("piano_y_lluvia")
    apuntes = entrar("apuntes_y_cafe")
    nube = entrar("nube_tinta")
    equipo = entrar("EquipoSerenidad")

    # Conversación privada con tres mensajes.
    codigo, conversacion = llamar("POST", "/api/conversations", {
        "title": "¿Cómo llevas la semana?",
        "recipients": ["paso_a_paso"],
        "message": "Hola, vi tu hilo sobre concentración y me sentí identificada. ¿Te apetece que hablemos un rato?",
    }, piano)
    paso("conversación", codigo)
    if codigo == 201 and conversacion:
        cid = conversacion["id"]
        paso("respuesta en la conversación", llamar("POST", f"/api/conversations/{cid}/messages", {
            "body": "¡Claro! Gracias por escribir. Esta semana ha sido dura pero voy tirando, con los pomodoros y paseos cortos.",
        }, paso_a_paso)[0])
        paso("tercer mensaje", llamar("POST", f"/api/conversations/{cid}/messages", {
            "body": "Los paseos me salvan a mí también. Si quieres, mañana te cuento la lista de piano que uso para estudiar.",
        }, piano)[0])

    # Respuestas y reacciones en el hilo de concentración.
    hilo = hilo_de("concentración", paso_a_paso)
    if hilo:
        tid = hilo["id"]
        respuestas = [
            (piano, "A mí me ayuda cambiar de sitio cada dos bloques: biblioteca, cocina y vuelta. El cambio de aire reinicia la cabeza."),
            (nube, "@paso_a_paso yo apago el móvil del todo y dejo solo un papel al lado para apuntar lo que me distrae. Luego lo miro."),
            (apuntes, "Tres bloques y descanso largo de media hora. Los descansos cortos no me sirven; el largo sí."),
        ]
        for token, texto in respuestas:
            paso("respuesta en el hilo", llamar("POST", f"/api/threads/{tid}/posts", {"content": texto}, token)[0])
        codigo, detalle = llamar("GET", f"/api/threads/{tid}", token=paso_a_paso)
        if codigo == 200 and detalle and detalle["posts"]["items"]:
            primero = detalle["posts"]["items"][0]["id"]
            for token, tipo in ((piano, "LIKE"), (nube, "LOVE"), (apuntes, "LIKE")):
                paso(f"reacción {tipo}", llamar("POST", f"/api/posts/{primero}/react", {"type": tipo}, token)[0])
            if len(detalle["posts"]["items"]) > 1:
                paso("denuncia abierta", llamar("POST", "/api/reports", {
                    "postId": detalle["posts"]["items"][1]["id"],
                    "reason": "Creo que este mensaje enlaza a un método sin base; ¿lo revisáis?",
                    "category": "OTHER",
                }, nube)[0], (201, 400, 409))

    # Cuarentena: el equipo aprueba lo retenido para que el hilo se vea completo.
    codigo, retenidos = llamar("GET", "/api/moderation/quarantine", token=equipo)
    if codigo == 200 and isinstance(retenidos, list):
        for retenido in retenidos:
            paso("cuarentena aprobada", llamar("POST", f"/api/moderation/quarantine/{retenido['postId']}/approve",
                                               token=equipo)[0])

    # Muro del perfil, comentario y seguidor.
    paso("estado en el muro propio", llamar("POST", "/api/members/paso_a_paso/wall", {
        "body": "Hoy toca descansar, beber agua y no mirar el móvil después de las once.",
    }, paso_a_paso)[0])
    codigo, muro = llamar("POST", "/api/members/paso_a_paso/wall", {
        "body": "Me alegró leerte hoy. Un abrazo grande y a por la semana.",
    }, piano)
    paso("mensaje en el muro", codigo)
    if codigo == 201 and muro:
        paso("comentario en el muro", llamar("POST", f"/api/profile-posts/{muro['id']}/comments", {
            "body": "Gracias, de verdad. Aquí seguimos.",
        }, paso_a_paso)[0])
    paso("piano sigue a paso", llamar("POST", "/api/members/paso_a_paso/follow", token=piano)[0], (201, 409))

    # Etiquetas vigiladas: piano vigila «concentración» y paso abre un hilo nuevo con ella.
    etiqueta = urllib.parse.quote("concentración")
    paso("piano vigila «concentración»", llamar("POST", f"/api/tags/{etiqueta}/watch", token=piano)[0], (200, 404))
    paso("hilo nuevo con la etiqueta", llamar("POST", "/api/categories/estudios/threads", {
        "title": "Playlist para estudiar sin perder el hilo",
        "content": "Comparto la lista que uso: piezas de piano lentas, sin letra, de unos 25 minutos. ¿Qué usáis vosotras?",
        "tags": ["concentración", "música"],
    }, paso_a_paso)[0], (201, 400, 404))
    # Un miembro nuevo aún pasa por la cuarentena: el aviso a quien vigila la
    # etiqueta llega cuando el equipo aprueba el arranque del hilo.
    codigo, retenidos = llamar("GET", "/api/moderation/quarantine", token=equipo)
    if codigo == 200 and isinstance(retenidos, list):
        for retenido in retenidos:
            paso("arranque aprobado", llamar("POST", f"/api/moderation/quarantine/{retenido['postId']}/approve",
                                             token=equipo)[0])

    # Una sanción ya levantada: la pestaña «Sanciones» muestra una fila con su
    # ficha (U-58) y la cuenta sancionada vuelve a entrar con normalidad.
    codigo, sanciones = llamar("GET", "/api/moderation/bans?size=50", token=equipo)
    ya = codigo == 200 and any(s.get("username") == "apuntes_y_cafe" for s in (sanciones or {}).get("items", []))
    if not ya:
        codigo, sancion = llamar("POST", "/api/moderation/users/apuntes_y_cafe/ban", {
            "reason": "Demostración: tono brusco repetido en un hilo de desahogo. Se levanta tras hablarlo.",
            "durationSeconds": 3600,
        }, token=equipo)
        paso("sanción de demostración", codigo, (200, 201))
        if codigo in (200, 201) and sancion:
            paso("sanción levantada", llamar("POST", f"/api/moderation/bans/{sancion['id']}/lift", {
                "note": "Hablado por mensaje privado; retirada antes de tiempo.",
            }, token=equipo)[0])


if __name__ == "__main__":
    main()
