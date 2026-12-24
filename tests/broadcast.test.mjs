import test from 'node:test';
import assert from 'node:assert/strict';
import { recipients } from '../docs/js/views/broadcast.js';

test('a broadcast reaches each usable number once', () => {
  const lead = (id, mobile) => ({ id, mobile });
  const list = [lead(1, '9000000001'), lead(2, ''), lead(3, '+91 90000 00001'), lead(4, 'ask'), lead(5, '9000000002')];
  assert.deepEqual(recipients(list).map((l) => l.id), [1, 5]);
});
