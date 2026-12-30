import test from 'node:test';
import assert from 'node:assert/strict';
import { clampTime, joinTime, leaveTime } from './timeParts.js';
import { hasTime } from '../pages/bookings/detailCustomer.js';

const leave = (value, before) => leaveTime(value, before, 10, 22);

test('xóa giờ rồi rời ô: về giờ cũ, không bao giờ thành 10', () => {
  assert.equal(leave('--:10', '17:10'), '17:10');
  assert.equal(leave('17:--', '17:10'), '17:10');
  assert.equal(leave('05:10', '17:10'), '17:10', 'gõ dở "5"');
  assert.equal(leave('17:75', '17:10'), '17:10');
  assert.equal(leave('18:10', '17:10'), '18:10');
  assert.equal(leave('23:10', '17:10'), '22:00');
});

test('"Lịch mới" chưa có giờ: chạm vào rồi ra vẫn trống, form hỏi giờ; gõ phút trước thì giờ vẫn trống', () => {
  assert.equal(leave('--:--', '--:--'), '--:--');
  assert.equal(leave('--:30', '--:--'), '--:30');
  assert.equal(leave('05:00', '--:--'), '--:00');
  assert.equal(leave('14:--', '--:--'), '14:00');
  for (const t of ['--:--', '--:30', '--:00']) assert.equal(hasTime(t), false);
});

test('không gõ gì thì giữ nguyên, kể cả lịch sớm hơn giờ nhỏ nhất của ô', () => {
  assert.equal(leave('09:30', '09:30'), '09:30');
  assert.equal(leave('--:30', '09:30'), '09:30');
  assert.equal(leave('09:45', '09:30'), '09:45');
});

test('mũi tên: trong khoảng giờ của ô', () => {
  assert.equal(clampTime(9, 30, 10, 22), '10:00');
  assert.equal(clampTime(23, 0, 10, 22), '22:00');
  assert.equal(clampTime(15, NaN, 10, 22), '15:00');
  assert.equal(joinTime(NaN, 5), '--:05');
});
