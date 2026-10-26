"""Lectura de las fuentes Java: los textos que el servidor dice a una persona.

El contrato es el mismo que en el SPA (ADR 0027): el texto español es la
clave y ``apps/api-java/src/main/resources/i18n/<idioma>.json`` da la
traducción. Aquí se buscan los puntos por los que un texto sale hacia el
cliente —el mensaje de una excepción de dominio, el detalle de un problema
RFC 7807, el ``message`` de una anotación de validación, una ``MessageKey``—
y se recoge el literal que llega a cada uno.

No se interpreta Java de verdad: se quitan comentarios, se localizan las
llamadas por su nombre y se lee el argumento del mensaje. Un argumento puede
ser un literal, varios literales unidos con ``+``, una constante
``static final`` (se resuelve, también entre ficheros, como hace el compilador
con las expresiones constantes) o un condicional cuyas dos ramas son textos.
Un literal mezclado con una variable (``"Hola " + nombre``) es un hallazgo: la
clave sería distinta en cada petición y no habría traducción posible; la forma
correcta es un marcador (``"Hola {0}"``, nombre). Una variable sin literal
alguno (``throw new BadRequestException(reason)``) es un paso de mano que esta
herramienta no puede seguir; se lista en el informe para que lo revise una
persona, pero no es un fallo.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from pathlib import Path

#: Llamadas que emiten un texto y la posición (0-based) del argumento que lo lleva.
MESSAGE_CALLS: dict[str, int] = {
    "Notice.of": 0,
    "new BadRequestException": 0,
    "new ConflictException": 0,
    "new ForbiddenException": 0,
    "new NotFoundException": 0,
    "new RateLimitedException": 0,
    "new FloodingException": 0,
    "guard": 2,
    "new MailUnavailableException": 0,
    "new BadCredentialsException": 0,
    "NotFoundException.of": 0,
    "MessageKey.of": 0,
    "messages.translate": 0,
    "new ResponseStatusException": 1,
    "PublicRef.idOf": 3,
    "rejections.reject": 3,
    "authority.requireAuthorOrModerator": 2,
}
#: ``build(HttpStatus.X, "…", …)`` en el manejador y ``super(HttpStatus.X, "…")`` en ApiException.
STATUS_CALLS = ("build", "super")
#: ``@NotBlank(message = "…")`` y compañía: tras ``(`` o ``,``, nunca ``String message =``.
ANNOTATION_MESSAGE = re.compile(r"[(,]\s*message\s*=\s*")
CALL = re.compile(
    r"(?<![\w.])("
    + "|".join(re.escape(name) for name in (*MESSAGE_CALLS, *STATUS_CALLS))
    + r")\s*\("
)
CONSTANT = re.compile(
    r"\bstatic\s+final\s+(?:String|int|long)\s+([A-Z][A-Z0-9_]*)\s*=\s*"
)
IDENTIFIER = re.compile(r"^[A-Za-z_][\w.]*$")
#: Un tipo delante del nombre (``ProblemDetail build(``) es una declaración, no una llamada.
DECLARATION = re.compile(r"(?<![\w.])(?!return\b|throw\b|else\b|new\b)[A-Za-z_][\w<>\[\]]*\s+$")
PLACEHOLDER = re.compile(r"\{(\d+)\}")
STRING_LITERAL = re.compile(r'"((?:[^"\\\n]|\\.)*)"')
#: Ficheros que reenvían el texto de otro (utilidades): sus variables no son pasos a revisar.
FORWARDERS = (
    "common/PublicRef.java",
    "common/i18n/ServerMessages.java",
    "moderation/ContentAuthority.java",
)
#: Una clase de excepción reenvía su ``message`` al ``super`` o a una fábrica: tampoco es un paso.
FORWARDER_SUFFIX = "Exception.java"
ESCAPES = {"n": "\n", "t": "\t", "r": "\r", "\"": "\"", "\\": "\\", "'": "'"}


@dataclass
class Message:
    """Un texto que sale del servidor y el fichero que lo emite."""

    text: str
    path: Path
    line: int


@dataclass
class ServerUsage:
    """Lo que la lectura de un árbol Java deja: claves, mezclas y pasos de mano."""

    messages: list[Message] = field(default_factory=list)
    #: ``"literal " + variable``: imposible de traducir, hay que usar marcadores.
    mixed: list[Message] = field(default_factory=list)
    #: ``throw new X(variable)``: la herramienta no ve el texto, lo revisa una persona.
    dynamic: list[Message] = field(default_factory=list)

    @property
    def keys(self) -> dict[str, list[Path]]:
        where: dict[str, list[Path]] = {}
        for message in self.messages:
            where.setdefault(message.text, []).append(message.path)
        return where


def strip_comments(source: str) -> str:
    """Quita comentarios conservando las posiciones de línea y los literales intactos."""
    out: list[str] = []
    i, n = 0, len(source)
    while i < n:
        ch = source[i]
        if source.startswith('"""', i):
            end = source.find('"""', i + 3)
            end = n if end < 0 else end + 3
            # Un bloque de texto no es un mensaje (SQL, correos): se deja como literal vacío.
            out.append('""' + "\n" * source.count("\n", i, end))
            i = end
        elif ch == '"' or ch == "'":
            j = i + 1
            while j < n and source[j] != ch:
                j += 2 if source[j] == "\\" else 1
            out.append(source[i:j + 1])
            i = j + 1
        elif source.startswith("//", i):
            end = source.find("\n", i)
            i = n if end < 0 else end
        elif source.startswith("/*", i):
            end = source.find("*/", i + 2)
            end = n if end < 0 else end + 2
            out.append("\n" * source.count("\n", i, end))
            i = end
        else:
            out.append(ch)
            i += 1
    return "".join(out)


