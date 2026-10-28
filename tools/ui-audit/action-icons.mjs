// Comprueba los controles reales de plantillas externas y en línea sin iniciar
// la API ni un navegador. Requiere `npm ci` en apps/web-angular (su compilador
// Angular es el mismo que interpreta las plantillas de producción).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseTemplate } from '../../apps/web-angular/node_modules/@angular/compiler/fesm2022/compiler.mjs';

const root = fileURLToPath(new URL('../../apps/web-angular/src/app/', import.meta.url));
const graphic = /<app-icon\b|<svg\b|<app-avatar\b|<app-illustration\b|<app-reaction-icon\b/i;
const skip = new Set(['sourceSpan', 'startSourceSpan', 'endSourceSpan', 'handlerSpan', 'valueSpan', 'source',
  'keySpan', 'i18n', 'value', 'expression', 'handler', 'key', 'type', 'sourceFile', 'tokens']);
let checked = 0;
const missing = [];

function files(dir) {
  return fs.readdirSync(dir, { withFileTypes: true })
    .flatMap((entry) => entry.isDirectory() ? files(path.join(dir, entry.name)) : [path.join(dir, entry.name)]);
}

function inspect(file, template, firstLine = 1) {
  const seen = new Set();
  const walk = (node) => {
    if (!node || typeof node !== 'object' || seen.has(node)) return;
    seen.add(node);
    if (Array.isArray(node)) { node.forEach(walk); return; }
    const classes = node.attributes?.find((attribute) => attribute.name === 'class')?.value?.split(/\s+/) ?? [];
    const actionLink = node.name === 'a' && classes.some((name) => name === 'btn' || name === 'row-action');
    if ((node.name === 'button' || actionLink) && node.startSourceSpan && node.endSourceSpan) {
      checked++;
      const body = template.slice(node.startSourceSpan.end.offset, node.endSourceSpan.start.offset);
      if (!graphic.test(body)) {
        const label = body.replace(/\s+/g, ' ').trim().slice(0, 80);
        missing.push(`${path.relative(root, file)}:${firstLine + node.startSourceSpan.start.line} ${label}`);
      }
    }
    for (const [key, value] of Object.entries(node)) if (!skip.has(key)) walk(value);
  };
  walk(parseTemplate(template, file, { preserveWhitespaces: true }).nodes);
}

for (const file of files(root)) {
  if (file.endsWith('.html')) {
    inspect(file, fs.readFileSync(file, 'utf8'));
  } else if (file.endsWith('.ts') && !file.endsWith('.spec.ts')) {
    const source = fs.readFileSync(file, 'utf8');
    for (const match of source.matchAll(/\btemplate\s*:\s*`([\s\S]*?)`/g)) {
      const firstLine = source.slice(0, match.index + match[0].indexOf('`') + 1).split('\n').length;
      inspect(file, match[1], firstLine);
    }
  }
}

if (missing.length) {
  console.error(`Controles sin icono (${missing.length}/${checked}):\n${missing.join('\n')}`);
  process.exitCode = 1;
} else {
  console.log(`Iconos de acciones: ${checked} controles de plantillas externas y en línea, sin ausencias.`);
}
