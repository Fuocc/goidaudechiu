import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSwipe } from './homeSwipe.js';

// Vuốt trên Home (#51, #60): vuốt trái = sang Chat, vuốt trên dải tuần = đổi tuần; chạm hoặc cuộn thì không làm gì
const at = (x, y, o = {}) => ({ x, y, id: 1, week: false, ...o });

test('vuốt trái trên Home → Chat; vuốt phải → không làm gì', () => {
  const s = createSwipe();
  s.down(at(300, 300));
  assert.equal(s.up(at(200, 305)), 'chat');
  s.down(at(200, 300));
  assert.equal(s.up(at(300, 305)), null);
});

test('vuốt trên dải tuần → tuần sau / tuần trước, không mở Chat', () => {
  const s = createSwipe();
  s.down(at(300, 120, { week: true }));
  assert.equal(s.up(at(200, 120)), 'nextWeek');
  s.down(at(100, 120, { week: true }));
  assert.equal(s.up(at(200, 120)), 'prevWeek');
});

test('chạm, hoặc kéo dọc là chính → không làm gì', () => {
  const s = createSwipe();
  s.down(at(300, 300));
  assert.equal(s.up(at(298, 301)), null);
  s.down(at(300, 300));
  assert.equal(s.up(at(220, 500)), null);
});

test('#60: trình duyệt giành lần chạm để cuộn → lần nhấc tay sau không tính từ chỗ cũ', () => {
  const s = createSwipe();
  s.down(at(300, 300));
  s.cancel();
  assert.equal(s.up(at(30, 300)), null);
});

test('#60: lần chạm trước nhấc tay ngoài Home → chạm mới (ô check-in) tính từ chỗ mới', () => {
  const s = createSwipe();
  s.down(at(300, 300));
  s.down(at(30, 300, { id: 2 }));
  assert.equal(s.up(at(31, 300, { id: 2 })), null);
});

test('ngón khác nhấc lên → không tính vào lần vuốt đang chạy', () => {
  const s = createSwipe();
  s.down(at(300, 300, { id: 1 }));
  assert.equal(s.up(at(100, 300, { id: 7 })), null);
  assert.equal(s.up(at(200, 300, { id: 1 })), 'chat');
});
