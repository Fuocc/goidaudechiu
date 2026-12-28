import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  screenStatus, statusChange, primaryAction, vnd, hm12, range12, dateLabel, guestLine, contactName,
  staffAvailability, conflictSheet, editChangeLines, runWithPrompts, staffPickerRows, staffTone, busyStaffSheet
} from './editBooking.js';

test('trạng thái màn hình: pending/confirmed là Đã đặt', () => {
  assert.equal(screenStatus('pending'), 'booked');
  assert.equal(screenStatus('confirmed'), 'booked');
  assert.equal(screenStatus('arrived'), 'arrived');
  assert.equal(screenStatus('completed'), 'completed');
  assert.equal(screenStatus('cancelled'), 'cancelled');
});

test('đổi trạng thái: Đã tới chỉ từ Đã đặt (check-in); về Đã đặt = confirmed; hủy = cancel', () => {
  assert.deepEqual(statusChange('booked', 'booked'), { kind: 'none' });
  assert.deepEqual(statusChange('booked', 'arrived'), { kind: 'check_in' });
  assert.deepEqual(statusChange('booked', 'completed'), { kind: 'status', status: 'completed' });
  assert.deepEqual(statusChange('arrived', 'booked'), { kind: 'status', status: 'confirmed' });
  assert.deepEqual(statusChange('cancelled', 'booked'), { kind: 'status', status: 'confirmed' });
  assert.deepEqual(statusChange('arrived', 'cancelled'), { kind: 'cancel' });
  // check-in đặt lại giờ = bây giờ → không dùng để quay lại Đã tới từ Đã hoàn thành / Đã hủy
  assert.deepEqual(statusChange('completed', 'arrived'), { kind: 'blocked' });
  assert.deepEqual(statusChange('cancelled', 'arrived'), { kind: 'blocked' });
});

test('nút dưới cùng theo trạng thái (Figma)', () => {
  assert.deepEqual(primaryAction('booked', 0), { label: 'Khách đã tới', to: 'arrived', disabled: false });
  assert.deepEqual(primaryAction('cancelled', 0), { label: 'Khôi phục lịch hẹn', to: 'booked', disabled: false });
  assert.deepEqual(primaryAction('arrived', 248000), { label: 'Thanh toán 248,000đ', to: 'completed', disabled: false });
  assert.deepEqual(primaryAction('completed', 248000), { label: 'Đã thanh toán 248,000đ', to: null, disabled: true });
});

test('tiền và giờ theo Figma', () => {
  assert.equal(vnd(248000), '248,000đ');
  assert.equal(vnd(0), '0đ');
  assert.equal(hm12('15:20'), '3:20 PM');
  assert.equal(hm12('00:05:00'), '12:05 AM');
  assert.equal(hm12('12:00'), '12:00 PM');
  assert.equal(range12('20:00', '21:00'), '8:00 – 9:00 PM');
  assert.equal(range12('11:00', '13:00'), '11:00 AM – 1:00 PM');
});

test('dòng ngày: "Thứ 5, 25 tháng 10, 3:20 PM"; Chủ nhật', () => {
  assert.equal(dateLabel('2026-10-29', '15:20'), 'Thứ 5, 29 tháng 10, 3:20 PM');
  assert.equal(dateLabel('2026-11-29', '09:00:00'), 'Chủ nhật, 29 tháng 11, 9:00 AM');
  assert.equal(dateLabel('', '09:00'), '');
});

test('dòng khách: nhóm, khách lạ, khách quen', () => {
  const lead = { id: 'a', customers: { name: 'Chị Linda' } };
  const me = { id: 'b', temporary_name: 'Chị Group' };
  assert.equal(guestLine(me, [lead, me, { id: 'c' }]), 'Nhóm của Chị Linda (3 người)');
  assert.equal(guestLine({ temporary_name: 'Chị Single' }, []), 'Khách lạ');
  assert.equal(guestLine({ customers: { name: 'Lan', phone: '0909123456' } }, []), 'Lan · 0909123456');
  assert.equal(guestLine({ customers: { name: 'Lan' } }, []), 'Lan · Không có SĐT');
  assert.equal(guestLine({ customers: { name: 'Khách Lạ', phone: '0909000000' } }, []), 'Khách lạ');
});

