import { test } from 'node:test';
import assert from 'node:assert/strict';
import { barDelay, barsDelay, bootAsHome, endBoot, homeWaiting, markBoot, QUICK, rowDelays, tapAllowed } from './homeLoading.js';

// Khung chờ của Home biến dần thành các dòng thật (chủ chốt 25/12, bản s1)
test('từng dòng hiện cách nhau 45ms từ trên xuống; danh sách dài gói trong 400ms', () => {
  assert.deepEqual(rowDelays(4), [0, 45, 90, 135]);
  const many = rowDelays(21);
  assert.equal(many[0], 0);
  assert.equal(many.at(-1), 400);
  assert.ok(many.every((d, i) => !i || d >= many[i - 1]));
  assert.deepEqual(rowDelays(0), []);
  assert.deepEqual(rowDelays(1), [0]);
});

test('vạch xám mờ đi cùng lúc với dòng nằm ở chỗ đó', () => {
  const rows = [{ top: 100, delay: 0 }, { top: 174, delay: 45 }, { top: 400, delay: 90 }];
  assert.equal(barDelay(100, rows), 0);
  assert.equal(barDelay(180, rows), 45);
  assert.equal(barDelay(900, rows), 90);
  assert.equal(barDelay(50, []), 0);
});

const base = { branchesReady: true, loadedKey: '2026-12-25|b1', date: '2026-12-25', branch: 'b1' };
test('đổi ngày hoặc đổi chi nhánh → khung chờ ngay, dòng cũ không nằm dưới ngày mới; tải lại cùng ngày thì không', () => {
  assert.equal(homeWaiting(base), false);
  assert.equal(homeWaiting({ ...base, date: '2026-12-26' }), true);
  assert.equal(homeWaiting({ ...base, branch: 'b2' }), true);
  assert.equal(homeWaiting({ ...base, loadedKey: null }), true);
});

test('mở app: chưa biết chi nhánh thì chờ tiếp, không hiện lịch của mọi chi nhánh rồi đổi; không có chi nhánh nào thì thôi chờ', () => {
  const first = { loadedKey: '2026-12-25|', date: '2026-12-25', branch: '' };
  assert.equal(homeWaiting({ ...first, branchesReady: false }), true);
  assert.equal(homeWaiting({ ...first, branchesReady: true }), false);
});

test('màn mở app: khung Home chỉ khi là điện thoại, ở Home và máy này lần trước đã đăng nhập', () => {
  assert.equal(bootAsHome({ phone: true, path: '/', signedInBefore: true }), true);
  assert.equal(bootAsHome({ phone: false, path: '/', signedInBefore: true }), false);
  assert.equal(bootAsHome({ phone: true, path: '/customers', signedInBefore: true }), false);
  assert.equal(bootAsHome({ phone: true, path: '/', signedInBefore: false }), false);
});

test('vạch xám hiện sau 150ms; khung mở app đã hiện vạch thì Home nối tiếp, không ẩn đi hiện lại', () => {
  assert.equal(barsDelay(5000), 150);
  markBoot(1000);
  markBoot(1200); // vẽ lại không tính lại từ đầu
  assert.equal(barsDelay(1100), 50);
  assert.ok(barsDelay(1900) < -200); // đã hiện hẳn
  endBoot();
  assert.equal(barsDelay(5000), 150);
});

test('đổi ngày / chi nhánh: cùng kiểu chuyển động nhưng gọn, dòng cuối đọc được trong 350ms', () => {
  const d = rowDelays(21, QUICK);
  assert.equal(d[0], 0);
  assert.equal(d.at(-1), QUICK.cap);
  assert.ok(QUICK.lead + QUICK.cap + QUICK.fade / 2 <= 350);
  assert.deepEqual(rowDelays(3, QUICK), [0, QUICK.step, 2 * QUICK.step]);
});

test('bấm vào dòng chưa hiện, hoặc đặt tay từ lúc còn dòng cũ → bỏ qua', () => {
  const at = { swappedAt: 1000, showAt: 1200 };
  assert.equal(tapAllowed({ ...at, pressAt: 1250, now: 1300 }), true);
  assert.equal(tapAllowed({ ...at, pressAt: 1100, now: 1150 }), false); // chưa hiện
  assert.equal(tapAllowed({ ...at, pressAt: 1100, now: 1300 }), false); // đặt tay lúc chưa hiện
  assert.equal(tapAllowed({ ...at, pressAt: 900, now: 1300 }), false); // đặt tay trên dòng cũ
  assert.equal(tapAllowed({ swappedAt: 1000, showAt: 0, pressAt: 900, now: 1300 }), false);
  assert.equal(tapAllowed({ ...at, pressAt: null, now: 1300 }), true); // bàn phím, trình đọc màn hình
  assert.equal(tapAllowed({ ...at, pressAt: null, now: 1100 }), false);
});
