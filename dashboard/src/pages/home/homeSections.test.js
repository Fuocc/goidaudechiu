import { test } from 'node:test';
import assert from 'node:assert/strict';
import { homeSections, showEmptyCard } from './homeSections.js';
import { HOLD_NOTE_PREFIX } from '../../utils/booking.js';

const svc = (id, name, codes = []) => ({ service_id: id, name, shortcodes: codes });
const REAL = [svc('y1', 'Ý vội vàng', ['yvv'])];
const HOLD = [svc('gc', 'Giữ chỗ')];
const emp = (id, name) => ({ id, name });
const employees = [emp('e1', 'Trang'), emp('e2', 'Nị'), emp('e3', 'Tí'), emp('e4', 'Mi')];
const shift = (employee_id, o = {}) => ({ employee_id, start_time: '09:00:00', end_time: '21:00:00', is_day_off: false, ...o });
const schedules = employees.map(e => shift(e.id));

let n = 0;
const bk = (o = {}) => ({
  id: `b${++n}`, status: 'confirmed', start_time: '11:00:00', end_time: '12:00:00',
  customers: { name: 'Chị Thúy' }, service_list: REAL, employee_id: null, employees: null, ...o
});
const run = (bookings, now = '10:00', sch = schedules) => homeSections({ bookings, employees, schedules: sch, now });

test('Chưa tới: pending / confirmed theo giờ bắt đầu, có ghi chú và giờ', () => {
  const s = run([
    bk({ id: 'late', start_time: '13:00:00', customers: { name: 'Chị Ly' } }),
    bk({ id: 'early', status: 'pending', notes: 'Gấp làm liền' })
  ]);
  assert.deepEqual(s.upcoming.map(r => r.booking.id), ['early', 'late']);
  assert.deepEqual(s.upcoming.map(r => [r.name, r.guests, r.note, r.time]),
    [['Chị Thúy', 1, 'Gấp làm liền', '11:00 AM'], ['Chị Ly', 1, '', '1:00 PM']]);
});

test('Chưa tới: một nhóm là một dòng có số khách; chỉ đếm khách chưa tới', () => {
  const g = { group_booking_id: 'g1' };
  const s = run([bk({ ...g, id: 'a' }), bk({ ...g, id: 'b' }), bk({ ...g, id: 'c', status: 'arrived', employee_id: 'e1', employees: { name: 'Trang' } })]);
  assert.equal(s.upcoming.length, 1);
  assert.equal(s.upcoming[0].guests, 2);
  assert.deepEqual(s.upcoming[0].members.map(b => b.id), ['a', 'b']);
});

test('lịch đã hủy và giữ chỗ online đang đặt không hiện ở đâu', () => {
  const s = run([
    bk({ status: 'cancelled' }),
    bk({ status: 'pending', internal_note: `${HOLD_NOTE_PREFIX} khách đang đặt` })
  ]);
  assert.deepEqual([s.upcoming, s.unassigned, s.serving, s.finished], [[], [], [], []]);
});

test('Lịch chưa sắp xếp: đã tới mà chỉ có Giữ chỗ hoặc chưa có nhân viên, nhóm theo khách', () => {
  const s = run([
    bk({ id: 'a', status: 'arrived', group_booking_id: 'g', customers: { name: 'Chị Linda' }, service_list: HOLD, employee_id: 'e1', employees: { name: 'Trang' } }),
    bk({ id: 'b', status: 'arrived', group_booking_id: 'g', customers: { name: 'Chị Linda' } }),
    bk({ id: 'c', status: 'arrived', customers: { name: 'Chị Lan' }, start_time: '12:00:00' })
  ]);
  assert.deepEqual(s.unassigned.map(x => x.customer), ['Chị Linda', 'Chị Lan']);
  assert.deepEqual(s.unassigned[0].rows.map(r => [r.booking.id, r.label, r.guest]),
    [['a', 'Chọn dịch vụ', 'Chị Linda'], ['b', 'Chọn nhân viên', 'Khách của Chị Linda']]);
  assert.deepEqual(s.serving, []);
});

