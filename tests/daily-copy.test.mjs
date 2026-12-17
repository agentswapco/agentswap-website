/* Checks which copy of a DEX data page visitors get: the daily one of this release or the built one.
 * Dependencies: functions/dex/[[path]].js, the built site in dist/. */
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';

import { fileOf, onRequestGet } from '../functions/dex/[[path]].js';

const dist = new URL('../dist/', import.meta.url);

/** @param {Record<string, string>} stored @param {string} [release] */
function site(stored, release = 'abc') {
  const reads = [];
  return {
    reads,
    env: {
      ASSETS: { fetch: async (input) => {
        const { pathname } = new URL(input.url ?? input);
        return new Response(pathname === '/dex/release.json' ? JSON.stringify({ release }) : `built ${pathname}`);
      } },
      DEX_PAGES: { get: async (key) => {
        reads.push(key);
        if (stored[key] === 'broken') throw new Error('storage is down');
        return stored[key] ? { body: new Response(stored[key]).body, httpEtag: '"tag"' } : null;
      } },
    },
  };
}
const open = (env, path, headers = {}) => onRequestGet({ request: new Request(`https://example.com${path}`, { headers }), env });

test('every built data page has a daily copy address and nothing else does', async () => {
  const built = (await readdir(new URL('dex/', dist), { recursive: true })).filter((name) => name.endsWith('.html')).map((name) => `dex/${name}`);
  const paths = built.map((name) => `/${name}`.replace(/index\.html$/, '').replace(/\.html$/, ''));
  assert.deepEqual(paths.map(fileOf), built);
  for (const path of ['/dex/index', '/dex/base/', '/dex/base.html', '/dex/release.json', '/dex/snapshot.json', '/dex/../secret', '/dex/a/b/c', '/dex/base/../x', '/dex/base//aero', '/dex/base/aero.html', '/dex/base/AERO', '/dex/-a/b', '/dex/Base']) {
    assert.equal(fileOf(path), null, path);
  }
  assert.equal(fileOf('/dex/base/usdc-e'), 'dex/base/usdc-e.html');
  assert.ok(built.length > 400 && built.some((name) => name.startsWith('dex/exchanges/')), 'token and exchange pages are among them');
});

test('the daily copy of this release is served', async () => {
  const { env } = site({ 'abc/dex/base.html': 'daily' });
  const page = await open(env, '/dex/base');
  assert.equal(await page.text(), 'daily');
  assert.match(page.headers.get('Content-Type'), /^text\/html/);
  assert.match(page.headers.get('Content-Security-Policy'), /script-src 'self'/);
});

test('a copy of another release, a missing copy and a storage error give the built page', async () => {
  for (const stored of [{ 'old/dex/base.html': 'daily' }, {}, { 'abc/dex/base.html': 'broken' }]) {
    assert.equal(await (await open(site(stored).env, '/dex/base')).text(), 'built /dex/base');
  }
});

test('a known copy is not sent again and other paths do not touch the storage', async () => {
  const { env, reads } = site({ 'abc/dex/base.html': 'daily' });
  assert.equal((await open(env, '/dex/base', { 'If-None-Match': 'W/"tag"' })).status, 304);
  assert.equal((await open(env, '/dex/base', { 'If-None-Match': '"other"' })).status, 200);
  reads.length = 0;
  await open(env, '/dex/base/');
  assert.deepEqual(reads, []);
});

test('the release name covers the commit and the scripts and styles of the pages', async () => {
  const { release } = JSON.parse(await readFile(new URL('dex/release.json', dist), 'utf8'));
  const page = await readFile(new URL('dex/base.html', dist), 'utf8');
  const [js, css] = [/"\/js\/([0-9a-f]{10})\//, /"\/css\/([0-9a-f]{10})\//].map((pattern) => page.match(pattern)[1]);
  assert.match(release, new RegExp(`^[0-9a-f]{12}(-dirty)?-${js}-${css}$`));
});
