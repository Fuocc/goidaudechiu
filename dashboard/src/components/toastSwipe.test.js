import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { lockAxis, dragOffset, swipeEnd, noticeTap } from './toastSwipe.js';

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

// Màn Thông báo: thanh che thẻ đầu tiên và đóng là gửi lệnh xóa, nên chỉ hất lên rõ ràng mới đóng (26/12)
test('firm: vuốt ngang chỉ bật về; kéo lên để cuộn không đóng, hất lên rõ thì đóng', () => {
  const end = o => swipeEnd({ axis: 'y', dx: 0, dy: 0, width: 327, firm: true, ...o });
  assert.equal(end({ axis: 'x', dx: -200, ms: 400 }), null);
  assert.equal(end({ axis: 'x', dx: 90, ms: 60 }), null);
  assert.equal(end({ dy: -120, ms: 500 }), null); // kéo từ từ để cuộn
  assert.equal(end({ dy: -16, ms: 30 }), null); // chạm trượt nhẹ
  assert.equal(end({ dy: -60, ms: 80 }), 'up');
  assert.deepEqual(dragOffset('x', 80, 0, true), { x: 20, y: 0 }); // bị ghì, để thấy là không vuốt đi được
  assert.deepEqual(dragOffset('y', 0, -40, true), { x: 0, y: -40 });
});

test('thông báo dài: chạm lần đầu mở hết chữ, mở rồi thì chạm không đóng; đang bôi đen chữ thì chạm cũng không đóng', () => {
  assert.equal(noticeTap({ long: true, open: false }), 'open');
  assert.equal(noticeTap({ long: true, open: true }), 'keep');
  assert.equal(noticeTap({ long: false, open: false }), 'pass');
  assert.equal(noticeTap({ long: false, open: false, selecting: true }), 'keep');
});

test('chữ gập còn 4 dòng; mở ra thì cuộn được trong màn và chọn để sao chép được', () => {
  const css = fs.readFileSync(new URL('../styles/utils.css', import.meta.url), 'utf8');
  const rule = sel => css.split(`\n${sel} {`)[1]?.split('}')[0] ?? '';
  assert.match(rule('.b2-toast-t'), /-webkit-line-clamp: 4;/);
  assert.match(rule('.b2-toast-t'), /overflow: hidden;/);
  const open = rule('.b2-open .b2-toast-t');
  assert.match(open, /-webkit-line-clamp: none;/);
  assert.match(open, /max-height: [^;]*vh[^;]*;/);
  assert.match(open, /overflow-y: auto;/);
  assert.match(css.split('\n.b2-copy,')[1] ?? '', /user-select: text;/);
});
