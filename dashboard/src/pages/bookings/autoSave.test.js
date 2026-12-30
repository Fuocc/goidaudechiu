import { test } from 'node:test';
import assert from 'node:assert/strict';
import { savedChange, undoPayload, placementToast, toastDuration, statusToast } from './autoSave.js';

const cust = { id: 'c1', name: 'Chị Thúy', phone: '0913513846', email: 't@x.vn', habits: 'Thích nước ấm' };
const saved = {
  id: 'b1', service_id: 's1', service_list: [{ service_id: 's1' }, { service_id: 's2' }], branch_id: 'br',
  booking_date: '2026-12-01', start_time: '15:20:00', end_time: '16:50:00', employee_id: 'e1',
  notes: 'cũ', customer_id: 'c1', temporary_name: null, customers: cust
};

test('hoàn tác đổi giờ: chỉ gửi giờ / ngày / nhân viên cũ, không gửi ghi chú hay khách (máy chủ giữ bản mới nhất)', () => {
  const after = { ...saved, booking_date: '2026-12-02', start_time: '17:00:00', end_time: '18:30:00', employee_id: 'e2' };
  const current = { ...after, notes: 'mới hơn' }; // ghi chú lưu sau đó không bị hoàn tác theo
  const p = undoPayload(saved, after, current);
  assert.equal(p.booking_date, '2026-12-01');
  assert.equal(p.start_time, '15:20');
  assert.equal(p.end_time, '16:50');
  assert.equal(p.employee_id, 'e1');
  for (const k of ['notes', 'customer_id', 'temporary_name', 'customer_update']) assert.equal(k in p, false, k);
  assert.equal(p.service_ids, undefined); // danh sách dịch vụ không đổi → không gửi
});

test('hoàn tác đổi giờ: nhân viên không đổi trong lần lưu đó → không gửi nhân viên', () => {
  const after = { ...saved, start_time: '17:00:00', end_time: '18:30:00' };
  const p = undoPayload(saved, after, { ...after, employee_id: 'e9' });
  assert.equal('employee_id' in p, false);
  assert.equal('employee_picked' in p, false);
});

test('lần lưu đã đổi nhân viên chưa: theo máy chủ (oldBooking → bản đã lưu), không theo bản trên màn', () => {
  const after = { ...saved, start_time: '17:00:00', end_time: '18:30:00', employee_id: 'e9', employees: { id: 'e9' } };
  // máy khác đổi sang e9 trước khi mình đổi giờ → không phải mình đổi: không kể trong thông báo, hoàn tác không đụng tới
  const kept = savedChange(saved, after, { employee_id: 'e9', oldBooking: { employee_id: 'e9', employee_picked: true } });
  assert.equal('employee_id' in undoPayload(kept.before, kept.after, after), false);
  assert.equal(placementToast(kept.before, kept.after), 'Đã đổi 3:20 PM sang 5:00 PM');
  // mình đổi sang e2 trong lúc máy khác đã đổi sang e9 → hoàn tác về e9, không về e1 trên màn
  const mine = savedChange(saved, { ...saved, employee_id: 'e2' }, { employee_id: 'e2', oldBooking: { employee_id: 'e9', employee_picked: true } });
  const p = undoPayload(mine.before, mine.after, mine.after);
  assert.deepEqual([p.employee_id, p.employee_picked], ['e9', true]);
  // về trống
  const none = savedChange({ ...saved, employees: { id: 'e1' } }, { ...saved, employee_id: 'e2' }, { employee_id: 'e2', oldBooking: { employee_id: null } });
  assert.equal(undoPayload(none.before, none.after, none.after).employee_id, null);
  assert.deepEqual(savedChange(saved, after, null), { before: saved, after });
});

test('hoàn tác đổi nhân viên: trả cả ghi nhận ai đã chọn (app tự xếp → vẫn là tự xếp)', () => {
  const after = { ...saved, employee_id: 'e2', employee_picked: true };
  assert.equal(undoPayload({ ...saved, employee_picked: false }, after, after).employee_picked, false);
  assert.equal(undoPayload(saved, after, after).employee_picked, false); // lịch chưa có ghi nhận
  assert.equal(undoPayload({ ...saved, employee_picked: true }, after, after).employee_picked, true);
});

test('hoàn tác đổi dịch vụ: gửi lại danh sách cũ theo thứ tự', () => {
  const after = { ...saved, service_id: 's2', service_list: [{ service_id: 's2' }], end_time: '16:20:00' };
  const p = undoPayload(saved, after, after);
  assert.deepEqual(p.service_ids, ['s1', 's2']);
  assert.equal(p.service_id, 's1');
  assert.equal(p.end_time, '16:50');
});

test('hoàn tác ghi chú: chỉ gửi ghi chú, không gửi giờ', () => {
  const after = { ...saved, notes: 'mới' };
  const current = { ...after, start_time: '18:00:00', end_time: '19:30:00' };
  const p = undoPayload(saved, after, current);
  assert.deepEqual(p, { notes: 'cũ' });
});

