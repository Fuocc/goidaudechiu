import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { baseOf, createSeenBase } from './seenBase.js';
import { assignPayload } from '../home/homeAssign.js';
import { undoProblem } from './autoSaveProblem.js';

const bk = (o = {}) => ({ id: 'b', status: 'confirmed', booking_date: '2027-03-01', start_time: '15:00:00', end_time: '16:00:00', branches: { id: 'br' }, employee_id: 'e1',
  service_id: 's1', service_list: [{ service_id: 's1' }, { service_id: 's2' }], notes: '', customers: { id: 'c1' }, ...o });

test('gửi đúng bản màn đang thấy: đủ dịch vụ, giờ gọn, trống là null', () => {
  assert.deepEqual(baseOf(bk()), { id: 'b', status: 'confirmed', booking_date: '2027-03-01', start_time: '15:00', end_time: '16:00', branch_id: 'br', employee_id: 'e1',
    service_ids: ['s1', 's2'], notes: null, customer_id: 'c1', temporary_name: null });
});
test('vừa lưu xong mà màn còn bản cũ → so với bản máy này vừa lưu; bản khác tải về thì theo bản đó', () => {
  const s = createSeenBase();
  s.landed(bk(), bk({ start_time: '17:00:00' }));
  assert.equal(s.baseFor(bk()).start_time, '17:00');
  assert.equal(s.baseFor(bk({ start_time: '18:00:00' })).start_time, '18:00');
  s.forget();
  assert.equal(s.baseFor(bk()).start_time, '15:00');
});
test('hoàn tác so với bản lần lưu cuối của máy này để lại, không phải bản máy khác vừa tải về', () => {
  const s = createSeenBase();
  assert.equal(s.leftBy('b', bk({ employee_id: 'e2' })).employee_id, 'e2');
  s.landed(bk(), bk({ employee_id: 'e3' }));
  assert.equal(s.leftBy('b', bk({ employee_id: 'e2' })).employee_id, 'e3');
});
test('cả nhóm: lịch đang sửa đứng đầu, mỗi khách một lần', () => {
  const s = createSeenBase(), other = bk({ id: 'x', status: 'arrived' });
  assert.deepEqual(s.list(bk(), [other, bk()]).map(b => b.id), ['b', 'x']);
  assert.deepEqual(s.statuses(bk(), [other, bk()]), [{ id: 'b', status: 'confirmed' }, { id: 'x', status: 'arrived' }]);
});
test('hoàn tác bị từ chối: nói lịch vừa được đổi ở nơi khác', () => {
  assert.equal(undoProblem({ status: 409, data: { code: 'BOOKING_CHANGED' }, message: 'x' }), 'Không hoàn tác được: lịch vừa được đổi ở nơi khác');
});
test('mọi chỗ lưu giờ / dịch vụ / nhân viên / trạng thái đều gửi base', () => {
  const src = fs.readFileSync(new URL('../Bookings.jsx', import.meta.url), 'utf8');
  for (const name of ['handleDragConfirm', 'handleSaveDetail', 'handlePhoneSave', 'undoAutoSave', 'handleGuestServices', 'handleGuestStaff', 'handleQuickCancel', 'handleHomeCheckIn', 'undoAssign', 'handleDismissWarning', 'handleCancel', 'handlePhoneStatus']) {
    const body = src.split(`const ${name} = `)[1].split('\n  };')[0].split('\n  });')[0];
    assert.match(body, /seenBase\.(list|statuses|baseFor|leftBy)\(/, name);
  }
  assert.deepEqual(assignPayload(bk(), { employeeId: 'e2' }).base, [baseOf(bk())], 'xếp khách từ Home');
});
