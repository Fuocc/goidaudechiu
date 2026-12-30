import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { createHold } from './toastHold.js';

function stage() {
  const on = new Map();
  let n = 0;
  const hold = createHold({ show: (text, undo, onClose) => { on.set(++n, { text, onClose }); return n; }, hide: (id) => { const t = on.get(id); on.delete(id); t.onClose(); } });
  return { hold, words: () => [...on.values()].map(t => t.text), close: () => { const [id, t] = [...on][0]; on.delete(id); t.onClose(); } };
}

test('a message with "Hoàn tác" waits while the new customer form is open, and comes back after it', () => {
  const s = stage();
  s.hold.show('Đã thêm dịch vụ');
  const end = s.hold.start();
  assert.deepEqual(s.words(), []);
  s.hold.show('Đã lưu tên khách'); // lưu xong lúc form đã mở
  assert.deepEqual(s.words(), []);
  end(); end();
  assert.deepEqual(s.words(), ['Đã thêm dịch vụ', 'Đã lưu tên khách']);
});

test('one that had already closed by itself does not come back', () => {
  const s = stage();
  s.hold.show('Đã thêm dịch vụ');
  s.close();
  s.hold.start()();
  assert.deepEqual(s.words(), []);
});

test('new customer form saves a customer: the older "Hoàn tác" is gone, only the new message shows', () => {
  const s = stage();
  const end = s.hold.start();
  s.hold.show('Đã lưu tên khách');
  s.hold.drop(); // onSaved
  end();
  s.hold.show('Đã chọn khách hàng');
  assert.deepEqual(s.words(), ['Đã chọn khách hàng']);
  const screen = fs.readFileSync(new URL('../pages/bookings/EditBookingScreen.jsx', import.meta.url), 'utf8');
  assert.match(screen, /onSaved=\{c => \{ dropHeldUndo\(\);/);
});

test('going back without saving: the older message shows again and its undo still works', () => {
  let undone = 0, shown;
  const hold = createHold({ show: (text, undo) => { shown = undo; return 1; }, hide: () => { shown = null; } });
  hold.show('Đã lưu tên khách', () => { undone += 1; });
  const end = hold.start();
  assert.equal(shown, null);
  end();
  shown();
  assert.equal(undone, 1);
});
