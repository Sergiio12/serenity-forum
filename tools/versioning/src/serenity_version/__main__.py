"""Permite ejecutar la herramienta como ``python -m serenity_version``."""

from .cli import main

if __name__ == "__main__":
    raise SystemExit(main())
