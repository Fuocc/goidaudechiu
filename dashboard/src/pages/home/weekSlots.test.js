import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weekDays, weekSlots, slotOf, restSlot, fullDate, isOtherDay, spread, shiftsAt } from './weekSlots.js';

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

// Dải ngày cuộn tự do: mỗi ngày một ô, mốc tháng cũng một ô, đứng ngay trước ngày 1 (chủ chốt 25/12)
const names = (date) => weekSlots(date).map(s => s.mark || s.day);

test('mốc tháng: một ô trước ngày 1; tháng 1 ghi năm', () => {
  assert.deepEqual(names('2027-02-03'), [31, 'Thg 2', 1, 2, 3, 4, 5, 6]);
  assert.deepEqual(names('2026-12-29'), [27, 28, 29, 30, 31, '2027', 1, 2]);
  assert.deepEqual(names('2026-11-01'), ['Thg 11', 1, 2, 3, 4, 5, 6, 7]); // ngày 1 là CN: mốc đứng trước cả tuần
  assert.deepEqual(names('2026-12-22'), [20, 21, 22, 23, 24, 25, 26]);
});

test('vị trí ô: tính cả mốc tháng, về trước lẫn về sau, khớp với các ô nối tiếp nhau', () => {
  const base = '2026-12-20';
  assert.equal(slotOf(base, '2026-12-31'), 11);
  assert.equal(slotOf(base, '2027-01-01'), 13); // ô 12 là mốc 2027
  assert.equal(slotOf(base, '2026-11-30'), -21); // ô -20 là mốc Thg 12
  // đi từng tuần trong 3 năm: không ô nào trùng hay hở
  let next = null;
  for (let d = new Date('2025-06-01T00:00:00Z'); d < new Date('2028-06-01T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 7)) {
    const slots = weekSlots(d.toISOString().slice(0, 10));
    const start = slotOf(base, slots.find(s => s.date).date) - (slots[0].mark ? 1 : 0);
    if (next !== null) assert.equal(start, next);
    next = start + slots.length;
  }
});

test('ô ở mép trái khi mở một ngày: CN của tuần đó; tuần có mốc thì lùi để ngày đang xem không bị khuất', () => {
  const base = '2026-12-20';
  assert.equal(restSlot(base, '2026-12-25'), slotOf(base, '2026-12-20'));
  assert.equal(restSlot(base, '2027-01-01'), slotOf(base, '2026-12-27')); // T6 vẫn trong 7 ô đầu
  assert.equal(restSlot(base, '2027-01-02'), slotOf(base, '2026-12-28')); // T7 là ô thứ 8
  assert.equal(restSlot(base, '2026-11-07'), slotOf(base, '2026-11-01')); // mốc đứng ngoài mép trái
});

test('tên đọc cho trình đọc màn hình: đủ thứ, ngày, tháng, năm', () => {
  assert.equal(fullDate('2027-01-01'), 'Thứ 6, 1 tháng 1 năm 2027');
  assert.equal(fullDate('2026-11-01'), 'Chủ nhật, 1 tháng 11 năm 2026');
});

test('chấm vàng + toast: chỉ khi không phải hôm nay', () => {
  assert.equal(isOtherDay('2026-08-21', '2026-08-21'), false);
  assert.equal(isOtherDay('2026-08-22', '2026-08-21'), true);
});

// Căn theo lề 24px như Figma H3 (chủ chốt 26/12). hug = bề ngang cả ô ngày (số + đệm 12 mỗi bên), lấy từ Figma ở 375
const FIGMA = [46, 42, 46, 46, 52, 44, 50];
const edges = (hugs, width, shifts) => hugs.map((h, i) => {
  const mid = 12 + (i + 0.5) * (width - 24) / 7 + shifts[i];
  return [mid - h / 2, mid + h / 2];
});

test('dải ngày đứng yên: số đầu và số cuối nằm đúng lề 24, khoảng giữa các ô đều nhau (360, 375, 412)', () => {
  for (const width of [360, 375, 412]) for (const hugs of [FIGMA, [31, 37, 38, 39, 38, 39, 36], [52, 52, 53, 52, 52, 52, 52]]) {
    const at = edges(hugs, width, spread(hugs, width));
    assert.ok(Math.abs(at[0][0] + 12 - 24) < 0.01, `số đầu ở ${width}`);
    assert.ok(Math.abs(at[6][1] - 12 - (width - 24)) < 0.01, `số cuối ở ${width}`);
    const gaps = at.slice(1).map((e, i) => e[0] - at[i][1]);
    gaps.forEach(g => assert.ok(Math.abs(g - gaps[0]) < 0.01));
  }
});

test('dải ngày đang kéo: các ô trượt liên tục, không giật khi qua từng ô, dừng ở ô nào cũng đúng lề', () => {
  const hug = s => [46, 42, 53, 37, 50][((s % 5) + 5) % 5], width = 375, w = (width - 24) / 7;
  let before = null;
  for (let at = 40; at <= 44; at += 0.02) {
    const now = shiftsAt(at, hug, width);
    before?.forEach((px, s) => now.has(s) && assert.ok(Math.abs(now.get(s) - px) < 0.5, `ô ${s} giật ở ${at.toFixed(2)}`));
    before = now;
  }
  for (const k of [40, 41, 42, 41.999999]) {
    const s = shiftsAt(k, hug, width), r = Math.round(k);
    assert.ok(Math.abs(12 + w / 2 + s.get(r) - hug(r) / 2 - 12) < 0.01);
    assert.ok(Math.abs(12 + 6.5 * w + s.get(r + 6) + hug(r + 6) / 2 - (width - 12)) < 0.01);
  }
});
