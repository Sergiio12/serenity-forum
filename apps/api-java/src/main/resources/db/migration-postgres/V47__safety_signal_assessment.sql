-- PostgreSQL profile: this migration mirrors the immutable H2 history.
-- Keep version and statement order aligned with db/migration/.

-- Quién produjo el veredicto de una señal de apoyo y qué quiso decirle a la
-- persona que revisa (ver docs/adr/0014).
--
--   · assessed_by: «lexicon» cuando respondió el léxico a secas, o el id del
--     clasificador (p. ej. «local-rules») cuando pasó por el puerto de IA.
--     Así cada señal dice si una regla automática intervino, sin tabla aparte.
--   · assessment_note: una frase para la revisión («las coincidencias aparecen
--     con negación; severidad rebajada de alta a media»). Describe el texto,
--     nunca a la persona; nada de aquí es un diagnóstico.
--
-- Ambas nulas: las señales anteriores y las que abre un miembro al denunciar
-- no tienen asesor.

ALTER TABLE safety_signals ADD COLUMN assessed_by VARCHAR(40);
ALTER TABLE safety_signals ADD COLUMN assessment_note VARCHAR(200);
