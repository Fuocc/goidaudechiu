import test from 'node:test';
import assert from 'node:assert/strict';
import { PAY_LOCK_MS, createPayLock } from './payLock.js';

const setup = () => {
  let t = 1000;
  const lock = createPayLock({ now: () => t });
  return { lock, at: (ms) => { t = 1000 + ms; }, tapAt: (down, up = down) => { t = 1000 + down; lock.press(); t = 1000 + up; return lock.tap(); } };
};

test('vừa check-in xong: nút thành "Thanh toán" thì 1,5 giây đầu bấm không có tác dụng, tính từ lúc chữ hiện (hết "Đang lưu…")', () => {
  assert.equal(PAY_LOCK_MS, 1500);
  const { lock, at, tapAt } = setup();
  assert.equal(lock.see({ busy: false, button: 'arrived' }), false);
  assert.equal(lock.see({ busy: true, button: 'arrived' }), false);
  assert.equal(lock.see({ busy: true, button: 'completed' }), false, 'còn "Đang lưu…"');
  at(2000);
  assert.equal(lock.see({ busy: false, button: 'completed' }), true);
  assert.equal(tapAt(2000), false);
  assert.equal(tapAt(3499), false);
  assert.equal(tapAt(3500), true);
});

test('đặt ngón tay lúc còn khóa, nhấc lên sau khi mở khóa: vẫn không tính, lần bấm sau thì được', () => {
  const { lock, tapAt } = setup();
  lock.see({ busy: false, button: 'arrived' });
  lock.see({ busy: false, button: 'completed' });
  assert.equal(tapAt(1400, 1600), false);
  assert.equal(tapAt(1700), true);
});

test('ngón tay trượt ra ngoài nút lúc khóa: lần bấm sau (kể cả bàn phím, trình đọc màn hình) vẫn được tính', () => {
  const { lock, at } = setup();
  lock.see({ busy: false, button: 'arrived' });
  lock.see({ busy: false, button: 'completed' });
  at(500);
  lock.press();
  lock.drop(); // rời khỏi nút, không thành cú bấm
  at(900);
  assert.equal(lock.tap(), false, 'còn khóa');
  at(2000);
  assert.equal(lock.tap(), true);
});

test('chỉ mở một lịch đã tới, hoặc lưu việc khác trên lịch đã tới → không khóa', () => {
  const { lock, tapAt } = setup();
  assert.equal(lock.see({ busy: false, button: 'completed' }), false);
  assert.equal(tapAt(0), true);
  lock.see({ busy: true, button: 'completed' });
  assert.equal(lock.see({ busy: false, button: 'completed' }), false);
  assert.equal(tapAt(1), true);
});

test('Hoàn tác trong lúc khóa → nút "đã tới" bấm được ngay; check-in lại thì khóa lại', () => {
  const { lock, at, tapAt } = setup();
  lock.see({ busy: false, button: 'arrived' });
  lock.see({ busy: false, button: 'completed' });
  at(300);
  lock.see({ busy: false, button: 'arrived' });
  assert.equal(tapAt(400), true);
  at(500);
  assert.equal(lock.see({ busy: false, button: 'completed' }), true);
  assert.equal(tapAt(1900), false);
  assert.equal(tapAt(2000), true);
});

test('"Đóng" sau check-in cũng khóa, và khi hết giờ đổi thành "Thanh toán" thì khóa lần nữa (cú bấm định Đóng không thành thanh toán)', () => {
  const { lock, at, tapAt } = setup();
  lock.see({ busy: false, button: 'arrived' });
  assert.equal(lock.see({ busy: false, button: 'close' }), true);
  assert.equal(tapAt(200), false);
  assert.equal(tapAt(1500), true);
  at(60000);
  assert.equal(lock.see({ busy: false, button: 'close' }), false);
  assert.equal(lock.see({ busy: false, button: 'completed' }), true);
  assert.equal(tapAt(60100), false);
  assert.equal(tapAt(61500), true);
});

test('mở một lịch đang làm: "Đóng" bấm được ngay', () => {
  const { lock, tapAt } = setup();
  assert.equal(lock.see({ busy: false, button: 'close' }), false);
  assert.equal(tapAt(0), true);
});
