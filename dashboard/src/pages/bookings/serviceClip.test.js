import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyServices, pasteServices, pasteLabel, copyLabel } from './serviceClip.js';

// Chép / dán dịch vụ giữa các khách trong "Lịch nhóm" (#39, menu ⋮ B4). Dán thay cả danh sách.
const gc = { id: 'gc', name: 'Giữ chỗ' };
const y2 = { id: 'y2', name: 'Ý dễ chịu' };
const m2 = { id: 'm2', name: 'Mát xa đá nóng' };
const guest = (id, services, status = 'confirmed') => ({
  id, name: `Khách ${id}`, booking: { id, status }, rows: services.map(s => ({ id: s.id, service: s }))
});

test('Chép lấy dịch vụ thật theo thứ tự, bỏ Giữ chỗ, nhớ khách nguồn', () => {
  assert.deepEqual(copyServices(guest('a', [m2, gc, y2])), { from: 'a', name: 'Khách a', ids: ['m2', 'y2'] });
});

test('Khách chỉ có Giữ chỗ → không có gì để chép', () => {
  assert.equal(copyServices(guest('a', [gc])), null);
});

test('Dán thay cả danh sách của khách đích', () => {
  const clip = copyServices(guest('a', [y2, m2]));
  assert.deepEqual(pasteServices(clip, guest('b', [gc])), ['y2', 'm2']);
});

test('Chưa chép gì → không dán được', () => {
  assert.equal(pasteServices(null, guest('b', [y2])), null);
});

test('Dán vào chính khách đã chép → không dán được', () => {
  const clip = copyServices(guest('a', [y2]));
  assert.equal(pasteServices(clip, guest('a', [y2])), null);
});

test('Khách đích đã có đúng danh sách đó → không dán được', () => {
  const clip = copyServices(guest('a', [y2, m2]));
  assert.equal(pasteServices(clip, guest('b', [y2, m2])), null);
  assert.deepEqual(pasteServices(clip, guest('b', [m2, y2])), ['y2', 'm2']);
});

test('Khách đích đã hủy → không dán được', () => {
  const clip = copyServices(guest('a', [y2]));
  assert.equal(pasteServices(clip, guest('b', [m2], 'cancelled')), null);
});

test('Ô Dán ghi số dịch vụ đã chép', () => {
  assert.equal(pasteLabel(copyServices(guest('a', [y2, m2]))), 'Dán 2 dịch vụ để thay đổi');
  assert.equal(pasteLabel(copyServices(guest('a', [y2]))), 'Dán 1 dịch vụ để thay đổi');
  assert.equal(pasteLabel(null), 'Dán dịch vụ để thay đổi');
});

test('Ô Sao chép ghi số dịch vụ của khách này (bỏ Giữ chỗ)', () => {
  assert.equal(copyLabel(guest('a', [y2, gc, m2])), 'Sao chép 2 dịch vụ');
  assert.equal(copyLabel(guest('a', [gc])), 'Sao chép dịch vụ');
});