test('Nhân viên: khách đang làm, nhóm theo khách, có mã dịch vụ và giờ xong', () => {
  const s = run([
    bk({ status: 'arrived', employee_id: 'e2', employees: { name: 'Nị' }, end_time: '23:30:00', service_list: [svc('y1', 'Ý vội vàng', ['yvv']), svc('t1', 'Tẩy tế bào', ['ttbc'])] })
  ], '22:00', employees.map(e => shift(e.id, { end_time: '23:59:00' })));
  assert.equal(s.serving.length, 1);
  assert.equal(s.serving[0].customer, 'Chị Thúy');
  assert.deepEqual(s.serving[0].rows.map(r => [r.employee.name, r.codes, r.until]), [['Nị', 'yvv, ttbc', '11:30 PM']]);
  assert.ok(!s.free.some(f => f.employee.id === 'e2'));
});

// Chủ chốt 1/12 (thay "quá giờ vẫn là đang làm"): hết giờ xong → Đã hoàn thành, ghi chưa thanh toán; nhân viên rảnh lại
test('đã tới mà hết giờ xong: sang Đã hoàn thành (chưa thanh toán), nhân viên sang Đang rảnh', () => {
  const s = run([bk({ id: 'x', status: 'arrived', employee_id: 'e1', employees: { name: 'Trang' }, start_time: '09:00:00', end_time: '10:00:00' })], '10:30');
  assert.deepEqual(s.serving, []);
  assert.ok(s.free.some(f => f.employee.id === 'e1'));
  assert.deepEqual(s.finished.map(r => [r.booking.id, r.unpaid]), [['x', true]]);
});

test('Đã hoàn thành: lịch completed không ghi chưa thanh toán; ngày khác thì lịch đã tới cũng vào đây', () => {
  const done = bk({ id: 'c', status: 'completed', employee_id: 'e1', employees: { name: 'Trang' } });
  const arrived = bk({ id: 'a', status: 'arrived', employee_id: 'e2', employees: { name: 'Nị' }, start_time: '12:00:00', end_time: '13:00:00' });
  assert.deepEqual(run([done], '12:00').finished.map(r => r.unpaid), [false]);
  assert.deepEqual(run([done, arrived], null).finished.map(r => [r.booking.id, r.unpaid]), [['c', false], ['a', true]]);
});

test('rảnh mà không còn lịch nào hôm nay: until = null (giao diện ghi "Không còn lịch")', () => {
  assert.equal(run([], '10:00').free[0].until, null);
});

test('Đang rảnh vs Rảnh tới: theo lịch kế tiếp chưa tới của nhân viên', () => {
  const s = run([
    bk({ employee_id: 'e1', employees: { name: 'Trang' }, start_time: '17:00:00', end_time: '18:00:00' }),
    bk({ employee_id: 'e1', employees: { name: 'Trang' }, start_time: '15:00:00', end_time: '16:00:00' }),
    bk({ employee_id: 'e3', employees: { name: 'Tí' }, status: 'completed', start_time: '09:00:00' })
  ]);
  const free = Object.fromEntries(s.free.map(f => [f.employee.id, f.until]));
  assert.equal(free.e1, '3:00 PM');
  assert.equal(free.e3, null);
  assert.deepEqual(s.free.map(f => f.employee.id), ['e2', 'e4', 'e3', 'e1']); // ít lịch trong ngày trước (chủ 30/12), rồi mới theo tour
});

test('ngoài ca, nghỉ, hoặc không có ca thì không hiện rảnh', () => {
  const sch = [
    shift('e1', { is_day_off: true }),
    shift('e2', { start_time: '14:00:00' }),
    shift('e3', { end_time: '09:30:00' })
  ]; // e4: không có ca
  assert.deepEqual(run([], '10:00', sch).free, []);
});

