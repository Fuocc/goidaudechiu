import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupGuests, groupTotal, groupAction, groupStatus, customerLineTap } from './groupView.js';

const services = [
  { id: 'gc', name: 'Giữ chỗ', duration_minutes: 75, price: 0 },
  { id: 'y2', name: 'Ý dễ chịu', duration_minutes: 60, price: 179000 },
  { id: 'm2', name: 'Tẩy tế bào chết da đầu', duration_minutes: 15, price: 49000 }
];
const base = { booking_date: '2026-10-25', start_time: '15:20:00', status: 'confirmed', group_booking_id: 'g' };
const lead = { ...base, id: 'a', customers: { name: 'Chị Group' }, service_id: 'gc', service_list: [{ service_id: 'gc' }], end_time: '16:35:00' };
const guest = { ...base, id: 'b', customers: { name: 'Chị Group' }, service_id: 'y2', service_list: [{ service_id: 'y2' }], end_time: '16:20:00' };

test('nhóm (Figma G1): tên khách, dòng dịch vụ có giờ, dòng nhân viên', () => {
  const g = groupGuests([lead, guest], services);
  assert.deepEqual(g.map(x => x.name), ['Chị Group', 'Khách của Chị Group']);
  assert.deepEqual(g[0].rows.map(r => [r.service.name, r.detail, r.price]), [['Giữ chỗ', '3:20 PM - 75 phút', 'Mặc định']]);
  assert.deepEqual(g[1].rows.map(r => [r.detail, r.price]), [['3:20 PM - 60 phút', '179,000đ']]);
  // Chưa có NV: giữ chỗ → "Mặc định"; có dịch vụ → giờ xong
  assert.deepEqual(g[0].staff, { name: '', value: 'Mặc định' });
  assert.deepEqual(g[1].staff, { name: '', value: '4:20 PM' });
  assert.equal(groupTotal(g), 179000);
});

test('nhóm: nhiều dịch vụ nối tiếp, NV đã xếp hiện giờ bắt đầu — giờ xong', () => {
  const b = { ...guest, service_list: [{ service_id: 'y2' }, { service_id: 'm2' }], employees: { id: 'e1', name: 'Trang' }, employee_id: 'e1', end_time: '16:35:00' };
  const [, g] = groupGuests([lead, b], services);
  assert.deepEqual(g.rows.map(r => r.detail), ['3:20 PM - 60 phút', '4:20 PM - 15 phút']);
  assert.deepEqual(g.staff, { name: 'Trang', start: '3:20 PM', end: '4:35 PM' });
  assert.equal(g.total, 228000);
});

test('nhóm: khách có tên riêng giữ tên; nhiều khách không tên thì đánh số', () => {
  const named = { ...guest, id: 'c', temporary_name: 'Anh Bình' };
  assert.deepEqual(groupGuests([lead, named], services).map(x => x.name), ['Chị Group', 'Anh Bình']);
  const g3 = groupGuests([lead, guest, { ...guest, id: 'd' }], services);
  assert.deepEqual(g3.map(x => x.name), ['Chị Group', 'Khách 2 của Chị Group', 'Khách 3 của Chị Group']);
});

test('nút dưới cùng của nhóm: Đã đặt → "Cả nhóm đã tới"', () => {
  assert.deepEqual(groupAction('booked', 0), { label: 'Cả nhóm đã tới', to: 'arrived', disabled: false });
  assert.equal(groupAction('arrived', 179000).label, 'Thanh toán 179,000đ');
});

test('Lịch nhóm: chọn dịch vụ / nhân viên của một khách mở thẳng màn chọn, việc khác mở lịch của khách', async () => {
  const { guestTap } = await import('./groupView.js');
  assert.equal(guestTap('service'), 'services');
  assert.equal(guestTap('staff'), 'staff');
  assert.equal(guestTap('time'), 'guest');
  assert.equal(guestTap('note'), 'guest');
  assert.equal(guestTap(undefined), 'guest');
});

// --- Tách khỏi nhóm (B4, owner 30/11) ---
import { leaveToast } from './groupView.js';

test('Tách khỏi nhóm: toast nêu tên khách; nhóm kết thúc thì nói thêm', () => {
  assert.equal(leaveToast('Khách của Chị Lan', false), 'Đã tách Khách của Chị Lan khỏi nhóm');
  assert.equal(leaveToast('Khách của Chị Lan', true), 'Đã tách Khách của Chị Lan khỏi nhóm. Nhóm chỉ còn 1 khách nên thành lịch riêng');
});

// --- Thứ tự khách trong nhóm (#61): khách đặt không đổi khi server trả về thứ tự khác hay khi check-in đổi giờ ---
import { groupOrder } from './groupView.js';
import { contactName } from './editBooking.js';

