import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ringEnd } from './ring.js';

// Vòng 28×28 quanh ảnh nhân viên: hình vuông bo 9 (nét 2 ở giữa đường x/y = 1…27), bắt đầu giữa cạnh trên, theo chiều kim đồng hồ.
const near = (a, b) => assert.ok(Math.abs(a - b) < 0.01, `${a} ≈ ${b}`);
const at = (p, x, y, deg) => { const e = ringEnd(p); near(e.x, x); near(e.y, y); near(e.deg, deg); };

test('điểm cuối vòng theo độ dài cạnh: 0 = giữa cạnh trên, ¼ = giữa cạnh phải, ½ = giữa cạnh dưới, ¾ = giữa cạnh trái', () => {
  at(0, 14, 1, 0);
  at(0.25, 27, 14, 90);
  at(0.5, 14, 27, 180);
  at(0.75, 1, 14, 270);
  at(1, 14, 1, 360);
});

test('điểm cuối nằm trên góc bo khi đi qua góc (cách tâm góc đúng 9)', () => {
  const e = ringEnd(0.125); // giữa góc trên phải
  near(Math.hypot(e.x - 18, e.y - 10), 9);
  assert.ok(e.deg > 0 && e.deg < 90);
});

test('ngoài khoảng 0…1 thì kẹp lại', () => {
  at(-0.5, 14, 1, 0);
  at(2, 14, 1, 360);
});

// Vòng nằm ngay trên viền nền của ảnh 24×24 (chủ chốt 1/12): đường giữa nét x/y = 1…23, bo 7
test('vòng trên ảnh 24: ¼ = giữa cạnh phải, ½ = giữa cạnh dưới; góc bo cách tâm góc 7', () => {
  const box = { size: 24, radius: 7 };
  const e = (p) => ringEnd(p, box);
  near(e(0).x, 12); near(e(0).y, 1); near(e(0).deg, 0);
  near(e(0.25).x, 23); near(e(0.25).y, 12); near(e(0.25).deg, 90);
  near(e(0.5).x, 12); near(e(0.5).y, 23); near(e(0.5).deg, 180);
  const c = e(0.125);
  near(Math.hypot(c.x - 16, c.y - 8), 7);
});
