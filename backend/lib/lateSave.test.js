// Lưu ghi chú / tên trên điện thoại gửi kèm giá trị lúc bắt đầu gõ (seen): lệnh lưu tới trễ không đè bản mới hơn.
const test = require('node:test');
const assert = require('node:assert/strict');
const { fakeDb } = require('./testing/fakeDb');
const { changeBooking, staffChange } = require('./bookingChange');

const DATE = '2027-03-01';
const bk = (id, o = {}) => ({
  id, branch_id: 'br1', booking_date: DATE, start_time: '15:00', end_time: '16:00', status: 'confirmed', service_id: 's1', employee_id: null,
  employee_picked: false, bed_id: null, customer_id: 'c1', temporary_name: null, num_guests: 2, group_booking_id: 'g', notes: 'cũ', internal_note: null, total_price: 300000, ...o
});
const setup = (o) => fakeDb({
  date: DATE, bookings: [bk('b1'), bk('b2', { notes: null, temporary_name: 'Bé Na', customer_id: null })],
  customers: [{ id: 'c1', name: 'Chị Hoa', phone: '0913', email: 'h@x.vn', habits: 'nước ấm' }, { id: 'c2', name: 'Chị Lan', phone: '0988', email: null, habits: null }], ...o
});
const save = (db, body) => {
  const { change, seen, wholeProfile, error } = staffChange(body);
  assert.equal(error, undefined);
  return changeBooking(db, { source: 'staff', bookingId: 'b1', scope: body.scope, change, wholeProfile, seen });
};
const b1 = { id: 'b1', notes: 'cũ' }, b2 = { id: 'b2', notes: '' };

test('ghi chú còn như lúc bắt đầu gõ → lưu; đã có bản mới hơn → từ chối FIELD_CHANGED, không ghi gì', async () => {
  const ok = setup();
  assert.equal((await save(ok, { notes: 'mới', seen: [b1], scope: 'booking' })).ok, true);
  assert.equal(ok.row('b1').notes, 'mới');

  const late = setup();
  late.row('b1').notes = 'mới hơn';
  const r = await save(late, { notes: 'tới trễ', seen: [b1], scope: 'booking' });
  assert.deepEqual([r.ok, r.status, r.code], [false, 409, 'FIELD_CHANGED']);
  assert.equal(late.row('b1').notes, 'mới hơn');
  assert.equal(late.writes.length, 0);
});

test('so lại ngay trước khi ghi: bản mới hơn được lưu trong lúc máy chủ đang đọc dữ liệu cũng không bị đè', async () => {
  const db = setup();
  const from = db.from;
  db.from = (name) => { if (name === 'branches') db.row('b1').notes = 'xen giữa'; return from(name); };
  assert.equal((await save(db, { notes: 'tới trễ', seen: [b1], scope: 'booking' })).code, 'FIELD_CHANGED');
  assert.equal(db.row('b1').notes, 'xen giữa');
});

test('cả nhóm: một khách đã có ghi chú mới → không khách nào bị đè; trống "" và null là một', async () => {
  const db = setup();
  assert.equal((await save(db, { notes: 'chung', seen: [b1, b2], scope: 'group' })).ok, true);
  const late = setup();
  late.row('b2').notes = 'dị ứng';
  assert.equal((await save(late, { notes: 'chung', seen: [b1, b2], scope: 'group' })).code, 'FIELD_CHANGED');
  assert.deepEqual(late.all().map(b => b.notes), ['cũ', 'dị ứng']);
});

test('tên: lịch đã gắn khách khác, hoặc hồ sơ đã đổi tên → từ chối, không đổi hồ sơ ai', async () => {
  const body = { customer_id: 'c1', temporary_name: null, customer_update: { name: 'Hoa Mai' }, scope: 'group', seen: [{ id: 'b1', customer_id: 'c1', temporary_name: '', customer_name: 'Chị Hoa' }] };
  const other = setup();
  other.row('b1').customer_id = 'c2';
  assert.equal((await save(other, body)).code, 'FIELD_CHANGED');
  const renamed = setup();
  renamed.customer('c1').name = 'Hoa Lê';
  assert.equal((await save(renamed, body)).code, 'FIELD_CHANGED');
  assert.deepEqual([other.customer('c1').name, other.customer('c2').name, renamed.customer('c1').name], ['Chị Hoa', 'Chị Lan', 'Hoa Lê']);
});