test('hoàn tác đổi tên: chỉ trả tên của lịch, không đụng hồ sơ khách (chủ 30/12)', () => {
  const after = { ...saved, temporary_name: 'Chị Thúy Vy' };
  const p = undoPayload(saved, after, after);
  assert.deepEqual([p.customer_id, p.temporary_name, p.customer_update], ['c1', null, undefined]);
  const again = undoPayload(after, { ...saved, temporary_name: 'Vy' }, { ...saved, temporary_name: 'Vy' });
  assert.deepEqual([again.customer_id, again.temporary_name], ['c1', 'Chị Thúy Vy']);
});

test('hoàn tác chọn khách / khách lạ / tên riêng: trả khách và tên riêng cũ', () => {
  const walk = { ...saved, customer_id: null, customers: null, temporary_name: 'Chị Thúy' };
  const p = undoPayload(saved, walk, walk);
  assert.equal(p.customer_id, 'c1');
  assert.equal(p.temporary_name, null);
  assert.equal(p.customer_update, undefined);
  const back = undoPayload(walk, saved, saved);
  assert.equal(back.customer_id, null);
  assert.equal(back.temporary_name, 'Chị Thúy');
});

test('hoàn tác giữ phạm vi đã lưu (cả nhóm / chỉ khách này)', () => {
  const after = { ...saved, start_time: '17:00:00', end_time: '18:30:00' };
  assert.equal(undoPayload(saved, after, after, { scope: 'group' }).scope, 'group');
  assert.equal(undoPayload(saved, after, after).scope, undefined);
});

test('không có gì khác → không hoàn tác', () => {
  assert.equal(undoPayload(saved, saved, saved), null);
});

const opts = { lookup: id => ({ s1: { name: 'Gội đầu' }, s2: { name: 'Massage' }, s3: { name: 'Ủ tóc' } })[id], employeeName: id => ({ e2: 'Nhung' })[id] };

test('thông báo khi tự lưu một thay đổi', () => {
  assert.equal(placementToast(saved, { ...saved, start_time: '17:00' }, opts), 'Đã đổi 3:20 PM sang 5:00 PM');
  assert.equal(placementToast(saved, { ...saved, employee_id: 'e2' }, opts), 'Đã đổi nhân viên sang Nhung');
  assert.equal(placementToast(saved, { ...saved, service_ids: ['s1', 's2', 's3'] }, opts), 'Đã thêm dịch vụ: Ủ tóc');
  assert.equal(placementToast(saved, { ...saved, service_ids: ['s2', 's1'] }, opts), 'Đổi thứ tự dịch vụ thành công');
});

test('đổi ngày (kèm giờ) → một câu "Đã dời lịch sang …"', () => {
  assert.equal(
    placementToast(saved, { ...saved, booking_date: '2026-12-03', start_time: '17:00' }, opts),
    'Đã dời lịch sang Thứ 5, 3 tháng 12, 5:00 PM'
  );
});

test('nhiều thay đổi một lần → "Đã lưu n thay đổi"', () => {
  assert.equal(placementToast(saved, { ...saved, start_time: '17:00', employee_id: 'e2' }, opts), 'Đã lưu 2 thay đổi');
});

test('thời gian hiện thông báo (Figma B2): chữ ngắn 2s, dài 3.5s, có nút 5s', () => {
  assert.equal(toastDuration('Đã lưu ghi chú'), 2000);
  assert.equal(toastDuration('Bạn đang xem ngày khác, không phải hôm nay'), 3500);
  assert.equal(toastDuration('Đã lưu ghi chú', { action: true }), 5000);
});

test('thông báo đổi trạng thái', () => {
  assert.equal(statusToast({ kind: 'check_in' }, 'booked', 1), 'Đã báo khách tới');
  assert.equal(statusToast({ kind: 'check_in' }, 'booked', 3), 'Đã báo cả nhóm 3 khách tới');
  assert.equal(statusToast({ kind: 'status', status: 'completed' }, 'arrived', 1), 'Đã hoàn thành lịch hẹn');
  assert.equal(statusToast({ kind: 'status', status: 'confirmed' }, 'cancelled', 2), 'Đã khôi phục lịch hẹn cho cả nhóm 2 khách');
  assert.equal(statusToast({ kind: 'status', status: 'confirmed' }, 'arrived', 1), 'Đã chuyển về Đã đặt');
  assert.equal(statusToast({ kind: 'cancel' }, 'booked', 1), 'Đã hủy lịch hẹn');
  assert.equal(statusToast({ kind: 'cancel' }, 'booked', 2), 'Đã hủy cả nhóm 2 khách');
});

test('bỏ hết dịch vụ → Giữ chỗ: một câu "Đã đổi sang Giữ chỗ 75 phút"', () => {
  const lk = id => ({ s1: { name: 'Gội đầu', duration_minutes: 30 }, s2: { name: 'Massage', duration_minutes: 60 }, hold: { name: 'Giữ chỗ', duration_minutes: 75 } })[id];
  const after = { ...saved, service_id: 'hold', service_ids: ['hold'], end_time: '16:35:00' };
  assert.equal(placementToast(saved, after, { lookup: lk }), 'Đã đổi sang Giữ chỗ 75 phút');
});