test('ngày khác hôm nay (now = null): không có đang làm; ai có ca thì liệt kê, không ghi rảnh tới', () => {
  const sch = [shift('e1'), shift('e2', { is_day_off: true })];
  const s = run([bk({ employee_id: 'e1', employees: { name: 'Trang' } })], null, sch);
  assert.deepEqual(s.free, [{ employee: employees[0], until: null }]);
  assert.equal(s.upcoming.length, 1);
});

test('Đã hoàn thành: lịch completed trong ngày, theo giờ', () => {
  const s = run([
    bk({ id: 'x', status: 'completed', start_time: '10:00:00', employee_id: 'e1', employees: { name: 'Trang' } }),
    bk({ id: 'y', status: 'completed', start_time: '09:00:00', employee_id: 'e2', employees: { name: 'Nị' } })
  ], '12:00');
  assert.deepEqual(s.finished.map(r => r.booking.id), ['y', 'x']);
  assert.deepEqual(s.serving, []);
});

// Vòng quanh ảnh nhân viên (chủ chốt 1/12): chạy theo tiến độ lịch đang làm; đỏ khi trùng giờ
const serve = (o = {}) => bk({ status: 'arrived', employee_id: 'e1', employees: { name: 'Trang' }, start_time: '10:00:00', end_time: '11:00:00', ...o });

test('vòng tiến độ: phần đã làm của lịch đang làm (0 → 1)', () => {
  assert.equal(run([serve()], '10:30').serving[0].rows[0].progress, 0.5);
  assert.equal(run([serve()], '10:00').serving[0].rows[0].progress, 0);
  assert.equal(run([serve()], '10:45').serving[0].rows[0].progress, 0.75);
});

test('vòng đỏ: nhân viên có lịch khác chen vào giờ đang làm', () => {
  const at = (start, end) => bk({ employee_id: 'e1', employees: { name: 'Trang' }, start_time: start, end_time: end });
  const conflict = (bookings, now) => run(bookings, now).serving[0].rows[0].conflict;
  assert.equal(conflict([serve(), at('10:45:00', '11:45:00')], '10:30'), true);
  assert.equal(conflict([serve(), at('11:00:00', '12:00:00')], '10:30'), false);
  assert.equal(conflict([serve(), at('10:45:00', '11:45:00'), bk({ employee_id: 'e2', start_time: '10:15:00' })], '10:30'), true);
  assert.equal(conflict([serve(), bk({ employee_id: 'e1', status: 'completed', start_time: '10:15:00', end_time: '10:45:00' })], '10:30'), false);
});

test('Lịch chưa sắp xếp: mỗi hàng cho biết mở màn chọn nào (service / staff)', () => {
  const s = run([
    bk({ id: 'a', status: 'arrived', service_list: HOLD, employee_id: 'e1', employees: { name: 'Trang' } }),
    bk({ id: 'b', status: 'arrived', start_time: '12:00:00' })
  ]);
  assert.deepEqual(s.unassigned.flatMap(g => g.rows.map(r => r.intent)), ['service', 'staff']);
});

test('#61: tên khách trong nhóm không đổi theo thứ tự server trả về hay giờ check-in', () => {
  const at = '2026-12-23T04:49:00+00:00';
  const g = (id, o = {}) => bk({ id, group_booking_id: 'g1', status: 'arrived', service_list: HOLD, created_at: at, ...o });
  const names = rows => Object.fromEntries(run(rows).unassigned[0].rows.map(r => [r.booking.id, r.guest]));
  const expected = { a: 'Chị Thúy', b: 'Khách của Chị Thúy' };
  assert.deepEqual(names([g('a'), g('b')]), expected);
  assert.deepEqual(names([g('b'), g('a')]), expected);
  assert.deepEqual(names([g('b', { start_time: '10:00:00' }), g('a')]), expected);
  // Dòng nhóm trên Home luôn mở cùng một lịch khi các khách cùng giờ
  const lead = rows => run(rows.map(r => ({ ...r, status: 'confirmed' }))).upcoming[0].booking.id;
  assert.equal(lead([g('b'), g('a')]), 'a');
});

