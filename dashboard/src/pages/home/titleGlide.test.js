import { test } from 'node:test';
import assert from 'node:assert/strict';
import { besideOf, fitEnds, nearest, springCurve, wordRange } from './titleGlide.js';

test('con trỏ đứng cạnh chữ nào', () => {
  const t = 'Lan 3h ';
  assert.deepEqual([0, 2, 3, 4, 6, 7].map(n => besideOf(t, n)), [{ at: 0, side: 'left' }, { at: 2, side: 'left' }, { at: 2, side: 'right' }, { at: 4, side: 'left' }, { at: 5, side: 'right' }, { at: 6, side: 'right' }]);
  assert.equal(besideOf('', 0), null);
});
test('chạm: chữ gần nhất trên đúng dòng; dưới dòng cuối thì về dòng cuối', () => {
  const spots = [{ x: 0, line: 0 }, { x: 10, line: 0 }, { x: 0, line: 1 }, { x: 10, line: 1 }];
  assert.deepEqual([nearest(spots, 9, 0), nearest(spots, 2, 1), nearest(spots, 99, 5)], [1, 2, 3]);
});
test('đường cong nảy: vượt nhẹ qua đích rồi đứng yên; đường trượt thì không vượt', () => {
  const pts = c => c.slice(7, -1).split(',').map(Number);
  const soft = pts(springCurve(0.72, 20)), calm = pts(springCurve(0.98, 17));
  assert.ok(Math.max(...soft) > 1.02 && Math.max(...soft) < 1.06);
  assert.ok(Math.max(...calm) <= 1.001);
  assert.deepEqual([soft[0], soft.at(-1), calm.at(-1)], [0, 1, 1]);
});
test('bấm đúp chọn cả chữ, không lấy dấu phẩy', () => {
  assert.deepEqual([wordRange('Lan 3h20, trang', 6), wordRange('Lan 3h20, trang', 8), wordRange('Lan  a', 4), wordRange('', 0)], [[4, 8], [4, 8], [4, 5], [0, 0]]);
});
test('hai núm chọn: dấu cách của ô nhập rộng ra để cả hai đầu trùng chữ vẽ', () => {
  // "Lan 3h ydc Vy" chọn "3h ydc": chữ vẽ cách nhau thêm 12 ở một dấu cách bên trong
  const f = fitEnds({ lit: [41, 108], plain: [35, 90], before: 1, inside: 1, all: 3, wide: 115, room: 342 });
  assert.deepEqual(f, { gap: 12, x: -6 });
  assert.equal(35 + 1 * f.gap + f.x, 41);
  assert.equal(90 + 2 * f.gap + f.x, 108);
  assert.equal(fitEnds({ lit: [41, 108], plain: [35, 90], before: 1, inside: 1, all: 3, wide: 330, room: 342 }), null); // sẽ xuống dòng khác
  assert.equal(fitEnds({ lit: [41, 60], plain: [35, 50], before: 1, inside: 0, all: 3, wide: 115, room: 342 }), null);
  assert.deepEqual(fitEnds({ lit: [41, 56], plain: [35, 50], before: 1, inside: 0, all: 3, wide: 115, room: 342 }), { gap: 0, x: 6 });
});
