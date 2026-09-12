"""Permite ejecutar el paquete como módulo: ``python3 -m serenity_deps_audit``."""

from .cli import main

if __name__ == "__main__":
    raise SystemExit(main())
