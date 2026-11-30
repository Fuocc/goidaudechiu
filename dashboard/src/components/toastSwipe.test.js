import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lockAxis, dragOffset, swipeEnd } from './toastSwipe.js';

test('chưa đi quá 6px thì chưa coi là vuốt (vẫn là chạm)', () => {
  assert.equal(lockAxis(4, -3), null);
  assert.equal(lockAxis(12, 4), 'x');
  assert.equal(lockAxis(3, -14), 'y');
});

test('kéo theo một hướng; kéo xuống bị ghì lại', () => {
  assert.deepEqual(dragOffset('x', 50, 20), { x: 50, y: 0 });
  assert.deepEqual(dragOffset('y', 20, -40), { x: 0, y: -40 });
  assert.deepEqual(dragOffset('y', 0, 40), { x: 0, y: 10 });
});

test('thả tay: đủ xa hoặc đủ nhanh thì đóng theo hướng vuốt', () => {
  const width = 327;
  assert.equal(swipeEnd({ axis: 'x', dx: 130, dy: 0, ms: 400, width }), 'right');
  assert.equal(swipeEnd({ axis: 'x', dx: -40, dy: 0, ms: 60, width }), 'left'); // hất nhanh
  assert.equal(swipeEnd({ axis: 'y', dx: 0, dy: -36, ms: 400, width }), 'up');
  assert.equal(swipeEnd({ axis: 'y', dx: 0, dy: -16, ms: 30, width }), 'up');
});

test('thả tay: chưa đủ thì bật về; vuốt xuống không đóng', () => {
  const width = 327;
  assert.equal(swipeEnd({ axis: 'x', dx: 60, dy: 0, ms: 500, width }), null);
  assert.equal(swipeEnd({ axis: 'y', dx: 0, dy: -10, ms: 500, width }), null);
  assert.equal(swipeEnd({ axis: 'y', dx: 0, dy: 120, ms: 80, width }), null);
  assert.equal(swipeEnd({ axis: null, dx: 2, dy: 2, ms: 80, width }), null);
});
