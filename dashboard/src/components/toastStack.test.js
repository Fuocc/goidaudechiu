import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stackDepths } from './toastStack.js';

const t = (gone = false) => ({ gone });

test('một thông báo thì nằm trên cùng', () => {
  assert.deepEqual(stackDepths([t()]), [0]);
});

test('nhiều thông báo: mới nhất nằm trên, cũ hơn lùi ra sau', () => {
  assert.deepEqual(stackDepths([t(), t(), t()]), [2, 1, 0]);
});

test('vuốt cái trên cùng đi thì cái cũ kế tiếp lên trên', () => {
  assert.deepEqual(stackDepths([t(), t(), t(true)]), [1, 0, null]);
});

test('cái cũ hết giờ thì biến mất, các cái sau nó dồn lên', () => {
  assert.deepEqual(stackDepths([t(), t(true), t()]), [1, null, 0]);
});

test('không còn cái nào đang hiện thì trả về toàn null', () => {
  assert.deepEqual(stackDepths([t(true)]), [null]);
  assert.deepEqual(stackDepths([]), []);
});