test('khách đặt online bằng SĐT có hồ sơ: hiện tên khách gõ, vẫn hiện SĐT', () => {
  const online = { id: 'a', temporary_name: 'Chị Vy', customers: { name: 'Lan', phone: '0909123456' } };
  assert.equal(guestLine(online, []), 'Lan · 0909123456');
  assert.equal(guestLine(online, [online, { ...online, id: 'b' }]), 'Nhóm của Chị Vy (2 người)');
  assert.equal(contactName([online, { id: 'c', customers: { name: 'Lan' } }]), 'Lan', 'khách mang tên hồ sơ là khách đặt');
  const s = busyStaffSheet({ employees: [{ id: 'vy', name: 'Vy' }], employeeId: 'vy', start: '11:00', end: '12:00',
    bookings: [{ ...online, employee_id: 'vy', status: 'confirmed', start_time: '11:00', end_time: '12:00' }] });
  assert.match(s.subtitle, /^Chị Vy/);
});

const emps = [{ id: 'vy', name: 'Vy' }, { id: 'mi', name: 'Mì' }, { id: 'nh', name: 'Nhung' }, { id: 'di', name: 'Điệu' }];
const shifts = [
  { employee_id: 'vy', start_time: '13:00:00', end_time: '21:00:00' },
  { employee_id: 'mi', start_time: '09:00:00', end_time: '21:00:00' },
  { employee_id: 'nh', start_time: '09:00:00', end_time: '21:00:00' },
  { employee_id: 'di', start_time: '09:00:00', end_time: '21:00:00', is_day_off: true }
];
const day = [
  { id: 'me', employee_id: 'vy', start_time: '14:30:00', end_time: '16:00:00' },
  { id: 'x1', employee_id: 'vy', start_time: '15:00:00', end_time: '16:00:00' },
  { id: 'x2', employees: { id: 'nh' }, start_time: '17:00:00', end_time: '18:00:00' }
];

test('nhân viên rảnh: cả buổi, rảnh đến, rảnh sau; nghỉ thì không hiện; bỏ qua chính lịch đang sửa', () => {
  const rows = staffAvailability({ employees: emps, schedules: shifts, bookings: day, bookingId: 'me', start: '14:30', end: '16:00' });
  assert.deepEqual(rows.map(r => [r.id, r.label]), [
    ['mi', 'Rảnh cả buổi'],
    ['nh', 'Rảnh đến 5:00 PM'],
    ['vy', 'Rảnh sau 4:00 PM']
  ]);
  assert.deepEqual(rows.map(r => r.free), [true, true, false]);
});

test('nhân viên rảnh: trước giờ vào ca → rảnh sau giờ vào ca; hết ca → hết ca', () => {
  const rows = staffAvailability({ employees: [emps[0]], schedules: shifts, bookings: [], start: '12:00', end: '13:30' });
  assert.deepEqual(rows.map(r => r.label), ['Rảnh sau 1:00 PM']);
  const late = staffAvailability({ employees: [emps[0]], schedules: shifts, bookings: [], start: '20:30', end: '21:30' });
  assert.deepEqual(late.map(r => r.label), ['Hết ca lúc 9:00 PM']);
});

test('khay vướng mắc: một NV đã có lịch → "Vy đã có lịch lúc này" + chọn nhân viên', () => {
  const s = conflictSheet([
    { type: 'employee_busy', employee_id: 'vy', employee_name: 'Vy', customer_name: 'Chị Lan', start_time: '15:00', end_time: '16:00' }
  ], { name: 'Chị Lan', start: '15:00', end: '16:00' });
  assert.equal(s.variant, 'staff_busy');
  assert.equal(s.title, 'Vy đã có lịch lúc này');
  assert.equal(s.subtitle, 'Chị Lan · 3:00 – 4:00 PM');
  assert.equal(s.busyEmployee, 'Vy');
});

