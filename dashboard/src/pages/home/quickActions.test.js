import { test } from 'node:test';
import assert from 'node:assert/strict';
import { quickActions } from './quickActions.js';

// Khay thao tác nhanh khi chạm giữ một dòng chưa tới trên Home (#53, Figma B3 / B5;
// docs/booking-rules.md › "Quick actions on Home")
const row = (booking = {}) => ({ key: 'k', booking: { id: 'b1', group_booking_id: null, ...booking }, members: [], name: 'Chị Ly' });
const intents = (qa) => qa.rows.map(r => r.intent);

test('một khách → B3: Chi tiết lịch, giờ, ghi chú, dịch vụ, nhân viên, "Hủy lịch", "Khách này đã tới"', () => {
  const qa = quickActions(row());
  assert.equal(qa.group, false);
  assert.deepEqual(intents(qa), ['time', 'note', 'service', 'staff']);
  assert.deepEqual(qa.rows.map(r => r.label), ['Thay đổi thời gian', 'Thêm ghi chú', 'Chọn dịch vụ', 'Chọn nhân viên']);
  assert.deepEqual(qa.cancel, { label: 'Hủy lịch', scope: 'booking' });
  assert.equal(qa.primary, 'Khách này đã tới');
});

test('nhóm → B5: "Chọn dịch vụ chung", không có dòng nhân viên, "Hủy lịch nhóm" (cả nhóm), "Cả nhóm đã tới"', () => {
  const qa = quickActions(row({ group_booking_id: 'g1' }));
  assert.equal(qa.group, true);
  assert.deepEqual(intents(qa), ['time', 'note', 'service']);
  assert.equal(qa.rows[2].label, 'Chọn dịch vụ chung');
  assert.deepEqual(qa.cancel, { label: 'Hủy lịch nhóm', scope: 'group' });
  assert.equal(qa.primary, 'Cả nhóm đã tới');
});

test('"Sao chép link" luôn mờ (chưa có link, chờ spec Chat AI)', () => {
  assert.equal(quickActions(row()).canCopyLink, false);
  assert.equal(quickActions(row({ group_booking_id: 'g1' })).canCopyLink, false);
});

// Chủ chốt 25/12: giữ một khách đã tới (Lịch chưa sắp xếp, hoặc nhân viên đang làm) cũng mở khay, chỉ cho khách đó
const cut = { service_id: 's1', name: 'Gội', price: 248000, duration_minutes: 60 };
const hold = { service_id: 's0', name: 'Giữ chỗ', price: 0, duration_minutes: 60 };
const services = [{ id: 's1', name: 'Gội', price: 248000, duration_minutes: 60 }, { id: 's0', name: 'Giữ chỗ', price: 0, duration_minutes: 60 }];
const here = (o = {}) => row({ status: 'arrived', employee_id: 'e1', service_id: 's1', services: services[0], service_list: [cut], ...o });

test('khách đang được làm → B3, nút chính như Chỉnh lịch: "Thanh toán {tổng}"', () => {
  const qa = quickActions(here(), services);
  assert.deepEqual(intents(qa), ['time', 'note', 'service', 'staff']);
  assert.equal(qa.primary, 'Thanh toán 248,000đ');
  assert.equal(qa.primaryIntent, 'status:completed');
});

test('khách đang được làm trong nhóm → vẫn là khay một khách, hủy chỉ khách đó', () => {
  const qa = quickActions(here({ group_booking_id: 'g1' }), services);
  assert.equal(qa.group, false);
  assert.deepEqual(intents(qa), ['time', 'note', 'service', 'staff']);
  assert.equal(qa.rows[2].label, 'Chọn dịch vụ');
  assert.deepEqual(qa.cancel, { label: 'Hủy lịch', scope: 'booking' });
});

test('Lịch chưa sắp xếp (thiếu dịch vụ hoặc thiếu nhân viên) → không có nút chính', () => {
  for (const o of [{ employee_id: null }, { service_id: 's0', services: services[1], service_list: [hold] }]) {
    const qa = quickActions(here({ ...o, group_booking_id: 'g1' }), services);
    assert.equal(qa.primary, null);
    assert.equal(qa.group, false);
    assert.deepEqual(intents(qa), ['time', 'note', 'service', 'staff']);
  }
});

test('lịch chưa tới: nút chính vẫn là check-in', () => {
  assert.equal(quickActions(row({ status: 'confirmed' })).primaryIntent, 'checkin');
  assert.equal(quickActions(row({ status: 'confirmed', group_booking_id: 'g1' })).primaryIntent, 'checkin');
});

// Chủ chốt 27/12: chưa hết giờ dịch vụ thì chưa có nút "Thanh toán", ở khay này cũng vậy
test('khách đang được làm mà chưa hết giờ → không có nút chính', () => {
  const qa = quickActions(here(), services, { ended: false });
  assert.equal(qa.primary, null);
  assert.equal(qa.primaryIntent, null);
  assert.equal(quickActions(row({ status: 'confirmed' }), services, { ended: false }).primaryIntent, 'checkin');
});