test('#61: dòng nhóm luôn mang tên khách đặt, dù khách có tên riêng tới giờ trước hay khách đặt đã check-in', () => {
  const mia = o => bk({ id: 'a', group_booking_id: 'g', customer_id: 'c1', customers: { name: 'Chị Mia' }, ...o });
  const lan = o => bk({ id: 'b', group_booking_id: 'g', customers: null, temporary_name: 'Lan', ...o });
  assert.equal(run([mia({ start_time: '14:00:00' }), lan({ start_time: '13:00:00' })]).upcoming[0].name, 'Chị Mia');
  const s = run([mia({ status: 'arrived', service_list: HOLD }), lan()]);
  assert.equal(s.upcoming[0].name, 'Chị Mia');
  assert.equal(s.unassigned[0].customer, 'Chị Mia');
});

// Thẻ "Trống lịch" (chủ chốt 25/12)
const doneBk = () => bk({ status: 'completed', employee_id: 'e1' });
const card = (bookings, today = true, flying = false) => showEmptyCard(run(bookings, today ? '11:30' : null), today, flying);
const servingBk = () => bk({ status: 'arrived', employee_id: 'e1' });

test('Trống lịch hôm nay: chỉ còn lịch đã hoàn thành → vẫn hiện thẻ', () => {
  assert.equal(card([doneBk()]), true);
  const overdue = bk({ status: 'arrived', employee_id: 'e1', start_time: '09:00:00', end_time: '10:00:00' });
  assert.equal(card([overdue]), true); // hết giờ, chưa thanh toán: cũng nằm ở Đã hoàn thành
});

test('Trống lịch hôm nay: không có lịch nào → hiện thẻ', () => {
  assert.equal(card([]), true);
});

test('Trống lịch hôm nay: còn khách chưa tới hoặc chưa sắp xếp → không hiện', () => {
  assert.equal(card([doneBk(), bk()]), false);
  assert.equal(card([doneBk(), bk({ status: 'arrived' })]), false);
  assert.equal(card([servingBk(), bk()]), false);
  assert.equal(card([servingBk(), bk({ status: 'arrived' })]), false);
});

test('Trống lịch hôm nay: chỉ còn khách đang làm → vẫn hiện (chủ chốt 26/12)', () => {
  assert.equal(run([servingBk()]).serving.length, 1);
  assert.equal(card([servingBk()]), true);
  assert.equal(card([doneBk(), servingBk()]), true);
});

test('Trống lịch: khách cuối vừa check-in, mèo còn đang bay → chưa hiện, để chỗ đáp không bị đẩy đi', () => {
  assert.equal(card([servingBk()], true, true), false);
  assert.equal(card([], true, true), false);
});

test('Trống lịch ngày khác: chỉ có lịch đã hoàn thành → không hiện; không có lịch nào → hiện', () => {
  assert.equal(card([doneBk()], false), false);
  assert.equal(card([], false), true);
});

test('khách đặt online bằng SĐT có hồ sơ: dòng mang tên khách gõ', () => {
  const s = run([bk({ id: 'a', customers: { name: 'Lan' }, temporary_name: 'Chị Vy' })]);
  assert.equal(s.upcoming[0].name, 'Chị Vy');
});

test('rảnh ít hơn dịch vụ dài nhất: nói còn mấy phút; đủ dài thì như cũ (chủ chốt 26/12)', () => {
  const rows = [bk({ employee_id: 'e1', start_time: '10:45:00', end_time: '11:30:00' }), bk({ employee_id: 'e2', start_time: '11:30:00', end_time: '12:00:00' }), bk({ employee_id: 'e3', start_time: '10:00:00', end_time: '11:00:00' })];
  const free = homeSections({ bookings: rows, employees, schedules, now: '10:00', longest: 90 }).free.map(f => [f.employee.id, f.until, f.left]);
  assert.deepEqual(free, [['e4', null, undefined], ['e1', '10:45 AM', 45], ['e2', '11:30 AM', undefined], ['e3', '10:00 AM', undefined]]);
});