def unescape(raw: str) -> str:
    return re.sub(r"\\(.)", lambda m: ESCAPES.get(m.group(1), m.group(1)), raw)


def split_top_level(expr: str, separators: str) -> list[str]:
    """Parte una expresión por los separadores que no están entre comillas ni paréntesis."""
    parts: list[str] = []
    depth = 0
    quote: str | None = None
    start = 0
    i = 0
    while i < len(expr):
        ch = expr[i]
        if quote:
            if ch == "\\":
                i += 1
            elif ch == quote:
                quote = None
        elif ch in "\"'":
            quote = ch
        elif ch in "([{":
            depth += 1
        elif ch in ")]}":
            depth -= 1
        elif depth == 0 and ch in separators:
            parts.append(expr[start:i])
            start = i + 1
        i += 1
    parts.append(expr[start:])
    return [part.strip() for part in parts]


def balanced_arguments(source: str, open_paren: int) -> tuple[list[str], int]:
    """Los argumentos de la llamada cuyo ``(`` está en ``open_paren`` y dónde acaba."""
    depth = 0
    quote: str | None = None
    i = open_paren
    while i < len(source):
        ch = source[i]
        if quote:
            if ch == "\\":
                i += 1
            elif ch == quote:
                quote = None
        elif ch in "\"'":
            quote = ch
        elif ch in "([{":
            depth += 1
        elif ch in ")]}":
            depth -= 1
            if depth == 0:
                inner = source[open_paren + 1:i]
                return ([] if not inner.strip() else split_top_level(inner, ",")), i
        i += 1
    return [], len(source)


class ConstantTable:
    """Las constantes ``static final`` de texto y número de todo el árbol, por nombre simple."""

    def __init__(self) -> None:
        self.raw: dict[str, str] = {}
        self.cache: dict[str, str | None] = {}

    def collect(self, source: str) -> None:
        for match in CONSTANT.finditer(source):
            end = source.find(";", match.end())
            if end > 0:
                self.raw[match.group(1)] = source[match.end():end].strip()

    def resolve(self, name: str) -> str | None:
        """El valor plegado de ``NAME`` o ``Clase.NAME``; ``None`` si no es constante."""
        simple = name.rsplit(".", 1)[-1]
        if simple in self.cache:
            return self.cache[simple]
        self.cache[simple] = None  # corta ciclos
        raw = self.raw.get(simple)
        folded = None if raw is None else fold(raw, self)
        self.cache[simple] = folded
        return folded


