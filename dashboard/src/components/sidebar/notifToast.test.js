import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createDeletes, UNDO_MS } from './notifToast.js';

// Giả lập phoneToast: dismiss và nút bấm báo onClose NGAY (react-toastify làm vậy), rồi mới gọi onAction
const make = () => {
  const sent = [], shown = []; let timer = null, next = 0, hidden = 0;
  const open = new Map();
  const shut = (id, acted = false) => { const t = open.get(id); if (!t) return; open.delete(id); t.onClose({ acted }); };
  const toast = (text, o) => { const id = ++next; open.set(id, { text, ...o }); shown.push(text); return id; };
  toast.update = (id, text, o) => { assert.ok(open.has(id), 'chỉ sửa thông báo còn mở'); open.set(id, { text, ...o }); shown.push(text); };
  toast.dismiss = id => shut(id);
  const undone = [];
  const d = createDeletes({ toast, commit: ids => sent.push(ids), onUndo: ids => undone.push(ids), onClose: () => hidden++,
    set: (f, ms) => (timer = { f, ms }), clear: () => { timer = null; } });
  return {
    d, sent, shown, undone, open: () => [...open.values()].map(t => t.text), opts: () => [...open.values()][0],
    tick: () => { const t = timer; timer = null; t?.f(); }, ms: () => timer?.ms, hidden: () => hidden,
    swipe: () => shut([...open.keys()].at(-1)),
    tapUndo: () => { const [id, t] = [...open.entries()].at(-1); shut(id, true); t.onAction(); }
  };
};

test('xóa một thẻ: hiện thông báo B2 có Hoàn tác trong 5 giây, chưa gửi gì', () => {
  const t = make();
  t.d.add(1);
  assert.deepEqual(t.open(), ['Đã xóa thông báo']);
  assert.equal(typeof t.opts().onAction, 'function');
  assert.equal(UNDO_MS, 5000); assert.equal(t.ms(), 5000);
  assert.equal(t.opts().firm, true, 'vuốt ngang trên thanh không đóng nó');
  assert.equal(t.opts().autoClose, false, 'giờ do notifBin giữ, để thẻ xóa thêm tính lại từ đầu');
  assert.deepEqual(t.sent, []); assert.equal(t.d.has(1), true);
});

test('hết giờ: thông báo đóng và lệnh xóa gửi đúng một lần', () => {
  const t = make();
  t.d.add(1); t.tick();
  assert.deepEqual(t.sent, [[1]]); assert.deepEqual(t.open(), []); assert.equal(t.hidden(), 1);
});

test('vuốt thông báo đi: gửi xóa ngay, không mất lệnh nào, không gửi lại khi hết giờ', () => {
  const t = make();
  t.d.add(1); t.d.add(2); t.swipe(); t.tick();
  assert.deepEqual(t.sent, [[1, 2]]); assert.equal(t.d.has(1), false);
});

test('Hoàn tác: trả lại thẻ, không gửi xóa dù thông báo báo đóng trước', () => {
  const t = make();
  t.d.add(1); t.tapUndo(); t.tick();
  assert.deepEqual(t.sent, []); assert.deepEqual(t.undone, [[1]]); assert.deepEqual(t.open(), []);
});

test('xóa liên tiếp: vẫn một thông báo, đổi câu, tính giờ lại, Hoàn tác trả lại hết', () => {
  const t = make();
  t.d.add(1); t.d.add(2); t.d.add(3);
  assert.deepEqual(t.open(), ['Đã xóa 3 thông báo']); assert.equal(t.ms(), 5000);
  t.tapUndo();
  assert.deepEqual(t.undone, [[1, 2, 3]]); assert.deepEqual(t.sent, []);
});

test('xóa tiếp sau khi lượt trước đã đóng: thông báo mới, đếm lại từ một', () => {
  const t = make();
  t.d.add(1); t.tapUndo(); t.d.add(2);
  assert.deepEqual(t.open(), ['Đã xóa thông báo']);
  t.tick(); t.d.add(3); t.swipe();
  assert.deepEqual(t.sent, [[2], [3]]);
});

test('rời màn: gửi ngay và đóng thông báo, đúng một lần', () => {
  const t = make();
  t.d.add(1); t.d.add(2); t.d.close(); t.d.close(); t.tick();
  assert.deepEqual(t.sent, [[1, 2]]); assert.deepEqual(t.open(), []);
});

test('cả app một kiểu thông báo Hoàn tác: màn Thông báo không tự vẽ', () => {
  const read = f => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
  const screen = read('./NotificationScreen.jsx');
  assert.doesNotMatch(screen, /nt-toast|Hoàn tác/);
  assert.match(screen, /phoneToast/);
  assert.doesNotMatch(read('../../styles/notifications.css'), /nt-toast/);
  assert.doesNotMatch(read('./notifCards.js'), /toastText|toastMove/);
});
