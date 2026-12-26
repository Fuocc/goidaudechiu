import test from 'node:test';
import assert from 'node:assert/strict';
import { spring, glideAt, glideSpeed, glide, bounce, zeroStop, swipeAxis, isCaught, swipeResult, exitMs, EXIT, iconScale, iconPop } from './notifMotion.js';

const w = 350;
const end = o => swipeResult({ x: 0, v: 0, w, ...o });

test('kéo quá 32% bề ngang là xóa (trái) hoặc đánh dấu (phải), chưa tới thì về chỗ cũ', () => {
  assert.equal(end({ x: -113 }), 'delete');
  assert.equal(end({ x: 113 }), 'flag');
  assert.equal(end({ x: -112 }), null);
  assert.equal(end({ x: 112 }), null);
});

test('hất nhanh hơn .45px/ms và quá 28px cũng tính', () => {
  assert.equal(end({ x: -29, v: -0.46 }), 'delete');
  assert.equal(end({ x: 29, v: 0.46 }), 'flag');
  assert.equal(end({ x: -29, v: -0.45 }), null);
  assert.equal(end({ x: -28, v: -0.9 }), null);
});

test('đang hất ngược lại thì hủy dù đã kéo xa', () => {
  assert.equal(end({ x: -200, v: 0.31 }), null);
  assert.equal(end({ x: -200, v: 0.3 }), 'delete');
});

test('trình duyệt cắt ngang, hoặc thẻ vừa bị chụp lại mà ngón tay chưa đi: không làm gì', () => {
  assert.equal(end({ x: -200, cancelled: true }), null);
  assert.equal(end({ x: -200, caught: true }), null);
});

test('thẻ bị chụp giữa chừng chỉ tính khi ngón tay đi ít nhất 6px đúng chiều', () => {
  assert.equal(isCaught(true, -5, -80), true);
  assert.equal(isCaught(true, 6, -80), true);
  assert.equal(isCaught(true, -6, -80), false);
  assert.equal(isCaught(false, 0, -80), false);
});

test('chọn hướng sau 6px; dọc hoặc bắt đầu sát mép trái (<20px) thì để cuộn / quay lại', () => {
  assert.equal(swipeAxis({ dx: 4, dy: 4, startX: 100 }), null);
  assert.equal(swipeAxis({ dx: -7, dy: 2, startX: 100 }), 'x');
  assert.equal(swipeAxis({ dx: 2, dy: 7, startX: 100 }), 'scroll');
  assert.equal(swipeAxis({ dx: 30, dy: 0, startX: 19 }), 'scroll');
  assert.equal(swipeAxis({ dx: 30, dy: 0, startX: 20 }), 'x');
});

test('lò xo: bắt đầu đúng chỗ, kết thúc ở 0, vượt qua đích không quá mức cho phép', () => {
  for (const from of [-60, -200, 120]) {
    const o = spring(from, 0, bounce(from), 18);
    assert.equal(o[0], from);
    assert.equal(o.at(-1), 0);
    const past = Math.max(...o.map(p => (from < 0 ? p : -p)));
    assert.ok(past > 0 && past <= bounce(from) + 0.01, `${from}: ${past}`);
  }
  assert.equal(bounce(50), 6);
  assert.equal(bounce(-400), 10);
});

test('màu tắt đúng lần đầu thẻ chạm 0', () => {
  const o = spring(-100, 0, 8, 18), z = zeroStop(o, -100);
  const i = z * (o.length - 1);
  assert.ok(o[Math.floor(i)] < 0 && o[Math.ceil(i)] >= 0);
  assert.equal(zeroStop([5, 3, 1, 0], 5), 1);
});

test('danh sách trượt: nối tiếp đúng vị trí và tốc độ khi bị ngắt giữa chừng', () => {
  const y = glideAt(120, 0, 0.06), v = glideSpeed(120, 0, 0.06);
  assert.ok(Math.abs(glideAt(y, v, 0.05) - glideAt(120, 0, 0.11)) < 1e-6);
  assert.ok(Math.abs(glideSpeed(120, 0, 0)) < 1e-9);
  const o = glide(120);
  assert.equal(o[0], 120); assert.equal(o.at(-1), 0);
  assert.ok(o.every((p, i) => !i || p <= o[i - 1])); // không nảy
});

test('thời gian bay ra: 220ms, hất nhanh thì ngắn theo tốc độ trong khoảng 130-240', () => {
  assert.equal(exitMs(-120, 0, 378), 220);
  assert.equal(exitMs(-120, -0.5, 378), 220);
  assert.equal(exitMs(-120, -10, 378), 130);
  assert.equal(exitMs(-120, -0.6, 378), 240);
  assert.equal(exitMs(-120, -3, 378), 172);
  assert.equal(EXIT.listStartsAt, 0.7);
});

test('biểu tượng lớn dần theo ngón tay từ .7 tới .9, tới mốc thì dừng ở đó', () => {
  assert.equal(iconScale(0, 350), 0.7);
  assert.equal(iconScale(56, 350).toFixed(3), '0.800');
  assert.equal(iconScale(400, 350).toFixed(3), '0.900');
});

test('qua mốc: nảy từ cỡ đang có tới 1, đỉnh không quá 1.05 dù bắt đầu từ .7 (xóa bằng khay) hay .9 (kéo)', () => {
  for (const from of [0.7, 0.8, 0.9]) {
    const o = iconPop(from, true);
    assert.ok(Math.abs(o[0] - from) < 1e-9); assert.equal(o.at(-1), 1);
    const peak = Math.max(...o);
    assert.ok(peak > 1.03 && peak <= 1.0501, `${from}: ${peak}`);
  }
  const down = iconPop(1, false);
  assert.equal(down[0], 1); assert.equal(down.at(-1), 0.9);
  assert.ok(Math.min(...down) > 0.899);
});

test('lò xo nhỏ (cỡ chữ, hình) chạy tới khi còn cách đích dưới 1%, không dừng giữa chừng', () => {
  const o = spring(0.1, 0, 0.42, 20);
  assert.ok(Math.abs(o.at(-2)) < 0.001);
});