def fold(expr: str, constants: ConstantTable) -> str | None:
    """Pliega ``"a" + CONST + "b"``; ``None`` si alguna pieza no es constante."""
    pieces: list[str] = []
    for piece in split_top_level(expr, "+"):
        literal = STRING_LITERAL.fullmatch(piece)
        if literal:
            pieces.append(unescape(literal.group(1)))
        elif re.fullmatch(r"\d+L?", piece):
            pieces.append(piece.rstrip("L"))
        elif IDENTIFIER.match(piece):
            value = constants.resolve(piece)
            if value is None:
                return None
            pieces.append(value)
        else:
            return None
    return "".join(pieces)


def texts_of(expr: str, constants: ConstantTable) -> tuple[list[str], bool, bool]:
    """Los textos de un argumento: (textos, mezcla literal+variable, paso de variable)."""
    expr = expr.strip()
    if not expr:
        return [], False, False
    if "?" in expr:
        condition, _, branches = expr.partition("?")
        if "?" not in condition and '"' not in condition:
            texts: list[str] = []
            mixed = dynamic = False
            for branch in split_top_level(branches, ":"):
                found, branch_mixed, branch_dynamic = texts_of(branch, constants)
                texts += found
                mixed = mixed or branch_mixed
                dynamic = dynamic or branch_dynamic
            return texts, mixed, dynamic
    folded = fold(expr, constants)
    if folded is not None:
        return [folded], False, False
    has_literal = any(STRING_LITERAL.fullmatch(p) for p in split_top_level(expr, "+"))
    return [], has_literal, not has_literal


def scan_java(path: Path, source: str, constants: ConstantTable, usage: ServerUsage) -> None:
    """Añade a ``usage`` los textos que emite un fichero ya sin comentarios."""
    forwarder = str(path).replace("\\", "/").endswith(FORWARDERS)
    for match in CALL.finditer(source):
        name = match.group(1)
        if DECLARATION.search(source, 0, match.start()):
            continue  # ``ProblemDetail build(HttpStatus status, …)``: la firma, no una llamada
        args, _ = balanced_arguments(source, match.end() - 1)
        forwards = forwarder or path.name.endswith(FORWARDER_SUFFIX)
        if name in STATUS_CALLS:
            # ``build`` es el del manejador (``.build(`` de un builder no casa); un
            # ``super`` solo cuenta cuando lleva el estado delante, como ApiException.
            if len(args) < 2 or (name == "super" and not args[0].startswith("HttpStatus.")):
                continue
            index = 1
        else:
            index = MESSAGE_CALLS[name]
        if len(args) <= index:
            continue
        line = source.count("\n", 0, match.start()) + 1
        record(usage, args[index], constants, path, line, forwards)
    for match in ANNOTATION_MESSAGE.finditer(source):
        value = first_argument(source, match.end())
        line = source.count("\n", 0, match.start()) + 1
        record(usage, value, constants, path, line, forwarder)


def first_argument(source: str, start: int) -> str:
    """El texto desde ``start`` hasta la coma o el paréntesis que cierra el argumento."""
    depth = 0
    quote: str | None = None
    i = start
    while i < len(source):
        ch = source[i]
        if quote:
            if ch == "\\":
                i += 1
            elif ch == quote:
                quote = None
        elif ch in "\"'":
            quote = ch
        elif ch in "([{":
            depth += 1
        elif ch in ")]}":
            if depth == 0:
                break
            depth -= 1
        elif ch == "," and depth == 0:
            break
        i += 1
    return source[start:i].strip()


def record(usage: ServerUsage, expr: str, constants: ConstantTable, path: Path, line: int,
           forwarder: bool) -> None:
    texts, mixed, dynamic = texts_of(expr, constants)
    for text in texts:
        usage.messages.append(Message(text, path, line))
    if mixed:
        usage.mixed.append(Message(" ".join(expr.split()), path, line))
    elif dynamic and not forwarder:
        usage.dynamic.append(Message(" ".join(expr.split()), path, line))


def scan_java_tree(root: Path) -> ServerUsage:
    """Lee ``root`` (``src/main/java``) dos veces: constantes primero, mensajes después."""
    files = sorted(root.rglob("*.java"))
    sources = {path: strip_comments(path.read_text(encoding="utf-8")) for path in files}
    constants = ConstantTable()
    for source in sources.values():
        constants.collect(source)
    usage = ServerUsage()
    for path, source in sources.items():
        scan_java(path, source, constants, usage)
    return usage
