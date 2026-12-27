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
  const { change, seen, error } = staffChange(body);
  assert.equal(error, undefined);
  return changeBooking(db, { source: 'staff', bookingId: 'b1', scope: body.scope, change, seen });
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

test('đổi tên chỉ gửi tên → SĐT, email, thói quen của hồ sơ giữ bản đang lưu', async () => {
  const db = setup();
  Object.assign(db.customer('c1'), { phone: '0999', habits: 'mới' });
  assert.equal((await save(db, { customer_id: 'c1', temporary_name: null, customer_update: { name: 'Hoa Mai' }, scope: 'group' })).ok, true);
  assert.deepEqual(db.customer('c1'), { id: 'c1', name: 'Hoa Mai', phone: '0999', email: 'h@x.vn', habits: 'mới' });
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
