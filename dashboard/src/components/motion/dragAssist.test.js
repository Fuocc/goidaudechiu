import { test } from 'node:test';
import assert from 'node:assert/strict';
import { edgeSpeed } from './dragAssist.js';

// Vùng cuộn từ 0 tới 800, dải mép 64px
test('ngón tay ở giữa màn → không tự cuộn', () => {
  assert.equal(edgeSpeed(400, 0, 800), 0);
  assert.equal(edgeSpeed(64, 0, 800), 0);
  assert.equal(edgeSpeed(736, 0, 800), 0);
});

test('gần mép trên → cuộn lên, gần mép dưới → cuộn xuống, càng sát mép càng nhanh (tối đa 16)', () => {
  assert.ok(edgeSpeed(40, 0, 800) < 0);
  assert.ok(edgeSpeed(780, 0, 800) > 0);
  assert.ok(edgeSpeed(790, 0, 800) > edgeSpeed(760, 0, 800));
  assert.equal(edgeSpeed(-500, 0, 800), -16);
  assert.equal(edgeSpeed(2000, 0, 800), 16);
});