test('Thứ tự khách: theo lúc tạo rồi id, không theo thứ tự server trả về hay giờ bắt đầu', () => {
  const at = '2026-12-23T04:49:00+00:00';
  const ti = { ...lead, id: '1a', created_at: at, employees: { name: 'Tí' } };
  const dieu = { ...lead, id: '2b', created_at: at, employees: { name: 'Điệu' } };
  const names = rows => groupGuests(groupOrder(rows)).map(g => [g.name, g.staff.name]);
  const booked = [['Chị Group', 'Tí'], ['Khách của Chị Group', 'Điệu']];
  assert.deepEqual(names([ti, dieu]), booked);
  assert.deepEqual(names([dieu, ti]), booked, 'server trả ngược thứ tự');
  assert.deepEqual(names([{ ...dieu, status: 'arrived', start_time: '11:50:00' }, ti]), booked, 'khách kia check-in trước');
  // Khách thêm vào sau thì đứng sau, dù id nhỏ hơn
  assert.deepEqual(groupOrder([{ id: '0', created_at: '2026-12-23T05:00:00+00:00' }, ti]).map(b => b.id), ['1a', '0']);
});

test('Khách đặt là người còn mang tên khách đặt, không phải khách có tên riêng (dù khách đó đứng trước)', () => {
  const at = '2026-12-23T04:49:00+00:00';
  const lan = { ...lead, id: '1', created_at: at, customers: null, customer_id: null, temporary_name: 'Lan' };
  const mia = { ...lead, id: '2', created_at: at, customers: { name: 'Chị Mia' }, customer_id: 'c1' };
  assert.deepEqual(groupGuests(groupOrder([lan, mia])).map(g => g.name), ['Chị Mia', 'Lan']);
  // Nhóm tạo qua Chat, không có hồ sơ: tên chung của nhiều khách là khách đặt
  const kl = id => ({ ...lan, id, temporary_name: 'Khách Lạ' });
  assert.deepEqual(groupGuests(groupOrder([lan, kl('2'), kl('3')])).map(g => g.name), ['Khách Lạ', 'Lan', 'Khách của Khách Lạ']);
});

test('Nhóm hai khách, khách đầu được đổi tên: Lịch nhóm và Chỉnh lịch nêu cùng một khách đặt (30/12)', () => {
  const at = '2026-12-23T04:49:00+00:00';
  const one = { ...lead, id: '1', created_at: at, customers: { name: 'Chị Mia' }, customer_id: 'c1', temporary_name: 'Bạn Mia' };
  const two = { ...one, id: '2', temporary_name: null };
  const members = groupOrder([one, two]);
  assert.deepEqual(groupGuests(members).map(g => g.name), ['Chị Mia', 'Bạn Mia']);
  assert.equal(contactName(members), 'Chị Mia');
  // ba khách, hai người được đổi cùng một tên: hai màn vẫn nêu cùng một khách đặt
  const three = groupOrder([{ ...one, id: '3' }, two, one]);
  assert.equal(contactName(three), groupGuests(three)[0].name);
  assert.equal(contactName(three), 'Bạn Mia');
});

test('dòng khách: "Nhóm của …" mở Lịch nhóm; khách lẻ và trong Lịch nhóm thì chọn khách (chủ chốt 26/12)', () => {
  const two = [{ id: 'a' }, { id: 'b' }];
  assert.equal(customerLineTap(false, two), 'group');
  assert.equal(customerLineTap(true, two), 'customer');
  assert.equal(customerLineTap(false, []), 'customer');
  assert.equal(customerLineTap(false, [{ id: 'a' }]), 'customer'); // khách kia đã hủy: dòng này cũng không ghi "Nhóm của …"
});

test('còn khách của nhóm đang chờ (cùng ngày, cùng chi nhánh) → Lịch nhóm vẫn là "Đã đặt", nút "Cả nhóm đã tới", không phải "Thanh toán"', () => {
  const m = (id, status, o = {}) => ({ id, status, booking_date: '2026-12-26', branch_id: 'x', ...o });
  const a = m('a', 'arrived');
  assert.equal(groupStatus(a, [a, m('b', 'confirmed')]), 'booked');
  assert.equal(groupStatus(a, [a, m('b', 'pending')]), 'booked');
  assert.equal(groupStatus(a, [a, m('b', 'arrived')]), 'arrived');
  assert.equal(groupStatus(a, [a, m('b', 'confirmed', { booking_date: '2026-12-27' })]), 'arrived');
  assert.equal(groupStatus(a, [a, m('b', 'confirmed', { branch_id: 'y' })]), 'arrived');
  assert.equal(groupStatus(m('a', 'completed'), [m('a', 'completed'), m('b', 'confirmed')]), 'booked');
  assert.equal(groupStatus(m('a', 'cancelled'), [m('b', 'confirmed')]), 'cancelled');
  assert.equal(groupStatus(m('a', 'confirmed'), [m('a', 'confirmed'), m('b', 'arrived')]), 'booked');
});
