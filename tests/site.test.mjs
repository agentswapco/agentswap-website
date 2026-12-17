/* Checks every built page: one title and description, matching canonical, sitemap entry, shared
 * navigation and working internal links. Run node scripts/build.mjs first.
 * Entry point: node --test tests/*.test.mjs. Dependencies: Node.js standard library, dist/. */
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const DIST = fileURLToPath(new URL('../dist/', import.meta.url));
const ORIGIN = 'https://agentswap.co';
const pages = readdirSync(DIST, { recursive: true, encoding: 'utf8' }).filter((name) => name.endsWith('.html') && name !== '404.html');
const read = (name) => readFileSync(join(DIST, name), 'utf8');
const pathOf = (name) => `/${name.replace(/(^|\/)index\.html$/, '$1').replace(/\.html$/, '')}`;
const all = (html, pattern) => [...html.matchAll(pattern)].map((match) => match[1]);
const redirects = read('_redirects').split('\n').filter((line) => line.startsWith('/')).map((line) => line.split(/\s+/)[0]);

/** Whether a site path is served by a file or a redirect rule. */
function resolves(path) {
  if (redirects.includes(path)) return true;
  const file = path.endsWith('/') ? `${path}index.html` : path;
  return existsSync(join(DIST, file)) || existsSync(join(DIST, `${file}.html`));
}

test('the build contains the expected sections', () => {
  for (const name of ['index.html', 'tools/index.html', 'guides/index.html', 'dex/index.html', 'dex/robinhood-chain.html']) {
    assert.ok(pages.includes(name), name);
  }
});

test('titles and descriptions are present once and unique', () => {
  const seen = new Set();
  for (const name of pages) {
    const html = read(name);
    const titles = all(html, /<title>([^<]+)<\/title>/g);
    const descriptions = all(html, /<meta name="description" content="([^"]+)"/g);
    assert.equal(titles.length, 1, `${name} title`);
    assert.equal(descriptions.length, 1, `${name} description`);
    assert.equal(all(html, /<(h1)[ >]/g).length, 1, `${name} h1`);
    for (const text of [titles[0], descriptions[0]]) {
      assert.ok(!seen.has(text), `${name} repeats: ${text}`);
      seen.add(text);
    }
  }
});

test('canonical links match the served path and the sitemap lists exactly the pages search engines may list', () => {
  const canonical = pages.map((name) => {
    const links = all(read(name), /<link rel="canonical" href="([^"]+)"/g);
    assert.deepEqual(links, [ORIGIN + pathOf(name)], name);
    return links[0];
  });
  const listed = canonical.filter((_, index) => !read(pages[index]).includes('<meta name="robots" content="noindex">'));
  assert.ok(listed.length > canonical.length / 2);
  assert.deepEqual(all(read('sitemap.xml'), /<loc>([^<]+)<\/loc>/g).sort(), listed.sort());
});

test('internal links, scripts and styles resolve, including anchors', () => {
  for (const name of [...pages, '404.html']) {
    for (const target of all(read(name), /(?:href|src)="(\/[^"]*)"/g)) {
      const [path, anchor] = target.split('#');
      assert.ok(resolves(path), `${name} links to missing ${target}`);
      if (anchor && !path.endsWith('.svg')) {
        const file = path.endsWith('/') ? `${path}index.html` : `${path}.html`;
        assert.match(read(file), new RegExp(`id="${anchor}"`), `${name} links to missing ${target}`);
      }
    }
  }
});

test('every page except the homepage shares one navigation', () => {
  const navs = [...pages.filter((name) => name !== 'index.html'), '404.html']
    .map((name) => /<nav class="site-nav"[\s\S]*?<\/nav>/.exec(read(name))?.[0]);
  assert.equal(new Set(navs).size, 1);
});
