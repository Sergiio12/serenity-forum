"""La ventana de la consola de auditoría (Tkinter, sin dependencias externas).

Estructura, de arriba abajo: barra de filtros, tabla de eventos con color por
gravedad, detalle del evento seleccionado y una barra de estado que resume lo que
se está viendo. La ventana no calcula nada: filtra con :mod:`filters` y resume
con :mod:`stats`, que son las piezas probadas sin pantalla.
"""

from __future__ import annotations

import tkinter as tk
from collections.abc import Callable
from tkinter import filedialog, messagebox, ttk

from ..filters import FilterError, parse
from ..model import AuditEvent
from ..redact import hits, redact_text
from ..report import to_csv, to_markdown
from ..stats import Summary, summarize
from .theme import FONTS, palette

__all__ = ["AuditWindow", "run"]

_COLUMNS = (
    ("createdAt", "Cuándo", 130),
    ("severity", "Gravedad", 80),
    ("category", "Área", 90),
    ("actor", "Miembro", 120),
    ("label", "Acción", 190),
    ("detail", "Detalle", 460),
)


class AuditWindow:
    """La ventana principal, sobre una lista de eventos ya cargada."""

    def __init__(
        self,
        events: list[AuditEvent],
        title: str = "Serenity · Auditoría",
        dark: bool = True,
        search: Callable[[str], None] | None = None,
    ) -> None:
        self.events = events
        self.filtered = list(events)
        self.colors = palette(dark)
        self.search = search
        self._order_column = "createdAt"
        self._order_descending = True

        self.root = tk.Tk()
        self.root.title(title)
        self.root.geometry("1180x720")
        self.root.minsize(900, 560)
        self._build_styles()
        self._build_layout()
        self.apply_filter("")
        self.root.bind("<Escape>", lambda _event: self._clear_filters())

    # ── Construcción de la interfaz ─────────────────────────────────────────
    def _build_styles(self) -> None:
        style = ttk.Style(self.root)
        if "clam" in style.theme_names():
            style.theme_use("clam")
        c = self.colors
        self.root.configure(background=c["bg"])
        style.configure(".", background=c["bg"], foreground=c["text"], font=FONTS["body"])
        style.configure("TFrame", background=c["bg"])
        style.configure("Panel.TFrame", background=c["panel"], relief="flat")
        style.configure("TLabel", background=c["bg"], foreground=c["text"])
        style.configure("Header.TLabel", background=c["panel_header"], foreground=c["text"], font=FONTS["heading"])
        style.configure("Muted.TLabel", background=c["bg"], foreground=c["text_faint"], font=FONTS["small"])
        style.configure("TButton", background=c["panel_raised"], foreground=c["text"], padding=(10, 4))
        style.map("TButton", background=[("active", c["accent_soft"])])
        style.configure("TEntry", fieldbackground=c["panel"], foreground=c["text"], insertcolor=c["text"])
        style.configure("TCombobox", fieldbackground=c["panel"], background=c["panel_raised"], foreground=c["text"])
        style.configure("TSeparator", background=c["line"])
        style.configure(
            "Treeview",
            background=c["panel"],
            fieldbackground=c["panel"],
            foreground=c["text"],
            rowheight=22,
            borderwidth=0,
        )
        style.configure(
            "Treeview.Heading",
            background=c["panel_header"],
            foreground=c["text_soft"],
            relief="flat",
            font=FONTS["small"],
        )
        style.map("Treeview", background=[("selected", c["accent_soft"])], foreground=[("selected", c["accent"])])
        style.configure("TNotebook", background=c["bg"], borderwidth=0)
        style.configure("TNotebook.Tab", background=c["panel_header"], foreground=c["text_soft"], padding=(12, 5))
        style.map("TNotebook.Tab", background=[("selected", c["panel"])], foreground=[("selected", c["accent"])])

    def _build_layout(self) -> None:
        self._build_toolbar()
        panes = ttk.Panedwindow(self.root, orient="vertical")
        panes.pack(fill="both", expand=True, padx=10, pady=(0, 4))
        panes.add(self._build_table(panes), weight=4)
        panes.add(self._build_details(panes), weight=1)
        self._build_status()

    def _build_toolbar(self) -> None:
        bar = ttk.Frame(self.root, style="Panel.TFrame")
        bar.pack(fill="x", padx=10, pady=10)
        ttk.Label(bar, text="Buscar", style="Header.TLabel").pack(side="left", padx=(8, 6), pady=6)

        self.search_var = tk.StringVar()
        entry = ttk.Entry(bar, textvariable=self.search_var, width=46)
        entry.pack(side="left", pady=6)
        entry.bind("<Return>", lambda _event: self.apply_filter(self.search_var.get()))
        entry.bind("<KP_Enter>", lambda _event: self.apply_filter(self.search_var.get()))

        ttk.Button(bar, text="Filtrar", command=lambda: self.apply_filter(self.search_var.get())).pack(
            side="left", padx=6
        )
        ttk.Button(bar, text="Limpiar", command=self._clear_filters).pack(side="left")

        self.redact_var = tk.BooleanVar(value=False)
        ttk.Checkbutton(
            bar,
            text="Anonimizar datos personales",
            variable=self.redact_var,
            command=self._refresh_details,
        ).pack(side="left", padx=14)

        ttk.Button(bar, text="Exportar…", command=self.export).pack(side="right", padx=(6, 8))
        ttk.Button(bar, text="Recargar", command=self._reload).pack(side="right")

        hint = ttk.Label(
            bar,
            text='Ej.: actor:admin severity>=warning since:2026-09-01 text:"contraseña"',
            style="Muted.TLabel",
        )
        hint.pack(side="left", padx=14)

    def _build_table(self, parent: tk.Misc) -> ttk.Frame:
        frame = ttk.Frame(parent, style="Panel.TFrame")
        self.table = ttk.Treeview(
            frame, columns=[name for name, _label, _width in _COLUMNS], show="headings", selectmode="browse"
        )
        for name, label, width in _COLUMNS:
            self.table.heading(name, text=label, command=lambda column=name: self.sort_by(column))
            self.table.column(name, width=width, anchor="w", stretch=(name == "detail"))
        for severity in ("critical", "warning", "notice", "info"):
            self.table.tag_configure(severity, foreground=self.colors.severity(severity))

        scroll = ttk.Scrollbar(frame, orient="vertical", command=self.table.yview)
        self.table.configure(yscrollcommand=scroll.set)
        self.table.pack(side="left", fill="both", expand=True, padx=(8, 0), pady=8)
        scroll.pack(side="right", fill="y", pady=8, padx=(0, 8))
        self.table.bind("<<TreeviewSelect>>", lambda _event: self._refresh_details())
        return frame

    def _build_details(self, parent: tk.Misc) -> ttk.Frame:
        frame = ttk.Frame(parent, style="Panel.TFrame")
        self.detail_title = ttk.Label(frame, text="Detalle del evento", style="Header.TLabel")
        self.detail_title.pack(anchor="w", fill="x", padx=8, pady=(6, 0))

        self.detail_text = tk.Text(
            frame,
            height=7,
            wrap="word",
            background=self.colors["panel_raised"],
            foreground=self.colors["text"],
            insertbackground=self.colors["text"],
            relief="flat",
            font=FONTS["mono"],
        )
        self.detail_text.pack(fill="both", expand=True, padx=8, pady=8)
        self.detail_text.configure(state="disabled")
        return frame

    def _build_status(self) -> None:
        bar = ttk.Frame(self.root)
        bar.pack(fill="x", padx=10, pady=(0, 8))
        self.status_var = tk.StringVar(value="")
        ttk.Label(bar, textvariable=self.status_var, style="Muted.TLabel").pack(side="left")
        self.summary_var = tk.StringVar(value="")
        ttk.Label(bar, textvariable=self.summary_var, style="Muted.TLabel").pack(side="right")

    # ── Filtrado y ordenación ───────────────────────────────────────────────
    def apply_filter(self, expression: str) -> None:
        """Aplica una expresión de filtro y repinta la tabla."""
        try:
            spec = parse(expression)
        except FilterError as error:
            messagebox.showerror("Filtro no válido", str(error), parent=self.root)
            return
        self.search_var.set(expression)
        self.spec = spec
        self.filtered = spec.apply(self.events)
        self.refresh()

    def _clear_filters(self) -> None:
        self.search_var.set("")
        self.apply_filter("")

    def sort_by(self, column: str) -> None:
        """Ordena por la columna pulsada, alternando el sentido."""
        self._order_descending = not self._order_descending if column == self._order_column else True
        self._order_column = column
        self.refresh()

    def refresh(self) -> None:
        """Vuelve a pintar la tabla y el resumen con los eventos filtrados."""
        rows = self._sorted_rows()
        self.table.delete(*self.table.get_children())
        for event in rows:
            row = event.as_row(redact=self.redact_var.get())
            self.table.insert(
                "", "end", iid=str(event.id), values=[row[name] for name, _label, _width in _COLUMNS],
                tags=(event.severity,),
            )
        summary = summarize(self.filtered)
        self.status_var.set(
            f"{summary.total} de {len(self.events)} eventos · {self.spec.describe()}"
        )
        self.summary_var.set(
            f"graves {summary.by_severity.get('critical', 0)} · "
            f"avisos {summary.by_severity.get('warning', 0)} · {summary.span}"
        )
        self._refresh_details(summary)

    def _sorted_rows(self) -> list[AuditEvent]:
        key = {
            "createdAt": lambda event: event.created_at,
            "severity": lambda event: event.severity,
            "category": lambda event: event.category,
            "actor": lambda event: event.actor.lower(),
            "label": lambda event: event.label.lower(),
            "detail": lambda event: event.detail.lower(),
        }[self._order_column]
        return sorted(self.filtered, key=key, reverse=self._order_descending)

    # ── Detalle ─────────────────────────────────────────────────────────────
    def selected_event(self) -> AuditEvent | None:
        """El evento seleccionado, o ``None`` si no hay ninguno."""
        selection = self.table.selection()
        if not selection:
            return None
        wanted = int(selection[0])
        return next((event for event in self.filtered if event.id == wanted), None)

    def _refresh_details(self, summary: Summary | None = None) -> None:
        event = self.selected_event()
        self.detail_text.configure(state="normal")
        self.detail_text.delete("1.0", "end")
        if event is None:
            self.detail_title.configure(text="Detalle del evento")
            self.detail_text.insert("end", "Selecciona un evento de la tabla para verlo completo.\n")
            self.detail_text.insert("end", "\nResumen: " + _summary_line(summary or summarize(self.filtered)))
        else:
            row = event.as_row()
            self.detail_title.configure(text=f"{row['label']} · {row['createdAt']}")
            self.detail_text.insert("end", f"Miembro:   {row['actor'] or '(sin identificar)'}\n")
            self.detail_text.insert("end", f"Acción:    {row['action']}   ({row['severity']}, {row['category']})\n")
            self.detail_text.insert("end", f"Detalle:   {row['detail']}\n")
            notes = hits(event.detail)
            if notes:
                self.detail_text.insert("end", f"\nDatos personales detectados: {', '.join(str(note) for note in notes)}\n")
                self.detail_text.insert(
                    "end", f"Con la anonimización activada: {redact_text(event.detail)}\n"
                )
        self.detail_text.configure(state="disabled")

    # ── Acciones ────────────────────────────────────────────────────────────
    def _reload(self) -> None:
        if self.search is not None:
            self.search(self.search_var.get())

    def export(self) -> None:
        """Exporta lo que se está viendo, pidiendo el fichero destino."""
        if not self.filtered:
            messagebox.showinfo("Nada que exportar", "El filtro actual no deja ningún evento.", parent=self.root)
            return
        target = filedialog.asksaveasfilename(
            parent=self.root,
            title="Exportar el registro filtrado",
            defaultextension=".csv",
            initialfile="serenity-auditoria.csv",
            filetypes=[("CSV", "*.csv"), ("Informe Markdown", "*.md"), ("Texto", "*.txt")],
        )
        if not target:
            return
        redact = self.redact_var.get()
        content = (
            to_markdown(self.filtered, summarize(self.filtered), redact=redact)
            if target.endswith(".md")
            else to_csv(self.filtered, redact=redact)
        )
        with open(target, "w", encoding="utf-8") as handle:
            handle.write(content)
        messagebox.showinfo("Exportado", f"Escrito {target}", parent=self.root)

    def run(self) -> None:
        """Muestra la ventana y entra en el bucle de eventos."""
        self.root.mainloop()


def run(
    events: list[AuditEvent],
    title: str = "Serenity · Auditoría",
    dark: bool = True,
    search: Callable[[str], None] | None = None,
) -> None:
    """Abre la consola con los eventos indicados."""
    AuditWindow(events, title=title, dark=dark, search=search).run()


def _summary_line(summary: Summary) -> str:
    top = summary.top(summary.by_action, 3)
    actions = ", ".join(f"{action} ({count})" for action, count in top) or "sin acciones"
    return f"{summary.total} eventos · {summary.span} · más frecuentes: {actions}"
