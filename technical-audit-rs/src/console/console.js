/* audit-rs · consola web
 *
 * JavaScript sin dependencias ni paso de compilación, por la misma regla que el
 * resto del módulo. Todo lo que pinta lo pide a /api/* con la sesión de
 * operador; la página en sí no contiene datos.
 *
 * Estado en la URL (#q=…&range=…&page=…): recargar o compartir el enlace
 * reproduce la misma vista. La sesión va en sessionStorage: se pierde al cerrar
 * la pestaña, que es lo que se espera de una consola de operaciones.
 */
(function () {
  "use strict";

  // ── utilidades ──────────────────────────────────────────────────────────
  const $ = (id) => document.getElementById(id);
  const LEVELS = ["ERROR", "WARN", "INFO", "DEBUG"];
  const LEVEL_COLOR = { ERROR: "#f87171", WARN: "#fbbf24", INFO: "#60a5fa", DEBUG: "#7c8aa5" };
  const QUICK = { "15m": 900, "1h": 3600, "6h": 21600, "24h": 86400, "7d": 604800, "30d": 2592000 };
  const QUICK_LABEL = { "15m": "Últimos 15 minutos", "1h": "Última hora", "6h": "Últimas 6 horas",
    "24h": "Últimas 24 horas", "7d": "Últimos 7 días", "30d": "Últimos 30 días" };

  const pad = (n) => String(n).padStart(2, "0");
  function fmtTime(seconds, withDate) {
    const d = new Date(seconds * 1000);
    const hms = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
    if (!withDate) return hms;
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${hms}`;
  }
  function fmtAge(seconds) {
    const diff = Math.max(0, Math.floor(Date.now() / 1000) - seconds);
    if (diff < 60) return `hace ${diff} s`;
    if (diff < 3600) return `hace ${Math.floor(diff / 60)} min`;
    if (diff < 86400) return `hace ${Math.floor(diff / 3600)} h`;
    return `hace ${Math.floor(diff / 86400)} d`;
  }
  function fmtNum(n) { return new Intl.NumberFormat("es-ES").format(n); }
  function fmtValue(v, unit) {
    if (unit === "bytes" || unit === "B") {
      const units = ["B", "KiB", "MiB", "GiB", "TiB"];
      let i = 0; let x = v;
      while (Math.abs(x) >= 1024 && i < units.length - 1) { x /= 1024; i++; }
      return { text: x >= 100 ? x.toFixed(0) : x.toFixed(1), unit: units[i] };
    }
    if (unit === "ms" && v >= 10000) return { text: (v / 1000).toFixed(1), unit: "s" };
    if (unit === "s" && v >= 3600) return { text: (v / 3600).toFixed(1), unit: "h" };
    if (Number.isInteger(v)) return { text: fmtNum(v), unit: unit === "1" ? "" : unit };
    return { text: v >= 100 ? v.toFixed(0) : v.toFixed(2), unit: unit === "1" ? "" : unit };
  }
  function toLocalInput(seconds) {
    const d = new Date(seconds * 1000);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }
  function fromLocalInput(text) { const t = Date.parse(text); return Number.isNaN(t) ? null : Math.floor(t / 1000); }
  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (k === "class") node.className = v;
      else if (k === "text") node.textContent = v;
      else if (k === "html") node.innerHTML = v;
      else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
      else if (v !== null && v !== undefined) node.setAttribute(k, v);
    }
    if (children) for (const c of children) if (c) node.append(c);
    return node;
  }
  function svgEl(tag, attrs) {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    return node;
  }
  function quoteValue(v) {
    if (v === "" || /[\s,"]/.test(v) || v.startsWith("-")) return `"${v.replace(/(["\\])/g, "\\$1")}"`;
    return v;
  }

  let toastTimer = 0;
  function toast(text, isError) {
    const t = $("toast");
    t.textContent = text;
    t.classList.toggle("is-error", !!isError);
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, isError ? 5000 : 2600);
  }

  // Diálogo modal propio: confirm() y prompt() del navegador rompen el estilo y
  // en algunos navegadores bloquean el refresco automático.
  function dialog({ title, text, input, label, ok }) {
    return new Promise((resolve) => {
      const d = $("dialog");
      $("dialog-title").textContent = title;
      $("dialog-text").textContent = text || "";
      $("dialog-field").hidden = !input;
      $("dialog-label").textContent = label || "";
      $("dialog-input").value = input && input !== true ? input : "";
      $("dialog-ok").textContent = ok || "Aceptar";
      const done = (value) => { d.close(); cleanup(); resolve(value); };
      const onSubmit = (e) => { e.preventDefault(); done(input ? $("dialog-input").value : true); };
      const onCancel = () => done(null);
      const onClose = () => done(null);
      function cleanup() {
        $("dialog-form").removeEventListener("submit", onSubmit);
        $("dialog-cancel").removeEventListener("click", onCancel);
        d.removeEventListener("cancel", onClose);
      }
      $("dialog-form").addEventListener("submit", onSubmit);
      $("dialog-cancel").addEventListener("click", onCancel);
      d.addEventListener("cancel", onClose);
      d.showModal();
      if (input) $("dialog-input").focus();
    });
  }

  // ── sesión y API ────────────────────────────────────────────────────────
  const session = {
    get token() { return sessionStorage.getItem("audit-rs.token") || ""; },
    set token(v) { v ? sessionStorage.setItem("audit-rs.token", v) : sessionStorage.removeItem("audit-rs.token"); },
  };

  async function api(method, path, body) {
    const headers = { accept: "application/json" };
    if (session.token) headers.authorization = `Bearer ${session.token}`;
    if (body !== undefined) headers["content-type"] = "application/json";
    let response;
    try {
      response = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), cache: "no-store" });
    } catch (e) {
      throw new Error("no se pudo contactar con el servicio");
    }
    if (response.status === 401 && path !== "/api/login") {
      session.token = "";
      showLogin("La sesión ha caducado. Vuelve a entrar.");
      throw new Error("sesión caducada");
    }
    if (response.status === 204) return null;
    const type = response.headers.get("content-type") || "";
    const payload = type.includes("json") ? await response.json() : await response.text();
    if (!response.ok) {
      throw new Error((payload && payload.error) || `el servicio contestó ${response.status}`);
    }
    return payload;
  }

  // ── estado ──────────────────────────────────────────────────────────────
  const state = {
    q: "",
    range: "1h",          // "15m" | "1h" | … | "abs:<from>:<to>"
    page: 0,
    size: 50,
    tab: "explore",
    lastSearch: null,     // última respuesta de /api/search
    selectedId: null,
    metric: null,
    refreshTimer: 0,
    inFlight: false,
  };

  function rangeBounds() {
    const now = Math.floor(Date.now() / 1000);
    if (state.range.startsWith("abs:")) {
      const [, a, b] = state.range.split(":");
      const from = Number(a); const to = Number(b);
      if (Number.isFinite(from) && Number.isFinite(to)) return { from: Math.min(from, to), to: Math.max(from, to) };
    }
    const span = QUICK[state.range] || 3600;
    return { from: now - span, to: now };
  }
  function rangeLabel() {
    if (QUICK_LABEL[state.range]) return QUICK_LABEL[state.range];
    const { from, to } = rangeBounds();
    return `${fmtTime(from, true)} → ${fmtTime(to, true)}`;
  }

  function readHash() {
    const params = new URLSearchParams(location.hash.replace(/^#/, ""));
    state.q = params.get("q") || "";
    state.range = params.get("range") || "1h";
    state.page = Math.max(0, Number(params.get("page")) || 0);
    state.size = [25, 50, 100, 250].includes(Number(params.get("size"))) ? Number(params.get("size")) : 50;
    state.tab = params.get("tab") === "metrics" ? "metrics" : "explore";
    state.metric = params.get("metric") || null;
    const id = Number(params.get("id"));
    state.selectedId = Number.isFinite(id) && id > 0 ? id : null;
  }
  function writeHash() {
    const params = new URLSearchParams();
    if (state.q) params.set("q", state.q);
    if (state.range !== "1h") params.set("range", state.range);
    if (state.page) params.set("page", String(state.page));
    if (state.size !== 50) params.set("size", String(state.size));
    if (state.tab !== "explore") params.set("tab", state.tab);
    if (state.metric) params.set("metric", state.metric);
    if (state.selectedId) params.set("id", String(state.selectedId));
    const next = `#${params.toString()}`;
    if (location.hash !== next) history.replaceState(null, "", next.length > 1 ? next : location.pathname);
  }

  // ── acceso ──────────────────────────────────────────────────────────────
  function showLogin(message) {
    stopRefresh();
    $("app").hidden = true;
    $("login").hidden = false;
    $("login-error").hidden = !message;
    $("login-error").textContent = message || "";
    $("login-user").focus();
  }
  async function showApp(username) {
    $("login").hidden = true;
    $("app").hidden = false;
    $("who-name").textContent = username;
    readHash();
    $("q").value = state.q;
    $("page-size").value = String(state.size);
    $("range-label").textContent = rangeLabel();
    switchTab(state.tab, true);
    await Promise.all([loadViews(), state.tab === "metrics" ? loadMetrics() : search()]);
    if (state.selectedId) openIncident(state.selectedId);
    startRefresh();
  }

  $("login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("login-error").hidden = true;
    try {
      const data = await api("POST", "/api/login", { username: $("login-user").value.trim(), password: $("login-pass").value });
      session.token = data.token;
      $("login-pass").value = "";
      await showApp(data.username);
    } catch (err) {
      $("login-error").textContent = err.message;
      $("login-error").hidden = false;
    }
  });
  $("logout").addEventListener("click", async () => {
    try { await api("POST", "/api/logout"); } catch (e) { /* la sesión local se borra igual */ }
    session.token = "";
    showLogin();
  });

  // ── pestañas ────────────────────────────────────────────────────────────
  function switchTab(tab, silent) {
    state.tab = tab;
    document.querySelectorAll(".tab").forEach((b) => b.classList.toggle("is-active", b.dataset.tab === tab));
    $("tab-explore").hidden = tab !== "explore";
    $("tab-metrics").hidden = tab !== "metrics";
    $("querybar").querySelector(".search").style.visibility = tab === "metrics" ? "hidden" : "";
    $("help").hidden = tab === "metrics" || $("help-toggle").getAttribute("aria-expanded") !== "true";
    writeHash();
    if (!silent) (tab === "metrics" ? loadMetrics() : search());
  }
  document.querySelectorAll(".tab").forEach((b) => b.addEventListener("click", () => switchTab(b.dataset.tab)));

  // ── consulta e intervalo ────────────────────────────────────────────────
  $("search-form").addEventListener("submit", (e) => {
    e.preventDefault();
    state.q = $("q").value.trim();
    state.page = 0;
    search();
  });
  $("help-toggle").addEventListener("click", () => {
    const open = $("help-toggle").getAttribute("aria-expanded") === "true";
    $("help-toggle").setAttribute("aria-expanded", String(!open));
    $("help").hidden = open;
  });

  $("range-button").addEventListener("click", () => {
    const menu = $("range-menu");
    const open = !menu.hidden;
    menu.hidden = open;
    $("range-button").setAttribute("aria-expanded", String(!open));
    if (!open) {
      const { from, to } = rangeBounds();
      $("range-from").value = toLocalInput(from);
      $("range-to").value = toLocalInput(to);
      document.querySelectorAll(".range-quick button").forEach((b) => b.classList.toggle("is-active", b.dataset.range === state.range));
    }
  });
  document.addEventListener("click", (e) => {
    if (!$("range").contains(e.target)) { $("range-menu").hidden = true; $("range-button").setAttribute("aria-expanded", "false"); }
  });
  function setRange(range) {
    state.range = range;
    state.page = 0;
    $("range-label").textContent = rangeLabel();
    $("range-menu").hidden = true;
    $("range-button").setAttribute("aria-expanded", "false");
    state.tab === "metrics" ? loadMetricSeries() : search();
  }
  document.querySelectorAll(".range-quick button").forEach((b) => b.addEventListener("click", () => setRange(b.dataset.range)));
  $("range-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const from = fromLocalInput($("range-from").value);
    const to = fromLocalInput($("range-to").value);
    if (from === null || to === null) { toast("Fechas no válidas", true); return; }
    setRange(`abs:${from}:${to}`);
  });

  // ── búsqueda ────────────────────────────────────────────────────────────
  function searchParams(extra) {
    const { from, to } = rangeBounds();
    const params = new URLSearchParams({ q: state.q, from: String(from), to: String(to),
      limit: String(state.size), offset: String(state.page * state.size) });
    if (extra) for (const [k, v] of Object.entries(extra)) params.set(k, v);
    return params;
  }

  async function search() {
    if (state.tab !== "explore") return;
    writeHash();
    $("live").classList.add("is-busy");
    $("error").hidden = true;
    try {
      const data = await api("GET", `/api/search?${searchParams()}`);
      state.lastSearch = data;
      render(data);
    } catch (err) {
      if (err.message !== "sesión caducada") { $("error").textContent = err.message; $("error").hidden = false; }
    } finally {
      $("live").classList.remove("is-busy");
    }
  }

  function render(data) {
    // cabecera
    $("stat-total").textContent = fmtNum(data.total);
    const by = Object.fromEntries(data.by_level.map((x) => [x.level, x.count]));
    for (const level of LEVELS) $(`stat-${level}`).textContent = fmtNum(by[level] || 0);
    countOpen();
    $("bucket-label").textContent = `intervalo de ${humanSeconds(data.bucket)}`;

    renderChart(data);
    renderPills(data.clauses);
    renderFacets(data.facets, data.clauses);
    renderRows(data.items);

    const first = data.total === 0 ? 0 : data.offset + 1;
    const last = Math.min(data.offset + data.items.length, data.total);
    $("pager-label").textContent = data.total ? `${fmtNum(first)}–${fmtNum(last)} de ${fmtNum(data.total)}` : "Sin resultados";
    $("prev").disabled = state.page === 0;
    $("next").disabled = last >= data.total;
  }

  // Los abiertos del filtro: la misma consulta con is:open y sin filas. Es una
  // segunda petición ligera (limit=1, sin facetas) y no bloquea la primera.
  async function countOpen() {
    try {
      const q = state.q.includes("is:") || state.q.includes("resolved:") ? state.q : `${state.q} is:open`.trim();
      const params = searchParams({ q, limit: "1", offset: "0", facets: "" });
      const data = await api("GET", `/api/search?${params}`);
      $("stat-open").textContent = fmtNum(data.total);
    } catch (e) { $("stat-open").textContent = "–"; }
  }

  function humanSeconds(s) {
    if (s < 60) return `${s} s`;
    if (s < 3600) return `${s / 60} min`;
    if (s < 86400) return `${(s / 3600).toFixed(s % 3600 ? 1 : 0)} h`;
    return `${s / 86400} d`;
  }

  // ── gráfica: barras apiladas por nivel, SVG a mano ──────────────────────
  function renderChart(data) {
    const svg = $("chart");
    svg.replaceChildren();
    $("chart-empty").hidden = data.histogram.length > 0;
    const width = svg.clientWidth || 800; const height = svg.clientHeight || 150;
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    const padL = 36; const padR = 8; const padT = 6; const padB = 18;
    const w = width - padL - padR; const h = height - padT - padB;

    const bucket = data.bucket;
    const start = Math.floor(data.from / bucket) * bucket;
    const n = Math.max(1, Math.floor((data.to - start) / bucket) + 1);
    const cols = new Map();
    for (const p of data.histogram) {
      const i = Math.floor((p.start - start) / bucket);
      if (i < 0 || i >= n) continue;
      if (!cols.has(i)) cols.set(i, { ERROR: 0, WARN: 0, INFO: 0, DEBUG: 0 });
      cols.get(i)[p.level] = (cols.get(i)[p.level] || 0) + p.count;
    }
    let max = 1;
    for (const c of cols.values()) max = Math.max(max, LEVELS.reduce((s, l) => s + c[l], 0));
    const niceMax = niceCeil(max);

    // rejilla y eje Y
    const grid = svgEl("g", { class: "grid" });
    const axis = svgEl("g", { class: "axis" });
    for (const frac of [0, 0.5, 1]) {
      const y = padT + h - h * frac;
      grid.append(svgEl("line", { x1: padL, x2: padL + w, y1: y, y2: y }));
      const t = svgEl("text", { x: padL - 6, y: y + 3, "text-anchor": "end" });
      t.textContent = fmtNum(Math.round(niceMax * frac));
      axis.append(t);
    }
    svg.append(grid);

    // eje X: unas 6 etiquetas
    const every = Math.max(1, Math.round(n / 6));
    const withDate = data.to - data.from > 86400;
    for (let i = 0; i < n; i += every) {
      const x = padL + (i / n) * w;
      const t = svgEl("text", { x, y: height - 4, "text-anchor": i === 0 ? "start" : "middle" });
      t.textContent = withDate ? fmtTime(start + i * bucket, true).slice(5, 16) : fmtTime(start + i * bucket).slice(0, 5);
      axis.append(t);
    }
    svg.append(axis);

    const colW = w / n; const gap = colW > 6 ? Math.min(2, colW * 0.2) : 0.5;
    const tip = $("chart-tip");
    for (let i = 0; i < n; i++) {
      const c = cols.get(i);
      const g = svgEl("g", { class: "col" });
      const x = padL + i * colW;
      let y = padT + h;
      if (c) {
        for (const level of [...LEVELS].reverse()) {          // DEBUG abajo, ERROR arriba
          if (!c[level]) continue;
          const bh = (c[level] / niceMax) * h;
          y -= bh;
          g.append(svgEl("rect", { class: "bar", x: x + gap / 2, y, width: Math.max(0.5, colW - gap), height: bh, fill: LEVEL_COLOR[level], rx: colW > 8 ? 1.5 : 0 }));
        }
      }
      const hit = svgEl("rect", { class: "hit", x, y: padT, width: colW, height: h });
      const from = start + i * bucket; const to = from + bucket - 1;
      hit.addEventListener("mousemove", (e) => {
        const total = c ? LEVELS.reduce((s, l) => s + c[l], 0) : 0;
        tip.replaceChildren(el("b", { text: `${fmtTime(from, true)} · ${humanSeconds(bucket)}` }));
        if (!total) tip.append(el("span", { class: "muted", text: "sin incidentes" }));
        for (const level of LEVELS) if (c && c[level]) {
          const row = el("div");
          row.append(el("span", { class: "l", style: `background:${LEVEL_COLOR[level]}` }), `${level} ${fmtNum(c[level])}`);
          tip.append(row);
        }
        tip.hidden = false;
        const rect = svg.parentElement.getBoundingClientRect();
        const tx = e.clientX - rect.left + 12; const ty = e.clientY - rect.top - 10;
        tip.style.left = `${Math.min(tx, rect.width - tip.offsetWidth - 8)}px`;
        tip.style.top = `${Math.max(0, ty - tip.offsetHeight)}px`;
      });
      hit.addEventListener("mouseleave", () => { tip.hidden = true; });
      hit.addEventListener("click", () => { if (bucket > 1) setRange(`abs:${from}:${to + 1}`); });
      g.append(hit);
      svg.append(g);
    }
  }
  function niceCeil(v) {
    if (v <= 5) return 5;
    const mag = Math.pow(10, Math.floor(Math.log10(v)));
    for (const m of [1, 2, 2.5, 5, 10]) if (v <= m * mag) return m * mag;
    return 10 * mag;
  }
  window.addEventListener("resize", () => { if (state.lastSearch) renderChart(state.lastSearch); });

  // ── píldoras y facetas ──────────────────────────────────────────────────
  function renderPills(clauses) {
    const box = $("pills");
    box.replaceChildren();
    if (!clauses.length) { box.append(el("span", { class: "muted small", text: "Sin filtros: todo lo del intervalo" })); return; }
    clauses.forEach((c, index) => {
      const pill = el("span", { class: `pill${c.negated ? " is-neg" : ""}`, title: c.text }, [
        document.createTextNode(c.label),
        el("button", { type: "button", "aria-label": `Quitar ${c.label}`, text: "×", onclick: () => {
          const rest = clauses.filter((_, i) => i !== index).map((x) => x.text).join(" ");
          applyQuery(rest);
        } }),
      ]);
      box.append(pill);
    });
  }
  function applyQuery(q) { state.q = q.trim(); $("q").value = state.q; state.page = 0; search(); }
  function addClause(term) {
    // Si ya está exactamente, no se duplica.
    if (state.q.split(/\s+/).includes(term)) return;
    applyQuery(`${state.q} ${term}`);
  }

  function renderFacets(facets, clauses) {
    const box = $("facets");
    box.replaceChildren();
    const active = new Set(clauses.map((c) => c.text));
    for (const f of facets) {
      if (!f.values.length) continue;
      const wrap = el("div", { class: "facet" }, [el("div", { class: "facet-title", text: facetTitle(f.field) })]);
      const top = f.values[0].count || 1;
      for (const v of f.values) {
        const term = `${f.field}:${quoteValue(v.value)}`;
        const row = el("button", { type: "button", class: `facet-row${active.has(term) ? " is-active" : ""}`,
          title: `${term}  (Alt+clic para negar)`,
          onclick: (e) => addClause(e.altKey ? `-${term}` : term) }, [
          el("span", { class: "bar", style: `width:${Math.round((v.count / top) * 100)}%` }),
          el("span", { class: "val", text: v.value }),
          el("span", { class: "cnt", text: fmtNum(v.count) }),
        ]);
        wrap.append(row);
      }
      box.append(wrap);
    }
  }
  function facetTitle(field) {
    return { level: "Nivel", source: "Fuente", status: "Estado HTTP", host: "Host", actor: "Actor", path: "Ruta", method: "Método", corr: "Correlación" }[field] || field;
  }

  // ── tabla ───────────────────────────────────────────────────────────────
  function renderRows(items) {
    const body = $("rows");
    body.replaceChildren();
    $("rows-empty").hidden = items.length > 0;
    const withDate = rangeBounds().to - rangeBounds().from > 86400;
    for (const it of items) {
      const tr = el("tr", { class: `${it.resolved ? "is-resolved" : ""}${it.id === state.selectedId ? " is-selected" : ""}`, "data-id": it.id,
        onclick: () => openIncident(it.id) });
      tr.append(
        el("td", { class: "col-time", text: fmtTime(it.created_at, withDate), title: fmtTime(it.created_at, true) }),
        el("td", { class: "col-level" }, [el("span", { class: `badge ${it.level}`, text: it.level })]),
        el("td", { class: "col-source", text: it.source }),
        el("td", { class: "col-http" }, httpCell(it)),
        el("td", { class: "col-message" }, [el("span", { class: "msg", text: it.message }), it.detail ? el("span", { class: "det", text: it.detail.split("\n")[0] }) : null]),
        el("td", { class: "col-actor", text: it.actor || "–" }),
        el("td", { class: "col-host", text: it.host || "–" }),
      );
      body.append(tr);
    }
  }
  function httpCell(it) {
    if (!it.http_method && !it.http_status && !it.path) return [document.createTextNode("–")];
    const parts = [];
    if (it.http_status) parts.push(el("span", { class: `status s${String(it.http_status)[0]}`, text: String(it.http_status) }));
    if (it.http_method) parts.push(document.createTextNode(` ${it.http_method} `));
    if (it.path) parts.push(el("span", { class: "muted", text: it.path.length > 28 ? `${it.path.slice(0, 27)}…` : it.path, title: it.path }));
    return parts;
  }

  $("prev").addEventListener("click", () => { state.page = Math.max(0, state.page - 1); search(); });
  $("next").addEventListener("click", () => { state.page += 1; search(); });
  $("page-size").addEventListener("change", () => { state.size = Number($("page-size").value); state.page = 0; search(); });

  // ── acciones sobre el filtro ────────────────────────────────────────────
  $("export").addEventListener("click", async () => {
    try {
      const response = await fetch(`/api/search/export?${searchParams({ limit: "1000", offset: "0" })}`,
        { headers: { authorization: `Bearer ${session.token}` }, cache: "no-store" });
      if (!response.ok) throw new Error(`el servicio contestó ${response.status}`);
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = el("a", { href: url, download: "audit-rs-incidentes.csv" });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) { toast(err.message, true); }
  });
  $("resolve-matching").addEventListener("click", async () => {
    const total = state.lastSearch ? state.lastSearch.total : 0;
    const ok = await dialog({ title: "Resolver lo filtrado",
      text: `Se marcarán como resueltos los incidentes abiertos que cumplen el filtro actual (${fmtNum(total)} en total, resueltos incluidos). No se puede deshacer.`, ok: "Resolver" });
    if (!ok) return;
    try {
      const data = await api("POST", `/api/search/resolve?${searchParams()}`);
      toast(`${fmtNum(data.resolved)} incidentes resueltos`);
      search();
    } catch (err) { toast(err.message, true); }
  });

  // ── vistas guardadas ────────────────────────────────────────────────────
  async function loadViews() {
    try {
      const data = await api("GET", "/api/views");
      const list = $("views");
      list.replaceChildren();
      $("views-empty").hidden = data.items.length > 0;
      for (const v of data.items) {
        list.append(el("li", { class: "view" }, [
          el("button", { type: "button", class: "view-open", title: `${v.query || "(sin filtro)"} · ${v.range} · ${v.created_by}`,
            onclick: () => { state.range = v.range; $("range-label").textContent = rangeLabel(); switchTab("explore", true); applyQuery(v.query); } }, [
            document.createTextNode(v.name),
            el("small", { text: v.query || "(sin filtro)" }),
          ]),
          el("button", { type: "button", class: "view-del", "aria-label": `Borrar ${v.name}`, text: "✕", onclick: async () => {
            const ok = await dialog({ title: "Borrar vista", text: `¿Borrar «${v.name}»? La consulta no se pierde: sigue en la barra si la tienes abierta.`, ok: "Borrar" });
            if (!ok) return;
            try { await api("DELETE", `/api/views/${v.id}`); loadViews(); } catch (err) { toast(err.message, true); }
          } }),
        ]));
      }
    } catch (err) { if (err.message !== "sesión caducada") toast(err.message, true); }
  }
  $("save-view").addEventListener("click", async () => {
    const name = await dialog({ title: "Guardar vista", text: `Consulta: ${state.q || "(sin filtro)"} · Intervalo: ${rangeLabel()}`, input: true, label: "Nombre", ok: "Guardar" });
    if (!name || !name.trim()) return;
    try {
      await api("POST", "/api/views", { name: name.trim(), query: state.q, range: state.range });
      toast("Vista guardada");
      loadViews();
    } catch (err) { toast(err.message, true); }
  });

  // ── detalle ─────────────────────────────────────────────────────────────
  let current = null;
  async function openIncident(id) {
    state.selectedId = id;
    writeHash();
    document.querySelectorAll("#rows tr").forEach((tr) => tr.classList.toggle("is-selected", Number(tr.dataset.id) === id));
    try {
      const data = await api("GET", `/api/incidents/${id}/related?radius=120`);
      current = data;
      renderFlyout(data);
      $("flyout").hidden = false;
      $("backdrop").hidden = false;
    } catch (err) { toast(err.message, true); }
  }
  function closeFlyout() {
    $("flyout").hidden = true; $("backdrop").hidden = true;
    state.selectedId = null; writeHash();
    document.querySelectorAll("#rows tr.is-selected").forEach((tr) => tr.classList.remove("is-selected"));
  }
  $("fly-close").addEventListener("click", closeFlyout);
  $("backdrop").addEventListener("click", closeFlyout);
  document.querySelectorAll(".subtab").forEach((b) => b.addEventListener("click", () => showSub(b.dataset.sub)));
  function showSub(sub) {
    document.querySelectorAll(".subtab").forEach((b) => b.classList.toggle("is-active", b.dataset.sub === sub));
    for (const s of ["fields", "related", "json"]) $(`fly-${s}`).hidden = s !== sub;
  }

  function renderFlyout(data) {
    const it = data.incident;
    $("fly-level").textContent = it.level; $("fly-level").className = `badge ${it.level}`;
    $("fly-title").textContent = it.message;
    $("fly-resolve").hidden = it.resolved;
    $("fly-corr").hidden = !it.correlation_id;

    const fields = [
      ["Identificador", String(it.id), `id:${it.id}`],
      ["Hora", `${fmtTime(it.created_at, true)} (${fmtAge(it.created_at)})`, null],
      ["Nivel", it.level, `level:${it.level}`],
      ["Fuente", it.source, `source:${quoteValue(it.source)}`],
      ["Host", it.host, it.host && `host:${quoteValue(it.host)}`],
      ["Actor", it.actor, it.actor && `actor:${quoteValue(it.actor)}`],
      ["Método", it.http_method, it.http_method && `method:${it.http_method}`],
      ["Ruta", it.path, it.path && `path:${quoteValue(it.path)}`],
      ["Estado HTTP", it.http_status && String(it.http_status), it.http_status && `status:${it.http_status}`],
      ["Correlación", it.correlation_id, it.correlation_id && `corr:${quoteValue(it.correlation_id)}`],
      ["Estado", it.resolved ? `resuelto por ${it.resolved_by || "?"} · ${fmtTime(it.resolved_at || 0, true)}` : "abierto", it.resolved ? "is:resolved" : "is:open"],
    ];
    const dl = el("dl", { class: "kv" });
    for (const [k, v, term] of fields) {
      if (v === null || v === undefined || v === "") continue;
      const dd = el("dd", {}, [document.createTextNode(v)]);
      if (term) dd.append(el("button", { type: "button", class: "add", title: `Filtrar: ${term}`, text: "+ filtrar", onclick: () => { addClause(term); } }));
      dl.append(el("dt", { text: k }), dd);
    }
    const section = $("fly-fields");
    section.replaceChildren(dl);
    if (it.detail) section.append(el("div", { class: "detail-block" }, [el("h3", { text: "Detalle" }), el("pre", { text: it.detail })]));

    const rel = $("fly-related");
    rel.replaceChildren();
    rel.className = "fly-section related";
    const corrList = el("ul", { class: "rel-list" });
    if (it.correlation_id) {
      rel.append(el("h3", { text: `Misma petición · ${it.correlation_id} (${data.by_correlation.length + 1})` }));
      const all = [...data.by_correlation, it].sort((a, b) => a.created_at - b.created_at || a.id - b.id);
      for (const r of all) corrList.append(relItem(r, r.id === it.id));
      rel.append(corrList);
    } else {
      rel.append(el("h3", { text: "Misma petición" }), el("p", { class: "muted small", text: "Este incidente no trae identificador de correlación." }));
    }
    rel.append(el("h3", { text: `Misma fuente, ±${data.radius} s (${data.around.length})` }));
    if (data.around.length) {
      const list = el("ul", { class: "rel-list" });
      for (const r of data.around) list.append(relItem(r, false));
      rel.append(list);
    } else rel.append(el("p", { class: "muted small", text: "Nada más de esta fuente en ese momento." }));

    $("fly-json-pre").textContent = JSON.stringify(it, null, 2);
    showSub("fields");
  }
  function relItem(r, self) {
    return el("li", {}, [el("button", { type: "button", class: `rel-item${self ? " is-self" : ""}`, onclick: () => { if (!self) openIncident(r.id); } }, [
      el("span", { class: "t", text: fmtTime(r.created_at) }),
      el("span", { class: `badge ${r.level}`, text: r.level }),
      el("span", { class: "m", text: `${r.http_status ? `${r.http_status} ` : ""}${r.message}`, title: r.message }),
    ])]);
  }
  $("fly-resolve").addEventListener("click", async () => {
    if (!current) return;
    try {
      await api("POST", `/api/incidents/${current.incident.id}`);
      toast(`Incidente #${current.incident.id} resuelto`);
      await search();
      openIncident(current.incident.id);
    } catch (err) { toast(err.message, true); }
  });
  $("fly-corr").addEventListener("click", () => {
    if (!current || !current.incident.correlation_id) return;
    closeFlyout();
    // La petición pudo cruzar el borde del intervalo: se abre a 24 h alrededor.
    const at = current.incident.created_at;
    state.range = `abs:${at - 43200}:${at + 43200}`;
    $("range-label").textContent = rangeLabel();
    applyQuery(`corr:${quoteValue(current.incident.correlation_id)}`);
  });
  $("fly-copy").addEventListener("click", async () => {
    if (!current) return;
    try { await navigator.clipboard.writeText(JSON.stringify(current.incident, null, 2)); toast("JSON copiado"); }
    catch (e) { toast("El navegador no permitió copiar", true); }
  });

  // ── métricas ────────────────────────────────────────────────────────────
  async function loadMetrics() {
    writeHash();
    try {
      const data = await api("GET", "/api/metrics/latest");
      const grid = $("metric-cards");
      grid.replaceChildren();
      $("metrics-empty").hidden = data.items.length > 0;
      const now = Math.floor(Date.now() / 1000);
      for (const m of data.items) {
        const v = fmtValue(m.value, m.unit);
        const card = el("button", { type: "button", class: `mcard${m.name === state.metric ? " is-active" : ""}${now - m.at > 300 ? " is-stale" : ""}`,
          onclick: () => { state.metric = m.name; loadMetrics(); loadMetricSeries(); } }, [
          el("span", { class: "mname", text: m.name, title: m.name }),
          el("span", { class: "mvalue", html: `${v.text}<small>${v.unit}</small>` }),
          el("span", { class: "mage", text: `${fmtAge(m.at)}${m.host ? ` · ${m.host}` : ""}` }),
        ]);
        grid.append(card);
      }
      if (state.metric) loadMetricSeries();
      else if (data.items.length) { state.metric = data.items[0].name; loadMetricSeries(); }
    } catch (err) { if (err.message !== "sesión caducada") toast(err.message, true); }
  }
  async function loadMetricSeries() {
    if (!state.metric) return;
    writeHash();
    const { from, to } = rangeBounds();
    try {
      const data = await api("GET", `/api/metrics?${new URLSearchParams({ name: state.metric, from: String(from), to: String(to), limit: "2000" })}`);
      $("metric-detail").hidden = false;
      $("metric-title").textContent = data.name;
      $("metric-sub").textContent = `${fmtNum(data.points.length)} muestras · ${rangeLabel()}`;
      renderMetricChart(data.points, from, to);
      document.querySelectorAll(".mcard").forEach((c) => c.classList.toggle("is-active", c.querySelector(".mname").textContent === state.metric));
    } catch (err) { toast(err.message, true); }
  }
  function renderMetricChart(points, from, to) {
    const svg = $("metric-chart");
    svg.replaceChildren();
    const width = svg.clientWidth || 800; const height = svg.clientHeight || 240;
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    const padL = 56; const padR = 10; const padT = 10; const padB = 20;
    const w = width - padL - padR; const h = height - padT - padB;
    const defs = svgEl("defs");
    defs.innerHTML = '<linearGradient id="metric-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#38bdf8" stop-opacity=".35"/><stop offset="1" stop-color="#38bdf8" stop-opacity="0"/></linearGradient>';
    svg.append(defs);
    if (!points.length) {
      const t = svgEl("text", { x: width / 2, y: height / 2, "text-anchor": "middle", fill: "#64748b" });
      t.textContent = "Sin muestras en este intervalo"; svg.append(t); return;
    }
    let min = Infinity; let max = -Infinity;
    for (const p of points) { min = Math.min(min, p.value); max = Math.max(max, p.value); }
    if (min === max) { min = min === 0 ? 0 : min * 0.9; max = max === 0 ? 1 : max * 1.1; }
    if (min > 0 && min / max > 0.5) min = 0;   // suelo en cero salvo series muy estrechas
    const unit = points[0].unit;
    const X = (t) => padL + ((t - from) / Math.max(1, to - from)) * w;
    const Y = (v) => padT + h - ((v - min) / (max - min)) * h;

    const grid = svgEl("g", { class: "grid" }); const axis = svgEl("g", { class: "axis" });
    for (const frac of [0, 0.25, 0.5, 0.75, 1]) {
      const y = padT + h - h * frac;
      grid.append(svgEl("line", { x1: padL, x2: padL + w, y1: y, y2: y }));
      const t = svgEl("text", { x: padL - 8, y: y + 3, "text-anchor": "end" });
      const v = fmtValue(min + (max - min) * frac, unit);
      t.textContent = `${v.text} ${v.unit}`.trim(); axis.append(t);
    }
    const withDate = to - from > 86400;
    for (let i = 0; i <= 6; i++) {
      const t = from + ((to - from) * i) / 6;
      const label = svgEl("text", { x: X(t), y: height - 4, "text-anchor": i === 0 ? "start" : i === 6 ? "end" : "middle" });
      label.textContent = withDate ? fmtTime(t, true).slice(5, 16) : fmtTime(t).slice(0, 5); axis.append(label);
    }
    svg.append(grid, axis);

    let d = "";
    points.forEach((p, i) => { d += `${i ? "L" : "M"}${X(p.at).toFixed(1)},${Y(p.value).toFixed(1)}`; });
    const area = `${d}L${X(points[points.length - 1].at).toFixed(1)},${padT + h}L${X(points[0].at).toFixed(1)},${padT + h}Z`;
    svg.append(svgEl("path", { class: "area", d: area }), svgEl("path", { class: "line", d }));
    if (points.length < 80) for (const p of points) {
      const c = svgEl("circle", { cx: X(p.at), cy: Y(p.value), r: 2.5 });
      const title = svgEl("title"); title.textContent = `${fmtTime(p.at, true)} · ${p.value} ${unit}`; c.append(title); svg.append(c);
    }
  }
  window.addEventListener("resize", () => { if (state.tab === "metrics" && state.metric) loadMetricSeries(); });

  // ── refresco automático ─────────────────────────────────────────────────
  function startRefresh() {
    stopRefresh();
    const every = Number($("refresh-every").value);
    $("live").classList.toggle("is-on", every > 0);
    if (!every) return;
    state.refreshTimer = setInterval(() => {
      // Ni con la pestaña oculta ni con un diálogo abierto: refrescar bajo un
      // «¿Resolver?» cambiaría el total que el operador está leyendo.
      if (document.hidden || $("dialog").open) return;
      if (state.tab === "metrics") { loadMetrics(); return; }
      if (state.range.startsWith("abs:")) return;          // una ventana fija no cambia sola
      search();
    }, every * 1000);
  }
  function stopRefresh() { clearInterval(state.refreshTimer); state.refreshTimer = 0; $("live").classList.remove("is-on"); }
  $("refresh-every").addEventListener("change", startRefresh);

  // ── teclado ─────────────────────────────────────────────────────────────
  document.addEventListener("keydown", (e) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
    if (e.key === "/" && !typing) { e.preventDefault(); $("q").focus(); $("q").select(); }
    if (e.key === "Escape") {
      if (!$("flyout").hidden) closeFlyout();
      $("range-menu").hidden = true;
      if (document.activeElement === $("q")) $("q").blur();
    }
    if (!typing && !$("flyout").hidden && state.lastSearch && (e.key === "j" || e.key === "k")) {
      const ids = state.lastSearch.items.map((x) => x.id);
      const i = ids.indexOf(state.selectedId);
      const next = e.key === "j" ? ids[i + 1] : ids[i - 1];
      if (next) openIncident(next);
    }
  });
  window.addEventListener("hashchange", () => {
    if ($("app").hidden) return;
    readHash();
    $("q").value = state.q; $("range-label").textContent = rangeLabel(); $("page-size").value = String(state.size);
    switchTab(state.tab);
  });

  // ── arranque ────────────────────────────────────────────────────────────
  (async function boot() {
    if (!session.token) { showLogin(); return; }
    try {
      const me = await api("GET", "/api/whoami");
      await showApp(me.username);
    } catch (e) {
      if ($("login").hidden) showLogin(e.message);
    }
  })();
})();
