/* Checks how catalog ids become public exchange names.
 * Entry point: node --test tests/*.test.mjs. Dependencies: Node.js test runner, scripts/dex. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { describeVenues } from '../scripts/dex/venues.mjs';

const names = (chainId, ids) => describeVenues(chainId, ids).venues.map((venue) => venue.name);

test('one id names different exchanges on different chains', () => {
  assert.deepEqual(names(4663, ['AerodromeSlipstream', 'RobinhoodSlipstream']), ['CurrentX', 'up V3']);
  assert.deepEqual(names(8453, ['AerodromeSlipstream', 'AerodromeSlipstream']), ['Aerodrome Slipstream', 'WindSwap V3']);
});

test('repeated ids are listed once and unnamed forks are only counted', () => {
  const result = describeVenues(56, ['Balancer', 'Balancer', 'BscV2Clone', 'BscV2Clone']);
  assert.deepEqual(result, { venues: [{ name: 'Balancer', design: 'weighted' }], unnamedForks: 2 });
});

test('an unknown id stops the snapshot', () => {
  assert.throws(() => describeVenues(1, ['NewDex']), /Unknown exchange id NewDex/);
});
