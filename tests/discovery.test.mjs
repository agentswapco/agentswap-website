/* Checks the machine-readable descriptions in the build: the OpenAPI file, the API and AI catalogs
 * and the agent metadata. Run node scripts/build.mjs first.
 * Entry point: node --test tests/*.test.mjs. Dependencies: Node.js standard library, dist/. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const load = (name) => JSON.parse(readFileSync(new URL(`../dist/${name}`, import.meta.url), 'utf8'));
const api = load('openapi.json');
const operations = Object.entries(api.paths).flatMap(([path, item]) =>
  ['get', 'post'].filter((method) => item[method]).map((method) => ({ path, method, item, ...item[method] })));

/** Every object in a JSON document. */
function* nodes(value) {
  if (value === null || typeof value !== 'object') return;
  yield value;
  for (const child of Object.values(value)) yield* nodes(child);
}

test('the OpenAPI file has a version, unique operations and documented answers', () => {
  assert.match(api.openapi, /^3\.1\.\d+$/);
  assert.ok(api.info.title && api.info.version);
  assert.equal(new Set(operations.map((operation) => operation.operationId)).size, operations.length);
  for (const { path, method, responses, summary, requestBody } of operations) {
    assert.ok(summary && responses['200']?.description, `${method} ${path}`);
    assert.equal(Boolean(requestBody), method === 'post', path);
  }
});

test('every reference and security scheme in the OpenAPI file exists', () => {
  for (const node of nodes(api)) {
    if (typeof node.$ref !== 'string') continue;
    const target = node.$ref.replace('#/', '').split('/').reduce((value, key) => value?.[key], api);
    assert.ok(target, node.$ref);
  }
  for (const { security } of operations) {
    for (const name of security.flatMap(Object.keys)) assert.ok(api.components.securitySchemes[name], name);
  }
});

test('required properties are declared and only the public services are named', () => {
  for (const node of nodes(api.components.schemas)) {
    if (!Array.isArray(node.required) || !node.properties) continue;
    for (const name of node.required) assert.ok(node.properties[name], name);
  }
  const servers = [...nodes(api)].flatMap((node) => node.servers ?? []).map((server) => server.url);
  assert.deepEqual([...new Set(servers)].sort(), ['https://api.agentswap.co', 'https://meta-api.agentswap.co']);
});

test('the catalogs and the agent metadata name the same endpoints', () => {
  const agent = load('.well-known/agent-registration.json');
  assert.equal(load('.well-known/api-catalog').linkset[0]['service-desc'][0].href, agent.links.openapi);
  assert.equal(load('.well-known/ai-catalog.json').entries[0].url, `${agent.mcp_remote.url}/server-card`);
});