test('khay vướng mắc: không còn NV trống', () => {
  const s = conflictSheet([{ type: 'no_employee' }], { name: 'Chị Lan', start: '15:00', end: '16:00' });
  assert.equal(s.variant, 'no_staff');
  assert.equal(s.title, 'Không có nhân viên trống');
});

test('khay vướng mắc: nhiều vấn đề → "Lịch của X có N vấn đề" kèm từng dòng', () => {
  const s = conflictSheet([
    { type: 'employee_busy', employee_name: 'Vy', customer_name: 'Chị Lan', start_time: '20:00', end_time: '21:00' },
    { type: 'off_shift', employee_name: 'Vy', shift_start: '13:00', shift_end: '21:00' },
    { type: 'no_bed' },
    { type: 'after_last_booking', last_booking_time: '20:00' }
  ], { name: 'Chị Lan', start: '20:30', end: '21:30' });
  assert.equal(s.variant, 'issues');
  assert.equal(s.title, 'Lịch của Chị Lan có 4 vấn đề');
  assert.deepEqual(s.lines, [
    { lead: 'Vy đã có lịch', value: 'Chị Lan · 8:00 – 9:00 PM' },
    { lead: 'Vy hết ca lúc 9:00 PM:', value: '1:00 – 9:00 PM' },
    { lead: 'Hết giường trống lúc', value: '8:30 PM' },
    { lead: 'Sau giờ nhận khách cuối lúc', value: '8:00 PM' }
  ]);
});

test('khay vướng mắc nhóm: chia theo khách', () => {
  const s = conflictSheet([
    { type: 'employee_busy', guest_name: 'Chị Linda', employee_name: 'Vy', customer_name: 'Chị Lan', start_time: '20:00', end_time: '21:00' },
    { type: 'no_bed', guest_name: 'Khách của Chị Linda' }
  ], { name: 'Chị Linda', start: '15:20', end: '16:20' });
  assert.equal(s.variant, 'group');
  assert.equal(s.title, 'Lịch của nhóm Chị Linda có 2 vấn đề');
  assert.deepEqual(s.groups.map(g => [g.guest, g.lines.length]), [['Chị Linda', 1], ['Khách của Chị Linda', 1]]);
});

test('các dòng thay đổi khi thoát: giờ, nhân viên, ghi chú, dịch vụ', () => {
  const lines = editChangeLines(
    { start_time: '15:20', booking_date: '2026-10-29', employee_id: '', notes: '' },
    { start_time: '17:30', booking_date: '2026-10-29', employee_id: 'nh', notes: 'Dị ứng' },
    { serviceLines: [{ text: 'Thêm dịch vụ: Gội đầu' }], employeeName: id => ({ nh: 'Nhung' })[id] }
  );
  assert.deepEqual(lines, [
    { lead: 'Đổi 3:20 PM sang', value: '5:30 PM' },
    { lead: 'Đổi nhân viên sang', value: 'Nhung' },
    { lead: 'Sửa ghi chú', value: '' },
    { lead: 'Thêm dịch vụ:', value: 'Gội đầu' }
  ]);
});

