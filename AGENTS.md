# Agent instructions

## Project context

Serenity Forum is an Angular/SCSS community forum for mental health. Read
`README.md` and `docs/DESIGN.md` before changing its UI. Its established
“Jardín” identity, Spanish-first copy, existing translations, accessibility,
calm mode, and application behavior are constraints, not placeholders to be
replaced by a generic design system. Preserve existing tokens, self-hosted
fonts, CSP, keyboard behavior, responsive layout, and reduced-motion support.
Use the project's existing components and tests; do not introduce a framework
or dependency merely because a skill recommends one.

## Modern web platform guidance

Before implementing or updating HTML, CSS, or client-side JavaScript, consult
[modern-web-guidance](.agents/skills/modern-web-guidance/SKILL.md): search for
focused, 2–5 word English descriptions of each web platform capability, then
retrieve the relevant specific and discipline guides. Follow their browser
fallbacks and verify the result against the project’s accessibility, security,
translations, and established design. Do not add a dependency or replace an
existing interaction just to adopt a newer API. Use `DISABLE_TELEMETRY=1` for
its CLI; the first `npx` invocation needs npm registry access. Do not run its
`legacy-scan` unless the user requests a broad modernization or legacy scan.
When delivering a change guided by the skill, include its required
`### Modern Web Guidance` disclosure with the applied rules.

## Design routing

1. **Before UI work**, consult
   [frontend-design](.agents/skills/frontend-design/SKILL.md) and
   [ui-ux-pro-max](.agents/skills/ui-ux-pro-max/SKILL.md); choose one coherent
   visual direction for the brief. For existing Serenity surfaces, that
   direction is the documented garden system unless the user explicitly asks
   for a redesign. UI/UX Pro Max suggestions are inputs, not authority to
   replace the brand or accessibility requirements. Its offline search is
   `python3 .agents/skills/ui-ux-pro-max/scripts/search.py '<brief>' --design-system`.
2. **Avoid generic AI styling:** use one taste skill at a time. Default to
   [design-taste-frontend](.agents/skills/design-taste-frontend/SKILL.md);
   alternatively choose the local
   [design-taste](.agents/skills/design-taste/SKILL.md) or one of its genre skills.
   Do not activate both taste approaches or blend multiple genre styles on the
   same surface. Follow the user's brief and established brand over a preset.
3. **Known brand systems** (such as Stripe or Linear): consult
   [better-design](.agents/skills/better-design/SKILL.md) when its MCP is
   connected. Otherwise use the project's own system and official brand
   documentation; do not claim an MCP lookup or review occurred.
4. **Animation:** use the [Emil design engineering](.agents/skills/emil-design-eng/SKILL.md),
   [animate](.agents/skills/animate/SKILL.md), and
   [review-animations](.agents/skills/review-animations/SKILL.md) guidance as
   appropriate. Consider [motion-primitives](https://github.com/ibelick/motion-primitives)
   only when suitable for the stack; it is not installed. Movement must serve
   an interaction, respect `prefers-reduced-motion` and Serenity's calm mode,
   and never interfere with reading.
5. **Effects and backgrounds:** consider
   [canvas-ui](https://github.com/DavidHDev/canvas-ui),
   [paper-design/shaders](https://github.com/paper-design/shaders), or
   [ui-layouts](https://github.com/ui-layouts/ui-layouts) only when the brief
   calls for them. None is installed. Check framework compatibility, license,
   performance, accessibility, and reduced-motion behavior first.
6. **Components and blocks:** consult
   [arc-library](https://github.com/kuratlielia/arc-library) (not installed)
   or [lucian-uxui](.agents/skills/lucian-uxui/SKILL.md) when useful. The
   public Lucian catalog can be searched with
   `node --use-system-ca scripts/design/lucian.mjs search '<component>'` when
   its usual hosts are blocked. Review and adapt examples to Angular, the
   project's tokens, and accessibility; retain source license notices. Do not
   install a component library by default.
7. **Canvas exploration:** use [superdesign](.agents/skills/superdesign/SKILL.md)
   only when appropriate and connected; its CLI entry point is
   `scripts/design/superdesign`. Login and network access are still needed.
   Get explicit approval before paid actions or uploading project content.
8. **Figma link supplied:** use
   [Figma-Context-MCP](https://github.com/Glips/Figma-Context-MCP) only if it
   has been securely configured. If not, explain the limitation and offer
   local setup; never request credentials in chat or commit them to the repo.
9. **Before shipping UI:** run an
   [impeccable](.agents/skills/impeccable/SKILL.md) audit and evaluate its
   findings against the actual brief and brand. In this environment use
   `scripts/design/impeccable` in place of the skill's direct launcher; for
   example, `scripts/design/impeccable detect <changed-paths>`. There is no
   automatic hook. Also run the relevant project checks (`make a11y-check`,
   and `make ui-audit`/`make ui-states` when the app and browser are available).
   Report any checks that could not run rather than claiming a pass.

See `docs/DESIGN-AGENT-TOOLS.md` for installed tools, limitations, license
notices, and setup details.

## Inspiration

- [Mobbin](https://mobbin.com) — real app screens and interaction patterns.
- [Refero](https://refero.design) — real product UI and website references.
- [60fps](https://60fps.design) — mobile interaction and animation examples.
- [Land-book](https://land-book.com) — website and landing-page inspiration.
- [Inspora](https://inspora.design) — design inspiration collected from X.
- [Brand Guidelines](https://brandguidelines.net) — brand identity guidelines.
- [Backgrounds Supply](https://backgrounds.supply) — background inspiration.
- [Reelfolio](https://reelfolio.io) — ways to present and showcase your work.
