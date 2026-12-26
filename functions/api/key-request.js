/* Receives the API key request form and passes it on as one chat message. Nothing is stored here.
 * Route: POST /api/key-request, JSON only: a page on another origin cannot send that without a preflight, which gets no answer.
 * Exports: onRequestPost, readRequest, messageFor.
 * Dependencies: KEY_REQUEST_WEBHOOK, the URL of a Discord-compatible webhook; the Cache API for the address limit. */
// @ts-check

/** @typedef {{ contact: string, project: string, volume: string, useCase: string, address: string }} KeyRequest */
/** @typedef {{ KEY_REQUEST_WEBHOOK?: string }} Env */

const MAX_BODY = 8192;
const PER_HOUR = 3;
const SEND_TIMEOUT_MS = 10_000;
const VOLUMES = new Map([
  ['under-10k', 'Under 10,000 a day'],
  ['10k-100k', '10,000 to 100,000 a day'],
  ['100k-1m', '100,000 to 1 million a day'],
  ['over-1m', 'Over 1 million a day'],
]);
/** @type {Record<string, { label: string, min: number, max: number }>} */
const TEXTS = {
  contact: { label: 'Contact', min: 3, max: 120 },
  project: { label: 'Project', min: 2, max: 200 },
  useCase: { label: 'Use case', min: 10, max: 900 },
  address: { label: 'IP address', min: 0, max: 45 },
};

/** @param {number} status @param {object} body */
const reply = (status, body) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });

/** @param {unknown} value @returns {string} One line, without control characters */
const clean = (value) => (typeof value === 'string' ? value.replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim() : '');

/** @param {unknown} body @returns {{ value: KeyRequest } | { error: string }} */
export function readRequest(body) {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return { error: 'Send a JSON object.' };
  const given = /** @type {Record<string, unknown>} */ (body);
  // People never see this field; form-filling scripts complete it.
  if (clean(given.website)) return { error: 'Leave the website field empty.' };
  /** @type {Record<string, string>} */
  const value = {};
  for (const [name, { label, min, max }] of Object.entries(TEXTS)) {
    value[name] = clean(given[name]);
    if (value[name].length < min) return { error: `${label}: enter at least ${min} characters.` };
    if (value[name].length > max) return { error: `${label}: use at most ${max} characters.` };
  }
  if (value.address && !/^[\da-f.:]+$/i.test(value.address)) return { error: 'IP address: enter one IPv4 or IPv6 address.' };
  const volume = VOLUMES.get(clean(given.volume));
  if (!volume) return { error: `Requests: choose one of ${[...VOLUMES.keys()].join(', ')}.` };
  return { value: /** @type {KeyRequest} */ ({ ...value, volume }) };
}

/** Text from strangers is shown as code, so links, mentions and formatting in it stay inert.
 * @param {string} text */
const inert = (text) => `\`${text.replaceAll('`', "'")}\``;

/** @param {KeyRequest} request @param {string} reference */
export function messageFor(request, reference) {
  const fields = [
    { name: 'Contact', value: inert(request.contact) },
    { name: 'Project', value: inert(request.project) },
    { name: 'Requests', value: request.volume },
    { name: 'Use case', value: inert(request.useCase) },
  ];
  if (request.address) fields.push({ name: 'IP address', value: inert(request.address) });
  return { allowed_mentions: { parse: [] }, embeds: [{ title: `API key request ${reference}`, fields }] };
}

/** Counts per address and data centre. A slow or empty cache lets a request through.
 * @param {string} address @returns {Promise<boolean>} */
async function admit(address) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(address));
  const name = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  const hour = Math.floor(Date.now() / 3_600_000);
  const key = `https://agentswap.co/api/key-request/seen/${hour}/${name}`;
  const cache = /** @type {CacheStorage & { default: Cache }} */ (caches).default;
  const count = Number(await (await cache.match(key))?.text() ?? 0);
  if (count >= PER_HOUR) return false;
  await cache.put(key, new Response(String(count + 1), { headers: { 'Cache-Control': 'max-age=3600' } }));
  return true;
}

/** @param {string} webhook @param {object} message @returns {Promise<boolean>} */
async function deliver(webhook, message) {
  try {
    const url = new URL(webhook);
    url.searchParams.set('wait', 'true');
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(message),
      redirect: 'manual',
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    if (!response.ok) console.error('key request not delivered', response.status);
    return response.ok;
  } catch (error) {
    // The name only: a message can carry the webhook URL.
    console.error('key request not delivered', error instanceof Error ? error.name : 'unknown');
    return false;
  }
}

/** @param {{ request: Request, env: Env }} context @returns {Promise<Response>} */
export async function onRequestPost({ request, env }) {
  if (!/^application\/json\b/i.test(request.headers.get('Content-Type') ?? '')) return reply(415, { error: 'Send JSON.' });
  if (Number(request.headers.get('Content-Length') ?? 0) > MAX_BODY) return reply(413, { error: 'The request is too long.' });
  const text = await request.text();
  if (text.length > MAX_BODY) return reply(413, { error: 'The request is too long.' });
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    return reply(400, { error: 'The request is not valid JSON.' });
  }
  const read = readRequest(body);
  if ('error' in read) return reply(400, { error: read.error });
  if (!env.KEY_REQUEST_WEBHOOK) return reply(503, { error: 'Key requests are not open right now.' });
  if (!await admit(request.headers.get('CF-Connecting-IP') ?? 'unknown')) {
    return reply(429, { error: 'Too many requests from your IP address. Try again in an hour.' });
  }
  const reference = crypto.randomUUID().slice(0, 8);
  const sent = await deliver(env.KEY_REQUEST_WEBHOOK, messageFor(read.value, reference));
  return sent ? reply(200, { reference }) : reply(502, { error: 'Your request was not sent. Try again in a few minutes.' });
}
