import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTimeOptions, dayHours, keepPicked } from './timeOptions.js';

const beds = [{ id: 'b1', is_active: true }, { id: 'b2', is_active: true }];
const emps = [{ id: 'vy', name: 'Vy' }, { id: 'mi', name: 'Mì' }];
const shifts = [
  { employee_id: 'vy', start_time: '09:00:00', end_time: '21:00:00' },
  { employee_id: 'mi', start_time: '09:00:00', end_time: '21:00:00' }
];
const base = { open: '10:00', close: '11:00', duration: 30, beds, bookings: [], bookingId: 'me', employees: emps, schedules: shifts, employeeId: 'vy' };
const times = opts => startTimeOptions({ ...base, ...opts }).map(o => o.time);

test('giờ bắt đầu: mỗi 5 phút từ giờ mở cửa tới giờ nhận lịch cuối, tính cả giờ cuối', () => {
  const t = times({});
  assert.equal(t[0], '10:00');
  assert.equal(t[1], '10:05');
  assert.equal(t.at(-1), '11:00');
  assert.equal(t.length, 13);
});

test('hôm nay: chỉ hiện từ bây giờ (làm tròn lên 5 phút)', () => {
  assert.deepEqual(times({ nowMin: 10 * 60 + 42 }), ['10:45', '10:50', '10:55', '11:00']);
});

test('chỉ hiện giờ còn giường trống suốt thời gian làm; bỏ qua lịch đã hủy và chính lịch đang sửa', () => {
  const bookings = [
    { id: 'x1', bed_id: 'b1', start_time: '10:00:00', end_time: '10:30:00' },
    { id: 'x2', bed_id: 'b2', start_time: '10:15:00', end_time: '10:45:00' },
    { id: 'x3', bed_id: 'b2', start_time: '10:00:00', end_time: '11:30:00', status: 'cancelled' },
    { id: 'me', bed_id: 'b1', start_time: '10:30:00', end_time: '11:30:00' }
  ];
  // b1 bận tới 10:30, b2 bận 10:15–10:45 → trước 10:30 không giường nào trống suốt 30 phút
  const t = times({ bookings });
  assert.deepEqual(t.slice(0, 2), ['10:30', '10:35']);
  assert.ok(!t.includes('10:00') && !t.includes('10:25'));
});

test('chi nhánh không có giường đang dùng: không lọc theo giường', () => {
  const bookings = [{ id: 'x1', bed_id: 'b1', start_time: '10:00:00', end_time: '11:30:00' }];
  assert.equal(times({ beds: [], bookings }).length, 13);
  assert.equal(times({ beds: [{ id: 'b1', is_active: false }], bookings }).length, 13);
});

test('chấm vàng: nhân viên đang chọn bận hoặc ngoài ca nhưng người khác rảnh', () => {
  const bookings = [{ id: 'x1', employee_id: 'vy', start_time: '10:00:00', end_time: '10:30:00' }];
  const o = startTimeOptions({ ...base, bookings });
  assert.equal(o.find(x => x.time === '10:00').dot, true);
  assert.equal(o.find(x => x.time === '10:30').dot, false);
  // không ai rảnh → không chấm (khi lưu sẽ hỏi)
  const both = bookings.concat({ id: 'x2', employee_id: 'mi', start_time: '10:00:00', end_time: '10:30:00' });
  assert.equal(startTimeOptions({ ...base, bookings: both }).find(x => x.time === '10:00').dot, false);
  // chưa gán nhân viên → không chấm
  assert.equal(startTimeOptions({ ...base, bookings, employeeId: '' }).find(x => x.time === '10:00').dot, false);
  // ngoài ca của Vy
  const late = [{ employee_id: 'vy', start_time: '10:30:00', end_time: '21:00:00' }, shifts[1]];
  assert.equal(startTimeOptions({ ...base, schedules: late }).find(x => x.time === '10:00').dot, true);
});

test('giờ mở cửa theo thứ trong tuần; chưa đặt thì 08:00–20:00; ngày nghỉ thì null', () => {
  const hours = { Thursday: { isOpen: true, open: '09:30', close: '21:00' }, Friday: { isOpen: false, open: '09:00', close: '20:00' } };
  assert.deepEqual(dayHours(hours, '2026-10-29'), { open: '09:30', close: '21:00' });
  assert.equal(dayHours(hours, '2026-10-30'), null);
  assert.deepEqual(dayHours(hours, '2026-10-31'), { open: '08:00', close: '20:00' });
  assert.deepEqual(dayHours(null, '2026-10-31'), { open: '08:00', close: '20:00' });
});

test('tải lại xong mà giờ đang chọn không còn: vẫn nằm đúng chỗ, ghi là không còn trống', () => {
  const list = ['10:00', '10:05', '10:15'].map(time => ({ time, dot: false }));
  assert.equal(keepPicked(list, '10:05'), list, 'còn trống thì không đổi gì');
  assert.equal(keepPicked(list, ''), list);
  assert.deepEqual(keepPicked(list, '10:10').map(o => o.time), ['10:00', '10:05', '10:10', '10:15']);
  assert.equal(keepPicked(list, '10:10')[2].gone, true);
  assert.deepEqual(keepPicked(list, '21:00').at(-1), { time: '21:00', dot: false, gone: true });
  assert.deepEqual(keepPicked([], '09:00').map(o => o.time), ['09:00'], 'hết sạch giờ');
});
