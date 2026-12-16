/* Serves the latest daily copy of a DEX data page, or the copy built with the release when there is none.
 * Route: /dex/*. Copies are stored as <release>/dex/<file>, so a page never meets the scripts of another release.
 * Dependencies: the DEX_PAGES bucket and /dex/release.json, written by scripts/build.mjs. */
// @ts-check

/** @typedef {{ body: ReadableStream, httpEtag: string }} Copy */
/** @typedef {{ fetch(input: URL | Request): Promise<Response> }} Assets */
/** @typedef {{ ASSETS: Assets, DEX_PAGES: { get(key: string): Promise<Copy | null> } }} Env */

/** Copies can load the scripts of this site and nothing else that runs. */
const POLICY = "script-src 'self' https://static.cloudflareinsights.com; object-src 'none'; base-uri 'none'; form-action 'self'";

/** @param {string} pathname @returns {string | null} File behind a data page, null for every other path */
export function fileOf(pathname) {
  if (pathname === '/dex/') return 'dex/index.html';
  if (pathname === '/dex/snapshot.json') return 'dex/snapshot.json';
  return /^\/dex\/[a-z]+(-[a-z]+)*$/.test(pathname) && pathname !== '/dex/index' ? `${pathname.slice(1)}.html` : null;
}

/** @param {{ request: Request, env: Env }} context @returns {Promise<Response>} */
export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const file = fileOf(url.pathname);
  if (!file) return env.ASSETS.fetch(request);
  try {
    const { release } = await (await env.ASSETS.fetch(new URL('/dex/release.json', url))).json();
    const copy = await env.DEX_PAGES.get(`${release}/${file}`);
    if (copy) return respond(request, copy, file);
  } catch (error) {
    console.error('daily copy not available', error);
  }
  return env.ASSETS.fetch(request);
}

/** @param {Request} request @param {Copy} copy @param {string} file @returns {Response} */
function respond(request, copy, file) {
  const headers = {
    'Content-Type': file.endsWith('.json') ? 'application/json' : 'text/html; charset=utf-8',
    'Cache-Control': 'public, max-age=0, must-revalidate',
    'Content-Security-Policy': POLICY,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    ETag: copy.httpEtag,
  };
  const known = request.headers.get('If-None-Match')?.includes(copy.httpEtag);
  return known ? new Response(null, { status: 304, headers }) : new Response(copy.body, { headers });
}
