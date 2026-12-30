// "Ngoài giờ làm" và "Nghỉ" ở mục Nhân viên trên Home (chủ 30/12): không ai biến mất khỏi danh sách hôm nay
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { homeSections } from './homeSections.js';

const employees = ['Mai', 'Vy', 'Lan', 'Nhung', 'Trang', 'Hà'].map(name => ({ id: name, name }));
const shift = (id, start, end, o = {}) => ({ employee_id: id, start_time: start && `${start}:00`, end_time: end && `${end}:00`, is_day_off: false, ...o });
const schedules = [shift('Mai', '09:00', '21:00'), shift('Vy', '12:00', '21:30'), shift('Lan', '09:00', '17:00'), shift('Nhung', '09:00', '20:00'), shift('Hà', '09:00', '21:00', { is_day_off: true })]; // Trang: chưa xếp ca
const bk = (o = {}) => ({ id: 'b1', status: 'arrived', start_time: '16:30:00', end_time: '17:30:00', employee_id: 'Lan', customers: { name: 'Chị Ly' }, service_list: [{ service_id: 's', name: 'Ý dễ chịu' }], ...o });
const at = (now, bookings = [], sch = schedules) => {
  const s = homeSections({ bookings, employees, schedules: sch, now });
  const say = list => list.map(x => `${x.employee.name}: ${x.label}`);
  return { serving: s.serving.flatMap(g => g.rows.map(r => r.employee.name)), free: s.free.map(f => f.employee.name), away: say(s.away), off: say(s.off) };
};

test('hết ca thì xuống "Ngoài giờ làm"; nghỉ và chưa xếp ca nằm riêng ở "Nghỉ"', () => {
  assert.deepEqual(at('20:30'), { serving: [], free: ['Mai', 'Vy'], away: ['Lan: Hết ca lúc 5:00 PM', 'Nhung: Hết ca lúc 8:00 PM'], off: ['Trang: Chưa xếp ca', 'Hà: Nghỉ'] });
});
test('chưa vào ca đứng trước người đã hết ca, ai vào sớm hơn đứng trước', () => {
  assert.deepEqual(at('08:00').away, ['Mai: Vào ca lúc 9:00 AM', 'Lan: Vào ca lúc 9:00 AM', 'Nhung: Vào ca lúc 9:00 AM', 'Vy: Vào ca lúc 12:00 PM']);
  const sch = [shift('Mai', '09:00', '11:00'), shift('Vy', '12:00', '21:30')];
  assert.deepEqual(at('11:00', [], sch).away, ['Vy: Vào ca lúc 12:00 PM', 'Mai: Hết ca lúc 11:00 AM']); // đúng giờ hết ca là đã hết
});
test('sau 22:15 Home đã sang ngày mai (coi như 00:00): ai có ca cũng còn trên màn', () => {
  const s = at('00:00');
  assert.deepEqual([s.free, s.away.length, s.off.length], [[], 4, 2]);
  assert.ok(s.away.every(x => /Vào ca lúc/.test(x)));
});
test('mọi nhân viên có đúng một chỗ, giờ nào cũng vậy', () => {
  for (const now of ['00:00', '08:59', '09:00', '12:00', '17:00', '17:10', '20:00', '21:30', '23:59']) {
    const s = at(now, [bk()]);
    const names = [...s.serving, ...s.free, ...[...s.away, ...s.off].map(x => x.split(':')[0])].sort();
    assert.deepEqual(names, employees.map(e => e.name).sort(), now);
  }
});
test('đang làm quá giờ hết ca, hoặc làm ngày nghỉ: vẫn ở với khách, xong mới xuống nhóm xám', () => {
  assert.deepEqual([at('17:10', [bk()]).serving, at('17:10', [bk()]).away], [['Lan'], []]);
  assert.ok(at('17:30', [bk()]).away.includes('Lan: Hết ca lúc 5:00 PM'));
  const off = at('17:10', [bk({ employee_id: 'Hà' })]);
  assert.deepEqual([off.serving, off.off], [['Hà'], ['Trang: Chưa xếp ca']]);
});
test('dòng xám không ghi "Chuẩn bị làm cho", kể cả khi có khách đang chờ người đó', () => {
  const s = at('17:10', [bk({ service_list: [{ service_id: 'gc', name: 'Giữ chỗ' }] })]);
  assert.deepEqual(s.away, ['Lan: Hết ca lúc 5:00 PM']);
});
test('ngày khác: như cũ, chỉ liệt kê người có ca', () => {
  const s = at(null);
  assert.deepEqual([s.free, s.away, s.off], [['Mai', 'Vy', 'Lan', 'Nhung'], [], []]);
});