test('gửi lại theo lời đáp: hỏi nhóm, rồi vướng mắc → chọn NV khác, rồi vẫn lưu', async () => {
  const calls = [];
  const replies = [
    { status: 409, data: { code: 'SCOPE_REQUIRED', group_size: 3 } },
    { status: 409, data: { code: 'BOOKING_CONFLICT', conflicts: [{ type: 'employee_busy' }] } },
    { status: 409, data: { code: 'BOOKING_CONFLICT', conflicts: [{ type: 'no_bed' }] } },
    { ok: true }
  ];
  const call = async (p) => { calls.push(p); const r = replies.shift(); if (r.ok) return r; throw r; };
  const answers = [{ allow: false, employee_id: 'nh' }, { allow: true }];
  const res = await runWithPrompts(call, { a: 1 }, {
    scope: async (n) => (n === 3 ? 'group' : null),
    conflict: async () => answers.shift()
  });
  assert.deepEqual(res, { ok: true });
  assert.deepEqual(calls, [
    { a: 1 },
    { a: 1, scope: 'group' },
    { a: 1, scope: 'group', employee_id: 'nh' },
    { a: 1, scope: 'group', employee_id: 'nh', allow_conflict: true }
  ]);
});

test('gửi lại theo lời đáp: bấm "Chọn giờ khác" / đóng khay → không lưu', async () => {
  const call = async () => { throw { status: 409, data: { code: 'BOOKING_CONFLICT', conflicts: [] } }; };
  assert.equal(await runWithPrompts(call, {}, { scope: async () => null, conflict: async () => null }), null);
  const other = async () => { throw { status: 500, message: 'x' }; };
  await assert.rejects(runWithPrompts(other, {}, { scope: async () => null, conflict: async () => null }));
});

test('màn Chọn nhân viên (Figma S2): người rảnh không ghi gì, người bận ghi "Bận tới …", hết ca giữ nguyên', () => {
  const rows = staffPickerRows(staffAvailability({ employees: emps, schedules: shifts, bookings: day, bookingId: 'me', start: '14:30', end: '16:00' }));
  assert.deepEqual(rows.map(r => [r.id, r.info]), [['mi', ''], ['nh', ''], ['vy', 'Bận tới 4:00 PM']]);
  const late = staffPickerRows(staffAvailability({ employees: [emps[0]], schedules: shifts, bookings: [], start: '20:30', end: '21:30' }));
  assert.deepEqual(late.map(r => r.info), ['Hết ca lúc 9:00 PM']);
});

test('màu ô chữ cái nhân viên: 4 tông của Figma, cố định theo người', () => {
  const tones = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map(staffTone);
  tones.forEach(t => assert.match(t.bg, /^#[0-9A-F]{6}$/) && assert.match(t.fg, /^#[0-9A-F]{6}$/));
  assert.deepEqual(staffTone('vy'), staffTone('vy'));
  assert.ok(new Set(tones.map(t => t.bg)).size > 1);
  assert.ok(tones.every(t => ['#FCF3E9', '#E7EFE6', '#EFE6EF', '#EFE9E6'].includes(t.bg)));
});

test('chấm vàng → khay đổi nhân viên (D6): đã có lịch hoặc ngoài ca, kèm người rảnh lúc đó', () => {
  const ctx = { employees: emps, schedules: shifts, bookingId: 'me', start: '15:00', end: '16:00' };
  const busyDay = [{ id: 'x1', employee_id: 'vy', start_time: '15:00:00', end_time: '16:00:00', customers: { name: 'Chị Hoa' } }];
  const a = busyStaffSheet({ ...ctx, bookings: busyDay, employeeId: 'vy' });
  assert.equal(a.variant, 'staff_busy');
  assert.equal(a.title, 'Vy đã có lịch lúc này');
  assert.equal(a.subtitle, 'Chị Hoa · 3:00 – 4:00 PM');
  assert.equal(a.busyEmployeeId, 'vy');
  assert.equal(a.canPickStaff, true);
  assert.deepEqual(a.rows.filter(r => r.free).map(r => r.id), ['mi', 'nh']);
  const b = busyStaffSheet({ ...ctx, start: '11:00', end: '12:00', bookings: [], employeeId: 'vy' });
  assert.equal(b.variant, 'staff_busy');
  assert.equal(b.title, 'Vy vào ca lúc 1:00 PM');
  assert.equal(b.subtitle, '1:00 – 9:00 PM');
});
