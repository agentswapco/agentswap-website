/* Arithmetic checks for the calculators.
 * Entry point: node --test tests/*.test.mjs. Dependencies: Node.js test runner, js/tools modules. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { formatNumber, formatUsd, parseNumber } from '../js/tools/format.js';
import { NETWORKS } from '../js/tools/networks.js';
import { bpsToPercent, minimumReceived, percentToBps, slippagePercent } from '../js/tools/slippage-math.js';
import { fromBaseUnits, toBaseUnits } from '../js/tools/unit-math.js';

test('typed numbers accept separators and reject everything else', () => {
  assert.equal(parseNumber(' 1,250.5 '), 1250.5);
  assert.equal(parseNumber('.5'), 0.5);
  for (const bad of ['', '-1', '1e9', '0x10', 'abc', '1.2.3']) assert.equal(parseNumber(bad), null);
});

test('a decimal comma is refused, complete thousands groups are not', () => {
  for (const bad of ['0,5', '1,5', '1.000,50', '12,34', '1,0000', ',5', '0,500', '0,006', '00,500']) {
    assert.equal(parseNumber(bad), null, bad);
    assert.equal(toBaseUnits(bad, 18), null, bad);
  }
  assert.equal(parseNumber('1,000,000.25'), 1000000.25);
  assert.equal(toBaseUnits('1,000,000,000', 0), 1000000000n);
});

test('the gas fee page names every network of the calculator, and its links select one of them', () => {
  const html = readFileSync(new URL('../tools/gas-fee-calculator.html', import.meta.url), 'utf8');
  const matches = (pattern) => [...html.matchAll(pattern)].map((match) => match[1]).sort();
  const ids = NETWORKS.map(({ id }) => String(id)).sort();
  assert.deepEqual(matches(/<option value="(\d+)">[A-Z][^<]*<\/option>(?=[\s\S]*id="tx-type")/g), ids);
  assert.deepEqual(matches(/id="usd-(\d+)"/g), ids);
  const linked = matches(/data-network="(\d+)"/g);
  assert.ok(linked.length > 0);
  for (const id of linked) assert.ok(ids.includes(id), id);
});

test('small values keep their digits and never use exponents', () => {
  assert.equal(formatNumber(0.00000042), '0.00000042');
  assert.equal(formatNumber(1234567.891, 9), '1,234,567.89');
  assert.equal(formatUsd(0.000525), '$0.00053');
  assert.equal(formatUsd(0.126), '$0.13');
  assert.equal(formatUsd(0), '$0.00');
});

test('slippage and basis points', () => {
  assert.equal(minimumReceived(1000, 0.5), 995);
  assert.equal(minimumReceived(1000, 101), null);
  assert.equal(slippagePercent(1000, 992), 0.8);
  assert.equal(slippagePercent(0, 1), null);
  assert.equal(percentToBps(0.5), 50);
  assert.equal(bpsToPercent(25), 0.25);
});

test('unit conversion is exact beyond floating-point precision', () => {
  assert.equal(toBaseUnits('1.000000000000000001', 18), 1000000000000000001n);
  assert.equal(fromBaseUnits(123456789012345678901234567890n, 18), '123456789012.34567890123456789');
  assert.equal(fromBaseUnits(1n, 18), '0.000000000000000001');
  assert.equal(toBaseUnits('5', 6), 5000000n);
  assert.equal(fromBaseUnits(5000000n, 6), '5');
});

test('unit conversion refuses precision the token cannot hold', () => {
  assert.equal(toBaseUnits('0.0000001', 6), null);
  assert.equal(toBaseUnits('0.5', 0), null);
  assert.equal(toBaseUnits('.', 6), null);
  assert.equal(toBaseUnits('-1', 6), null);
  assert.equal(toBaseUnits('1.50', 1), 15n);
});
