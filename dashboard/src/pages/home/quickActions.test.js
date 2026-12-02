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
