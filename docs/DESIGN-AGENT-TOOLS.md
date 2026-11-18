# Design agent tools

The project-local skills live in `.agents/skills/`. Restart the coding agent if
newly installed skills do not appear. They are guidance for design work, not
application dependencies; `apps/web-angular/package.json` and its lockfile
remain unchanged. `AGENTS.md` defines the routing and keeps the existing
Serenity design system authoritative.

## Installation and current availability

| Source | Installed | Notes |
| --- | --- | --- |
| [GoogleChrome/modern-web-guidance](https://github.com/GoogleChrome/modern-web-guidance) | `modern-web-guidance` via `skills@1.7.4` | Web-platform search and browser fallbacks; use before HTML, CSS and client-side JavaScript. The skill and its guides are local; the CLI is fetched on demand. |
| [anthropics/skills](https://github.com/anthropics/skills) | `frontend-design` | Local instructions and license. |
| [nextlevelbuilder/ui-ux-pro-max-skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) | `ui-ux-pro-max` via `ui-ux-pro-max-cli@2.15.0` | Python 3 search and its catalog run locally. Its suggestions may conflict with the existing brand. |
| [Leonxlnx/taste-skill](https://github.com/Leonxlnx/taste-skill) | `design-taste-frontend` | The real-browser inspector additionally requires Chrome, Edge, or Chromium; none was found on `PATH` during setup. |
| [pbakaus/impeccable](https://github.com/pbakaus/impeccable) | `impeccable` skill and an on-demand `impeccable@4.8.0` engine wrapper | The recommended installer could not reach its bundle host, so the official GitHub skill was installed instead. No automatic hook is configured; initialization is not yet complete. |
| [emilkowalski/skills](https://github.com/emilkowalski/skills) | All 15 skills | Select the relevant animation or review skill; unrelated platform skills remain optional. |
| [madebymustafa/design-taste](https://github.com/madebymustafa/design-taste) | All 24 skills | Select only one taste skill/genre at a time. |
| [marvkr/better-design](https://github.com/marvkr/better-design) | `better-design` skill | Its MCP is **not connected**. The upstream setup automatically creates a key; it was not run. |
| [superdesigndev/superdesign-skill](https://github.com/superdesigndev/superdesign-skill) | `superdesign` skill and on-demand `@superdesign/cli@0.14.0` wrapper | Canvas use requires network access and the user's own login; neither has been verified. |
| [Seokwoooo/lucian-uxui](https://github.com/Seokwoooo/lucian-uxui) | `lucian-uxui` skill | Its normal library hosts are blocked in this sandbox. The wrapper below uses its public GitHub mirror through the GitHub contents API. |

The five component libraries named in `AGENTS.md` were **not installed**.
Figma-Context-MCP was skipped because no Figma access was configured. Never
put credentials in chat, source files, or committed agent configuration; set
up any integration through a secure local mechanism.

## Useful commands

```sh
# Modern Web Guidance: search first, then retrieve each relevant guide by ID.
# First use requires npm registry access; searches and guide retrieval run locally.
# Disable telemetry so queries and retrieved IDs are not sent to Google.
DISABLE_TELEMETRY=1 npx -y modern-web-guidance@latest search \
  'responsive data table' --skill-version 2026_11_10-47b4c80e
DISABLE_TELEMETRY=1 npx -y modern-web-guidance@latest retrieve 'responsive-table'
# If npm is unavailable but already cached: add --offline after npx.

# Search locally; don't blindly replace the project's established visual style.
python3 .agents/skills/ui-ux-pro-max/scripts/search.py \
  'community forum accessibility' --design-system --project-name Serenity

# Impeccable: the wrapper uses the pinned npm engine and the local skill.
# npm registry access is needed on first use. No hook runs automatically.
scripts/design/impeccable context --target apps/web-angular/src/index.html
scripts/design/impeccable detect apps/web-angular/src/index.html

# Optional interactive product-context setup in a supported agent:
# $impeccable init

# Search/fetch Lucian's current public catalog via GitHub.
# Node 22.15+ supports --use-system-ca, retaining TLS verification while
# trusting the system CA store; omit the flag if Node already trusts your CA.
node --use-system-ca scripts/design/lucian.mjs info
node --use-system-ca scripts/design/lucian.mjs search 'empty state'
node --use-system-ca scripts/design/lucian.mjs get 001

# Verify the adapter without accessing the network.
node --test scripts/design/lucian.test.mjs

# CLI is available on demand; login is deliberately not performed here.
scripts/design/superdesign --version
```

The Lucian wrapper adds GitHub's raw-content media type only for the official
mirror; it does not send project files or credentials. It preserves an
explicit `LUCIAN_UXUI_BASE` if one is set. Public GitHub API rate limits and
network availability still apply. Ported elements retain their upstream
one-line license notices and must be reviewed for this project's Angular,
accessibility, translations, and visual system.

Impeccable's regular installer and several hosted integrations depend on
hosts outside this sandbox's allowed network. The skill can still be read and
its npm detector can run; the browser/live audit requires a working browser.
`$impeccable init` is deferred because it is an interactive product interview;
the existing `docs/DESIGN.md` remains the source of visual truth. Native hooks
were not installed or approved, so run the detector explicitly for UI changes.

## Provenance and maintenance

`skills-lock.json` records source paths and content hashes for the skills
installed with `skills@1.7.4`. UI/UX Pro Max was installed separately by its
official CLI. The GitHub sources used for the initial copies were:

| Source | GitHub revision |
| --- | --- |
| GoogleChrome/modern-web-guidance | `64a6d708f5a43f2cd3fde5d4d7db3905ba1bdf65` |
| anthropics/skills | `dbd4588f9e1033efb41dad4bef2f7947c8993d44` |
| Leonxlnx/taste-skill | `12af471f627f866411b4bd785b19646d3672784c` |
| pbakaus/impeccable | `d34c87e1a00989ae8dbdd7f6b30b70f23319e860` |
| emilkowalski/skills | `2d228630ba1446365f614a108cb8252f1feda202` |
| madebymustafa/design-taste | `c4a6bff0871eb4b15371b0e7d2751628b0ed4608` |
| marvkr/better-design | `175e7ba49bcf83857abc32933686b5aa3abb197e` |
| superdesigndev/superdesign-skill | `f9f05cd988c247dce6c072eaf9ac6b162f2ffc4b` |
| Seokwoooo/lucian-uxui | `0067ad85bfcf62a572071fdbe82a4e02f0d2098f` |

Review upstream changes, license notices, skill routing, engine-version
compatibility, and external-service permissions before updating. For Modern
Web Guidance, update the local skill and `skills-lock.json` together, check its
current `--skill-version` command, and keep the CLI compatible with that copy.
The official CLI collects search queries and guide IDs unless
`DISABLE_TELEMETRY=1` is set; never put private project content in its queries.
The bundled third-party licenses and attribution are in
`.agents/third-party-licenses/`; Anthropic's frontend-design license is
alongside that skill. `data/` under UI/UX Pro Max and Impeccable is reference
data intentionally included in version control, not the forum's ignored
runtime data.
