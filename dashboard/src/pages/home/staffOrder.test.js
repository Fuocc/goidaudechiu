// "Đang rảnh" trên Home (chủ 30/12): khách trễ giờ hẹn vẫn ở dòng của nhân viên; thứ tự giống lúc tự xếp nhân viên
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { freeLabel, homeSections, lateParts } from './homeSections.js';

const REAL = [{ service_id: 's1', name: 'Ý dễ chịu' }], HOLD = [{ service_id: 'gc', name: 'Giữ chỗ' }];
const employees = ['A', 'B', 'C'].map(id => ({ id, name: id }));
const shift = (id, o = {}) => ({ employee_id: id, start_time: '09:00:00', end_time: '21:00:00', is_day_off: false, ...o });
const schedules = employees.map(e => shift(e.id));
let n = 0;
const bk = (employee_id, start, name, o = {}) => ({ id: `b${++n}`, status: 'confirmed', employee_id, start_time: `${start}:00`, end_time: `${String(+start.slice(0, 2) + 1).padStart(2, '0')}${start.slice(2)}:00`, temporary_name: name, service_list: REAL, ...o });
const home = (bookings, now, o = {}) => homeSections({ bookings, employees, schedules, now, ...o });
const rows = (...args) => home(...args).free.map(f => `${f.employee.id}: ${freeLabel(f, args[1] !== null)}`);

test('ca của chủ: 12:50, khách 12:30 chưa tới vẫn hiện; sau 1:00 cả hai khách đều hiện, không nhảy sang lịch 5:10', () => {
  const day = [bk('A', '13:00', 'Mai'), bk('B', '12:30', 'Lan'), bk('A', '17:10', 'Hoa')];
  assert.deepEqual(rows(day, '12:50'), ['C: Không còn lịch', 'B: Đang chờ Lan, 12:30 PM', 'A: Rảnh tới 1:00 PM']);
  assert.deepEqual(rows(day, '13:05'), ['C: Không còn lịch', 'B: Đang chờ Lan, 12:30 PM', 'A: Đang chờ Mai, 1:00 PM']);
});
test('đúng giờ hẹn chưa tính là trễ; hết giờ của lịch mà khách chưa tới thì vẫn chờ', () => {
  const day = [bk('A', '12:30', 'Lan')];
  assert.equal(rows(day, '12:30')[2], 'A: Rảnh tới 12:30 PM');
  for (const now of ['12:31', '13:30', '20:59']) assert.equal(rows(day, now)[2], 'A: Đang chờ Lan, 12:30 PM');
});
test('check-in, hủy, dời giờ hoặc đổi người: hết chờ', () => {
  const a = (o) => home([bk('A', '12:30', 'Lan', o)], '12:50').free.filter(f => f.late).map(f => f.employee.id);
  assert.deepEqual([a({}), a({ status: 'pending' }), a({ status: 'cancelled' }), a({ status: 'arrived' }), a({ status: 'completed' })], [['A'], ['A'], [], [], []]);
  assert.deepEqual([a({ start_time: '14:00:00' }), a({ employee_id: 'B' }), a({ employee_id: null })], [[], ['B'], []]);
  assert.deepEqual(a({ status: 'pending', internal_note: '[GIỮ CHỖ TẠM THỜI] ...' }), []); // khách online còn đang đặt
});
test('"Chuẩn bị làm cho" đứng trước khách trễ; hai khách trễ thì ghi người hẹn trước; đang làm thì không ghi chờ', () => {
  const late = bk('A', '12:30', 'Lan');
  const label = (...more) => rows([late, ...more], '12:50').find(r => r.startsWith('A'));
  assert.equal(label(bk('A', '12:40', 'Vy', { status: 'arrived', service_list: HOLD })), 'A: Chuẩn bị làm cho Vy');
  assert.equal(label(bk('A', '12:00', 'Hoa')), 'A: Đang chờ Hoa, 12:00 PM');
  assert.equal(label(bk('A', '12:45', 'Vy', { status: 'arrived' })), undefined);
});
test('tên như ở chỗ khác: không tên là "Khách", trong nhóm là "Khách của …"; giờ nằm ở phần riêng để không bị cắt', () => {
  const g = { group_booking_id: 'g' };
  assert.equal(rows([bk('A', '12:30', '')], '12:50')[2], 'A: Đang chờ Khách, 12:30 PM');
  assert.ok(rows([bk('A', '12:30', 'Lan', { ...g, created_at: '1' }), bk('B', '12:30', '', { ...g, created_at: '2' })], '12:50').includes('B: Đang chờ Khách của Lan, 12:30 PM'));
  assert.deepEqual(lateParts({ guest: 'Lan', time: '12:30 PM' }), ['Đang chờ Lan', ', 12:30 PM']);
});
test('thứ tự: ít lịch trong ngày trước, bằng nhau theo "Xếp Tour"; lịch xong tính, lịch hủy không', () => {
  const ids = (bookings, tourOrder, now = '15:00') => home(bookings, now, { tourOrder }).free.map(f => f.employee.id).join('');
  assert.equal(ids([], ['C', 'A', 'B']), 'CAB');
  assert.equal(ids([bk('C', '10:00', 'x', { status: 'completed' })], ['C', 'A', 'B']), 'ABC');
  assert.equal(ids([bk('C', '10:00', 'x', { status: 'cancelled' })], ['C', 'A', 'B']), 'CAB');
  assert.equal(ids([bk('C', '10:00', 'x')], ['C', 'A', 'B'], null), 'ABC'); // ngày khác cũng vậy
});
test('đang làm vẫn ở trên, "Ngoài giờ làm" và "Nghỉ" vẫn ở dưới dù ít lịch hơn', () => {
  const sch = [shift('A'), shift('B', { end_time: '12:00:00' }), shift('C')];
  const s = home([bk('A', '14:30', 'x', { status: 'arrived' }), bk('C', '10:00', 'y'), bk('C', '16:00', 'z')], '15:00', { schedules: sch, tourOrder: ['B', 'C', 'A'] });
  assert.deepEqual([s.serving[0].rows[0].employee.id, s.free.map(f => f.employee.id), s.away.map(r => r.employee.id)], ['A', ['C'], ['B']]);
});
