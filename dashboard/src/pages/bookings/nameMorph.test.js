import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pairWords } from './nameMorph.js';

test('chữ giữ nguyên thì trượt, chữ khác thì đổi', () => {
  const f = (a, b) => pairWords(a.split(' ').filter(Boolean), b.split(' '));
  assert.deepEqual(f('c Dương Liên', 'Chị Dương Liên'), { stay: [[1, 1], [2, 2]], gone: [0], fresh: [0] });
  assert.deepEqual(f('lan', 'Chị Lan'), { stay: [[0, 1]], gone: [], fresh: [0] });
  assert.deepEqual(f('', 'Chị Lan'), { stay: [], gone: [], fresh: [0, 1] });
  assert.deepEqual(f('Lan Lan', 'Lan'), { stay: [[0, 0]], gone: [1], fresh: [] });
});
