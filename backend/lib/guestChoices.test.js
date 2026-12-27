// Dịch vụ + nhân viên riêng của từng khách, và lưu thẳng "Đã tới" (#55). docs/booking-rules.md › "New booking, one choice per guest"
const test = require('node:test');
const assert = require('node:assert/strict');
const { planGuestChoices, namedFirst, arrivedProblem } = require('./guestChoices');

const catalog = [
  { id: 'gc', name: 'Giữ chỗ', duration_minutes: 75, price: 0 },
  { id: 'a', name: 'Ý dễ chịu', duration_minutes: 60, price: 199000 },
  { id: 'b', name: 'Massage cổ vai gáy', duration_minutes: 45, price: 150000 }
];
const employees = [
  { id: 'vy', branch_id: 'br1', is_active: true }, { id: 'mai', branch_id: 'br1', is_active: true },
  { id: 'cu', branch_id: 'br1', is_active: false }, { id: 'xa', branch_id: 'br2', is_active: true }
];
const plan = (o) => planGuestChoices({ guests: [{}, {}], catalog, employees, branchId: 'br1', ...o });

test('dịch vụ khác nhau → thời lượng và giá của từng khách', () => {
  const { guests } = plan({ services: [['a'], ['b', 'a']] });
  assert.deepEqual(guests.map(g => [g.services.rows.map(r => r.service_id), g.services.duration, g.services.price]), [[['a'], 60, 199000], [['b', 'a'], 105, 349000]]);
});
test('danh sách ngắn hơn số khách → khách thiếu không có lựa chọn riêng', () => {
  const { guests } = plan({ services: [['a']], staff: ['vy'] });
  assert.equal(guests[1].services, null);
  assert.deepEqual(guests.map(g => g.employeeId), ['vy', null]);
});
test('không gửi gì → không khách nào có lựa chọn riêng', () => {
  assert.deepEqual(plan({}).guests, [{ services: null, employeeId: null }, { services: null, employeeId: null }]);
});
test('nhân viên để trống ở giữa vẫn đúng thứ tự khách', () => {
  assert.deepEqual(plan({ staff: [null, 'vy'] }).guests.map(g => g.employeeId), [null, 'vy']);
  assert.deepEqual(plan({ staff: ['', 'vy'] }).guests.map(g => g.employeeId), [null, 'vy']);
});
test('chỉ "Giữ chỗ" thì giữ; kèm dịch vụ thật thì bỏ', () => {
  const { guests } = plan({ services: [['gc'], ['gc', 'b']] });
  assert.deepEqual(guests.map(g => g.services.rows.map(r => r.service_id)), [['gc'], ['b']]);
});
test('khách đã có lịch: dịch vụ cũ giữ giá và thời lượng lúc chọn', () => {
  const had = { service_id: 'a', total_price: 100000, start_time: '10:00', end_time: '10:50', booking_services: [{ position: 0, service_id: 'a', price: 100000, duration_minutes: 50 }] };
  const { guests } = plan({ guests: [had, {}], services: [['a', 'b'], ['a']] });
  assert.deepEqual(guests.map(g => [g.services.duration, g.services.price]), [[95, 250000], [60, 199000]]);
});
test('sai dữ liệu → từ chối bằng tiếng Việt', () => {
  for (const o of [
    { services: [['a'], ['a'], ['a']] }, { staff: ['vy', 'mai', 'vy'] }, // nhiều hơn số khách
    { services: 'a' }, { staff: 'vy' }, { staff: { 0: 'vy' } }, { services: [['a'], 'b'] }, { staff: [{ id: 'vy' }] }, { services: [[1]] },
    { services: [[]] }, { services: [['zzz']] }, { staff: ['zzz'] }, { staff: ['cu'] }, { staff: ['xa'] }
  ]) {
    const r = plan(o);
    assert.equal(typeof r.refused, 'string', JSON.stringify(o));
    assert.equal(r.guests, undefined);
  }
});

test('xếp người được chọn tên trước, còn lại giữ thứ tự', () => {
  const items = [{ ref: 0 }, { ref: 1, employeeId: 'vy' }, { ref: 2 }, { ref: 3, employeeId: 'mai' }];
  assert.deepEqual(namedFirst(items).map(i => i.ref), [1, 3, 0, 2]);
  assert.deepEqual(items.map(i => i.ref), [0, 1, 2, 3], 'không đổi danh sách gốc');
});

test('"Đã tới": hôm nay, không muộn hơn mốc sắp tới, có dịch vụ thật và nhân viên', () => {
  const now = new Date('2026-12-26T07:43:00Z'); // 14:43 giờ Việt Nam
  const ok = { date: '2026-12-26', start: '14:45', services: planGuestChoices({ guests: [{}], services: [['a']], catalog, employees }).guests[0].services, catalog, employeeId: 'vy', now };
  assert.equal(arrivedProblem(ok), null);
  assert.equal(arrivedProblem({ ...ok, start: '14:50:00' }), null, 'đồng hồ điện thoại nhanh hơn vài phút');
  assert.equal(arrivedProblem({ ...ok, start: '09:00' }), null, 'đến từ sớm');
  const hold = planGuestChoices({ guests: [{}], services: [['gc']], catalog, employees }).guests[0].services;
  for (const bad of [{ start: '14:55' }, { date: '2026-12-27' }, { date: '2026-12-25' }, { employeeId: null }, { services: hold }, { services: null }]) {
    assert.equal(typeof arrivedProblem({ ...ok, ...bad }), 'string', JSON.stringify(bad));
  }
  assert.equal(arrivedProblem({ ...ok, date: '2026-12-27', start: '00:00', now: new Date('2026-12-26T17:02:00Z') }), null, 'ngày theo giờ Việt Nam');
});
