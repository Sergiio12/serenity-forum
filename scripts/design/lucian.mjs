#!/usr/bin/env node
// Adapt the upstream Lucian CLI to GitHub's public contents API without
// changing the vendored skill. Useful when its two default hosts are blocked.
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const GITHUB_CONTENTS_BASE =
  'https://api.github.com/repos/Seokwoooo/lucian-uxui-prompt/contents/api/v1';

export function githubRawFetch(fetchImpl) {
  return (resource, options = {}) => {
    const url = typeof resource === 'string'
      ? resource
      : resource instanceof URL ? resource.href : resource.url;
    if (!url.startsWith(`${GITHUB_CONTENTS_BASE}/`)) {
      return fetchImpl(resource, options);
    }

    // The contents API otherwise returns a JSON envelope rather than the
    // TSV, CSS, or element source expected by the original CLI.
    const originalHeaders = options.headers ?? (resource instanceof Request ? resource.headers : undefined);
    const headers = new Headers(originalHeaders);
    headers.set('accept', 'application/vnd.github.raw+json');
    return fetchImpl(resource, { ...options, headers });
  };
}

async function main() {
  process.env.LUCIAN_UXUI_BASE ||= GITHUB_CONTENTS_BASE;
  globalThis.fetch = githubRawFetch(globalThis.fetch);
  await import('../../.agents/skills/lucian-uxui/scripts/lucian-uxui.mjs');
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  await main();
}
