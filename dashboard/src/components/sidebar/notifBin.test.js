import test from 'node:test';
import assert from 'node:assert/strict';
import { createBin } from './notifBin.js';

const make = () => {
  const sent = []; let timer = null, hidden = 0;
  const bin = createBin({ commit: ids => sent.push(ids), onClose: () => hidden++, wait: 4000,
    set: (f, ms) => (timer = { f, ms }), clear: () => { timer = null; } });
  return { bin, sent, tick: () => { const t = timer; timer = null; t?.f(); }, ms: () => timer?.ms, hidden: () => hidden };
};

test('xóa chưa gửi gì cho tới khi thông báo tắt', () => {
  const t = make();
  t.bin.add(1);
  assert.deepEqual(t.sent, []); assert.equal(t.ms(), 4000);
  t.tick();
  assert.deepEqual(t.sent, [[1]]); assert.equal(t.hidden(), 1); assert.equal(t.bin.has(1), false);
});

test('xóa nhiều thẻ khi thông báo còn hiện: gộp một lượt, hoàn tác trả lại hết, không gửi gì', () => {
  const t = make();
  t.bin.add(1); t.bin.add(2); assert.equal(t.bin.add(3), 3);
  assert.deepEqual(t.bin.undo(), [1, 2, 3]);
  t.tick();
  assert.deepEqual(t.sent, []); assert.equal(t.bin.has(2), false);
});

test('hoàn tác sau khi đã gửi: không trả lại gì', () => {
  const t = make();
  t.bin.add(1); t.tick();
  assert.deepEqual(t.bin.undo(), []);
});

test('đóng màn khi thông báo còn hiện: gửi ngay, đúng một lần', () => {
  const t = make();
  t.bin.add(1); t.bin.add(2); t.bin.close();
  assert.deepEqual(t.sent, [[1, 2]]);
  t.bin.close(); t.tick();
  assert.equal(t.sent.length, 1);
});
