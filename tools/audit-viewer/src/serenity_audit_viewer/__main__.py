"""Permite ejecutar la consola como ``python -m serenity_audit_viewer``."""

from .cli import main

if __name__ == "__main__":
    raise SystemExit(main())
