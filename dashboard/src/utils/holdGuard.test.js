import { test } from 'node:test';
import assert from 'node:assert/strict';
import { guardRelease } from './holdGuard.js';

// Chạm giữ mở khay: chỉ nhận bấm khi cú đặt tay bắt đầu sau khi khay đã mở (chủ chốt 25/12: nhấc tay không được bấm trúng gì)
const setup = () => {
  const win = new EventTarget();
  const hits = [];
  const fire = (type, props = {}) => {
    const e = Object.assign(new Event(type, { cancelable: true }), props);
    e.stopImmediatePropagation = () => { e.stopped = true; };
    win.dispatchEvent(e);
    if (type === 'click' && !e.stopped) hits.push(props.on);
    return e;
  };
  return { win, hits, fire };
};

test('nhấc tay sau khi giữ: cú click trúng khay bị bỏ, dù trúng nút hay nền tối', () => {
  const { win, hits, fire } = setup();
  guardRelease(win);
  fire('pointerup');
  const e = fire('click', { detail: 1, on: 'Hủy lịch' });
  assert.deepEqual(hits, []);
  assert.equal(e.defaultPrevented, true);
});

test('đặt tay lần mới rồi bấm thì nhận như thường', () => {
  const { win, hits, fire } = setup();
  guardRelease(win);
  fire('pointerup');
  fire('pointerdown', { isPrimary: true });
  fire('click', { detail: 1, on: 'Chi tiết lịch' });
  assert.deepEqual(hits, ['Chi tiết lịch']);
});

test('ngón thứ hai chạm vào lúc ngón đầu còn giữ: cú nhấc tay đầu vẫn bị bỏ', () => {
  const { win, hits, fire } = setup();
  guardRelease(win);
  fire('pointerdown', { isPrimary: false });
  fire('pointerup', { isPrimary: true });
  fire('click', { detail: 1, on: 'Hủy lịch' });
  assert.deepEqual(hits, []);
});

test('bàn phím và trình đọc màn hình (detail 0) luôn bấm được', () => {
  const { win, hits, fire } = setup();
  guardRelease(win);
  fire('click', { detail: 0, on: 'Thêm ghi chú' });
  assert.deepEqual(hits, ['Thêm ghi chú']);
});

test('chỉ bỏ một cú; giữ lần sau lại có tác dụng', () => {
  const { win, hits, fire } = setup();
  guardRelease(win);
  fire('click', { detail: 1, on: 'a' });
  fire('click', { detail: 1, on: 'b' });
  guardRelease(win);
  fire('click', { detail: 1, on: 'c' });
  assert.deepEqual(hits, ['b']);
});
