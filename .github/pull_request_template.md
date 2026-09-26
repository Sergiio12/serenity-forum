## Qué cambia y por qué

<!-- Describe el cambio y el problema o necesidad que atiende. -->

## Versión

- [ ] `apps/web-angular/package.json`, `package-lock.json` y `apps/api-java/pom.xml`
      llevan la versión SemVer nueva de este push.
- [ ] `CHANGELOG.md` tiene entrada nueva bajo esa versión.

## Verificación realizada

- [ ] Backend: `scripts-agent-ai/api-test.sh` en verde y
      `scripts-agent-ai/api-checkstyle.sh` sin avisos.
- [ ] Frontend: `npx ng build` sin warnings, `npm test -- --watch=false`
      en verde y `npx ng lint` limpio.
- [ ] Cambios de interfaz verificados en navegador con capturas
      (oscura y clara si aplica).
- [ ] E2E (`scripts/e2e`) ejecutado si se tocan flujos críticos.

## Notas para quien revisa

<!-- Riesgos, decisiones de diseño, capturas antes/después. -->