test('app bản cũ đổi tên hồ sơ → tên riêng của lịch, hồ sơ không đổi ô nào (chủ 30/12)', async () => {
  const db = setup();
  Object.assign(db.customer('c1'), { phone: '0999', habits: 'mới' });
  assert.equal((await save(db, { customer_id: 'c1', temporary_name: null, customer_update: { name: 'Hoa Mai' }, scope: 'group' })).ok, true);
  assert.deepEqual(db.customer('c1'), { id: 'c1', name: 'Chị Hoa', phone: '0999', email: 'h@x.vn', habits: 'mới' });
  assert.deepEqual(db.all().map(b => [b.customer_id, b.temporary_name]), [['c1', 'Hoa Mai'], ['c1', 'Hoa Mai']]);
});

test('app bản cũ đổi tên lần nữa, và "Hoàn tác" của nó: không bị từ chối nhầm; về tên hồ sơ thì bỏ tên riêng', async () => {
  const db = setup();
  const rename = (name, from) => save(db, { customer_id: 'c1', temporary_name: null, customer_update: { name, only: ['name'] }, scope: 'booking', seen: [{ id: 'b1', customer_id: 'c1', temporary_name: '', customer_name: from }] });
  assert.equal((await rename('Hoa Mai', 'Chị Hoa')).ok, true);
  assert.equal((await rename('Hoa Mai Lan', 'Hoa Mai')).ok, true); // app cũ tưởng "Hoa Mai" nằm trong hồ sơ
  assert.deepEqual([db.row('b1').customer_id, db.row('b1').temporary_name], ['c1', 'Hoa Mai Lan']);
  assert.equal((await rename('Muộn', 'Hoa Mai')).code, 'FIELD_CHANGED');
  assert.equal((await rename('Chị Hoa', 'Hoa Mai Lan')).ok, true);
  assert.equal(db.row('b1').temporary_name, null);
  assert.equal(db.customer('c1').name, 'Chị Hoa');
});

test('app mới gửi thẳng temporary_name: vẫn gắn khách, trùng tên hồ sơ → bỏ tên riêng', async () => {
  const db = setup();
  assert.equal((await save(db, { customer_id: 'c1', temporary_name: 'Hoa Mai', scope: 'booking' })).ok, true);
  assert.deepEqual([db.row('b1').customer_id, db.row('b1').temporary_name, db.row('b2').temporary_name], ['c1', 'Hoa Mai', 'Bé Na']);
  assert.equal((await save(db, { customer_id: 'c1', temporary_name: ' Chị  Hoa ', scope: 'booking' })).ok, true);
  assert.equal(db.row('b1').temporary_name, null);
  assert.equal(db.customer('c1').name, 'Chị Hoa');
});

test('màn máy tính vẫn gửi đủ hồ sơ: xóa email / thói quen được như trước', async () => {
  const db = setup();
  assert.equal((await save(db, { customer_id: 'c1', customer_update: { name: 'Chị Hoa', phone: '0913', email: '', habits: '' }, scope: 'group' })).ok, true);
  assert.deepEqual([db.customer('c1').email || null, db.customer('c1').habits || null], [null, null]);
});

test('không gửi seen (máy tính, Chat, app bản cũ) → như trước; seen sai dạng → 400', async () => {
  const db = setup();
  db.row('b1').notes = 'mới hơn';
  assert.equal((await save(db, { notes: 'x', scope: 'booking' })).ok, true);
  for (const seen of ['x', {}, [null], [{ notes: 'x' }], Array(51).fill(b1)]) assert.match(staffChange({ notes: 'x', seen }).error, /seen/);
});

test('cả nhóm: khách vừa vào nhóm (chưa có trong seen) → từ chối, không đè ghi chú của khách đó; khách ở ngày khác thì không cản', async () => {
  const db = setup();
  db.all().push(bk('b3', { notes: 'có thai' }));
  assert.equal((await save(db, { notes: 'chung', seen: [b1, b2], scope: 'group' })).code, 'FIELD_CHANGED');
  assert.equal(db.row('b3').notes, 'có thai');
  assert.equal((await save(db, { notes: 'riêng b1', seen: [b1], scope: 'booking' })).ok, true);
  const away = setup();
  away.all().push(bk('b3', { booking_date: '2027-03-02' }), bk('b4', { status: 'cancelled' }));
  assert.equal((await save(away, { notes: 'chung', seen: [b1, b2], scope: 'group' })).ok, true);
});

