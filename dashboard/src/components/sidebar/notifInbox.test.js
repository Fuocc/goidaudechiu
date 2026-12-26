import test from 'node:test';
import assert from 'node:assert/strict';
import { createInbox } from './notifInbox.js';

const make = () => {
  const t = { busy: false, drawn: [] };
  t.box = createInbox({ busy: () => t.busy, draw: list => t.drawn.push(list.map(n => n.id)) });
  return t;
};
const L = (...ids) => ids.map(id => ({ id }));

test('danh sách mới vẽ ngay; đang vuốt hoặc mở khay thì chờ, xong chỉ vẽ bản mới nhất', () => {
  const t = make();
  t.box.push(L(1, 2)); assert.deepEqual(t.drawn, [[1, 2]]);
  t.busy = true; t.box.push(L(2)); t.box.push(L(2, 3)); assert.equal(t.drawn.length, 1);
  t.busy = false; t.box.idle(); t.box.idle();
  assert.deepEqual(t.drawn, [[1, 2], [2, 3]]);
});

test('đã gửi lệnh xóa: danh sách cũ còn thẻ đó thì không hiện lại', () => {
  const t = make();
  t.box.sent([1]); t.box.push(L(1, 2));
  assert.deepEqual(t.drawn, [[2]]);
});

test('xóa lỗi trong lúc khay đang mở hoặc ngón tay đang đặt: thẻ quay lại khi xong tay', () => {
  const t = make();
  t.box.push(L(1, 2)); t.busy = true;
  t.box.sent([1]); t.box.push(L(2)); // đã bỏ khỏi danh sách, đang gửi
  t.box.push(L(1, 2)); // máy chủ báo lỗi, thẻ được trả lại
  t.busy = false; t.box.idle();
  assert.deepEqual(t.drawn.at(-1), [1, 2]);
});
