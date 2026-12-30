import assert from 'node:assert/strict';
import { test } from 'node:test';
import { joinSaves, undoBase, undoPayload } from './autoSave.js';
import { baseOf } from './seenBase.js';
import { undoSeen } from './resend.js';
import { createOwnSaves } from './ownSaves.js';
import { createRequire } from 'node:module';

const { overwrites } = createRequire(import.meta.url)('../../../../backend/lib/seenBooking.js');
const booking = {
  id: 'b1', status: 'arrived', booking_date: '2026-12-29', start_time: '16:00:00', end_time: '17:15:00', branch_id: 'cn1', employee_id: 'e1',
  service_id: 'hold', service_list: [{ service_id: 'hold' }], notes: '', customer_id: null, customers: null, temporary_name: 'Chị Huỳnh'
};
const customer = { id: 'c1', name: 'Chị Huỳnh', phone: '0900000361' };
const placed = { before: booking, after: { ...booking, service_id: 'yvn', service_list: [{ service_id: 'yvn' }, { service_id: 'yvv' }], end_time: '17:00:00' }, text: 'Đã lưu 2 thay đổi' };
const contact = { before: placed.after, fields: { customer_id: 'c1', customers: customer, temporary_name: null }, rows: [booking], text: 'Đã chọn khách hàng Chị Huỳnh' };

test('one line, two saves: one toast and one undo that puts everything back', () => {
  const j = joinSaves(placed, contact);
  assert.equal(j.text, 'Đã chọn khách hàng Chị Huỳnh, đã lưu 2 thay đổi');
  const p = undoPayload(j.before, j.after, j.after, { scope: j.scope });
  assert.deepEqual([p.service_ids, p.end_time, p.customer_id, p.temporary_name], [['hold'], '17:15', null, 'Chị Huỳnh']);
  assert.deepEqual(undoSeen(j.after, j.after, 'contact', createOwnSaves()), [{ id: 'b1', customer_id: 'c1', temporary_name: '', customer_name: 'Chị Huỳnh' }]);
});

test('that undo is not taken for a change made on another phone', () => {
  const j = joinSaves(placed, contact);
  const now = { ...placed.after, customer_id: 'c1', temporary_name: null, booking_services: placed.after.service_list.map((s, position) => ({ ...s, position })) };
  const set = { start_time: '16:00', end_time: '17:15', customer_id: null, temporary_name: 'Chị Huỳnh', services: [{ service_id: 'hold' }] };
  const left = baseOf(placed.after); // bản lần lưu dịch vụ để lại, chưa có khách vừa gắn
  assert.equal(overwrites({ from: now, set, seen: left }), true);
  assert.equal(overwrites({ from: now, set, seen: undoBase(left, j.after) }), false);
  // Máy khác đổi giờ sau đó thì vẫn từ chối
  assert.equal(overwrites({ from: { ...now, start_time: '18:00:00' }, set, seen: undoBase(left, j.after) }), true);
});

test('only one of the two saved: nothing to join', () => {
  assert.equal(joinSaves(placed, null), null);
  assert.equal(joinSaves(null, contact), null);
  assert.equal(joinSaves({ ...placed, already: true }, contact), null);
});