test('đổi giờ không kèm nhân viên → giữ người đang xếp (máy khác vừa đổi), không đòi gửi, không ghi lại người cũ', async () => {
  const time = { service_id: 's1', branch_id: 'br1', booking_date: DATE, start_time: '16:00', end_time: '17:00' };
  const { change, error } = staffChange(time);
  assert.equal(error, undefined);
  assert.equal('employee_id' in change, false);
  assert.equal(staffChange({ ...time, employee_id: '' }).change.employee_id, null, 'gửi trống = chưa xếp nhân viên');
  assert.match(staffChange({ employee_id: 'e1' }).error, /are required/);

  const db = setup({ bookings: [bk('b1', { employee_id: 'e2', group_booking_id: null })] });
  const r = await changeBooking(db, { source: 'staff', bookingId: 'b1', change, confirm: true });
  assert.equal(r.ok, true);
  assert.deepEqual([db.row('b1').start_time.slice(0, 5), db.row('b1').employee_id, db.row('b1').employee_picked], ['16:00', 'e2', false]);
  assert.equal(r.before.employee_id, 'e2');
});

test('customer_update.only: chỉ ghi các ô được nêu, phần gửi kèm (cho máy chủ cũ) bỏ qua; tên ô lạ thì từ chối', async () => {
  const cu = { name: 'Hoa Mai', phone: 'số cũ trên màn', email: '', habits: null, only: ['name'] };
  assert.deepEqual(staffChange({ customer_id: 'c1', customer_update: cu }).change.customer_update, { name: 'Hoa Mai' });
  const db = setup();
  assert.equal((await save(db, { customer_id: 'c1', temporary_name: null, customer_update: cu, scope: 'group' })).ok, true);
  const { name, phone, email, habits } = db.customer('c1');
  assert.deepEqual({ name, phone, email, habits }, { name: 'Chị Hoa', phone: '0913', email: 'h@x.vn', habits: 'nước ấm' });
  for (const only of [[], 'name', ['role'], ['name', 'id'], ['__proto__'], [null], {}, null]) {
    assert.match(staffChange({ customer_id: 'c1', customer_update: { ...cu, only } }).error || '', /only/, JSON.stringify(only));
  }
  // có kèm ô đặt lịch cũng vậy; không có only thì như trước
  assert.deepEqual(staffChange({ service_id: 's1', branch_id: 'br1', start_time: '15:00', customer_update: cu }).change.customer_update, { name: 'Hoa Mai' });
  assert.deepEqual(staffChange({ customer_update: { name: 'A', phone: '1' } }).change.customer_update, { name: 'A', phone: '1' });
});

test('tên riêng: dọn khoảng trắng thừa, kể cả lịch không gắn khách; tên đang lưu gửi lại thì để yên', async () => {
  const db = setup();
  assert.equal((await save(db, { customer_id: 'c1', temporary_name: ' Bạn  chị   Hoa ', scope: 'booking' })).ok, true);
  assert.equal(db.row('b1').temporary_name, 'Bạn chị Hoa');
  assert.equal((await save(db, { customer_id: null, temporary_name: 'Bé   Na', scope: 'booking' })).ok, true);
  assert.equal(db.row('b1').temporary_name, 'Bé Na');
  db.row('b1').temporary_name = 'Cũ  sẵn';
  assert.equal((await save(db, { customer_id: null, temporary_name: 'Cũ  sẵn', notes: 'x', scope: 'booking' })).ok, true);
  assert.equal(db.row('b1').temporary_name, 'Cũ  sẵn');
});

test('màn máy tính bản cũ gắn khách khác mà gửi kèm hồ sơ khách trước: bỏ SĐT / email / thói quen; có only hoặc cùng khách thì vẫn lưu', async () => {
  const cu = { name: 'Chị Lan', phone: '0988', email: 'h@x.vn', habits: 'nước ấm' };
  const old = setup(), lan = { ...old.customer('c2') };
  assert.equal((await save(old, { customer_id: 'c2', temporary_name: null, customer_update: cu, scope: 'booking' })).ok, true);
  assert.deepEqual([old.row('b1').customer_id, old.row('b1').temporary_name], ['c2', null]);
  assert.deepEqual(old.customer('c2'), lan);
  const now = setup();
  assert.equal((await save(now, { customer_id: 'c2', customer_update: { ...cu, phone: '0977', only: ['phone'] }, scope: 'group' })).ok, true);
  assert.deepEqual([now.customer('c2').phone, now.customer('c2').habits], ['0977', null]);
  const same = setup();
  assert.equal((await save(same, { customer_id: 'c1', customer_update: { name: 'Chị Hoa', phone: '0977', email: 'h@x.vn', habits: 'nước ấm' }, scope: 'group' })).ok, true);
  assert.equal(same.customer('c1').phone, '0977');
});
