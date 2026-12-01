import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weekDays, shiftWeek, isOtherDay } from './weekStrip.js';

test('dải tuần (H1): 7 ngày từ CN tới T7, chứa ngày đang xem', () => {
  const w = weekDays('2026-08-21'); // Thứ 6
  assert.deepEqual(w.map(d => d.day), [16, 17, 18, 19, 20, 21, 22]);
  assert.deepEqual(w.map(d => d.label), ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7']);
  assert.equal(w[0].date, '2026-08-16');
  assert.equal(w[6].date, '2026-08-22');
});

test('dải tuần: ngày Chủ nhật mở đầu tuần của chính nó', () => {
  assert.equal(weekDays('2026-08-16')[0].date, '2026-08-16');
});

test('vuốt dải tuần: mỗi lần đúng 7 ngày, qua tháng và qua năm', () => {
  assert.equal(shiftWeek('2026-08-21', 1), '2026-08-28');
  assert.equal(shiftWeek('2026-08-28', 1), '2026-09-04');
  assert.equal(shiftWeek('2026-12-29', 1), '2027-01-05');
  assert.equal(shiftWeek('2027-01-05', -1), '2026-12-29');
});

test('chấm vàng + toast: chỉ khi không phải hôm nay', () => {
  assert.equal(isOtherDay('2026-08-21', '2026-08-21'), false);
  assert.equal(isOtherDay('2026-08-22', '2026-08-21'), true);
});
