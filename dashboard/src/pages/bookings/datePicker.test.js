import { test } from 'node:test';
import assert from 'node:assert/strict';
import { quickPicks, monthsToShow, monthWeeks, dayState, monthTitle } from './datePicker.js';

const picks = today => quickPicks(today).map(p => `${p.label}=${p.date}`);

test('lối tắt ngày thường: Hôm nay, Ngày mai, Thứ 7 này, Chủ nhật này', () => {
  // 30/11/2026 là thứ Hai
  assert.deepEqual(picks('2026-11-30'), ['Hôm nay=2026-11-30', 'Ngày mai=2026-12-01', 'Thứ 7 này=2026-12-05', 'Chủ nhật này=2026-12-06']);
});

// Chủ chốt 1/12 (thay quy tắc 30/11): cuối tuần ẩn cả "Thứ 7 này" và "Chủ nhật này"
test('thứ Bảy: ẩn "Thứ 7 này" và "Chủ nhật này"', () => {
  assert.deepEqual(picks('2026-12-05'), ['Hôm nay=2026-12-05', 'Ngày mai=2026-12-06']);
});

test('Chủ nhật: ẩn "Thứ 7 này" và "Chủ nhật này"', () => {
  assert.deepEqual(picks('2026-12-06'), ['Hôm nay=2026-12-06', 'Ngày mai=2026-12-07']);
});

// Chủ chốt 25/12: thứ Sáu thì "Thứ 7 này" trùng ngày với "Ngày mai"
test('thứ Sáu: ẩn "Thứ 7 này", giữ "Chủ nhật này"', () => {
  assert.deepEqual(picks('2026-12-25'), ['Hôm nay=2026-12-25', 'Ngày mai=2026-12-26', 'Chủ nhật này=2026-12-27']);
});

test('mọi ngày trong tuần: không có hai lối tắt cùng một ngày', () => {
  for (let d = 21; d <= 27; d++) { // thứ Hai 21/12 tới Chủ nhật 27/12/2026
    const dates = quickPicks(`2026-12-${d}`).map(p => p.date);
    assert.equal(new Set(dates).size, dates.length, `2026-12-${d}: ${dates}`);
  }
});

test('lối tắt qua cuối năm', () => {
  assert.deepEqual(picks('2026-12-31'), ['Hôm nay=2026-12-31', 'Ngày mai=2027-01-01', 'Thứ 7 này=2027-01-02', 'Chủ nhật này=2027-01-03']);
});

const ym = list => list.map(({ y, m }) => `${y}-${m}`);

test('lịch sắp tới: từ tháng này tới 6 tháng sau', () => {
  assert.deepEqual(ym(monthsToShow({ today: '2026-11-30', selected: '2026-12-05', allowPast: false })),
    ['2026-11', '2026-12', '2027-1', '2027-2', '2027-3', '2027-4', '2027-5']);
});

test('lịch sắp tới nhưng ngày đặt đã qua / quá xa: vẫn có tháng của ngày đặt', () => {
  assert.deepEqual(ym(monthsToShow({ today: '2026-11-30', selected: '2026-10-20', allowPast: false }))[0], '2026-10');
  assert.equal(ym(monthsToShow({ today: '2026-11-30', selected: '2027-08-01', allowPast: false })).at(-1), '2027-8');
});

test('lịch đã xong / đã hủy: thêm 6 tháng trước, hoặc xa hơn nếu ngày đặt cũ hơn', () => {
  const l = ym(monthsToShow({ today: '2026-11-30', selected: '2026-11-20', allowPast: true }));
  assert.equal(l[0], '2026-5');
  assert.equal(l.at(-1), '2027-5');
  assert.equal(l.length, 13);
  assert.equal(ym(monthsToShow({ today: '2026-11-30', selected: '2025-12-24', allowPast: true }))[0], '2025-12');
});

test('tuần bắt đầu thứ Hai; ô trống trước ngày 1', () => {
  const w = monthWeeks(2026, 11); // 1/11/2026 là Chủ nhật
  assert.deepEqual(w[0], [null, null, null, null, null, null, '2026-11-01']);
  assert.deepEqual(w.at(-1), ['2026-11-30', null, null, null, null, null, null]);
  assert.equal(w.length, 6);
  const d = monthWeeks(2026, 12); // 1/12/2026 là thứ Ba
  assert.deepEqual(d[0], [null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
  assert.equal(d.length, 5);
});

test('trạng thái ô ngày', () => {
  const o = { today: '2026-11-30', selected: '2026-12-05', allowPast: false };
  assert.deepEqual(dayState('2026-11-29', o), { past: true, today: false, selected: false, disabled: true });
  assert.deepEqual(dayState('2026-11-30', o), { past: false, today: true, selected: false, disabled: false });
  assert.deepEqual(dayState('2026-12-05', o), { past: false, today: false, selected: true, disabled: false });
  // lịch đã xong: ngày đã qua bấm được như thường
  assert.deepEqual(dayState('2026-11-20', { ...o, selected: '2026-11-20', allowPast: true }), { past: false, today: false, selected: true, disabled: false });
});

test('tiêu đề tháng', () => {
  assert.equal(monthTitle(2026, 12), 'Tháng 12 năm 2026');
});
