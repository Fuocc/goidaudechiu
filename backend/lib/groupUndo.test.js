// "Hoàn tác" sau khi lưu cho cả nhóm: khách nào về đúng như của khách đó (docs/booking-rules.md). Supabase giả trong bộ nhớ.
const test = require('node:test');
const assert = require('node:assert/strict');
const { fakeDb } = require('./testing/fakeDb');
const { changeBooking, staffChange, restoreBookings, restoreCustomer } = require('./bookingChange');

process.env.UNDO_SIGNING_SECRET ||= 'test';
const DATE = '2027-03-01';
const bk = (id, o = {}) => ({
  id, branch_id: 'br1', booking_date: DATE, start_time: '15:00', end_time: '16:00', status: 'confirmed', service_id: 's1',
  employee_id: { b1: 'e1', b2: 'e2', b3: 'e4' }[id], employee_picked: false, bed_id: null, customer_id: 'c1', temporary_name: null, num_guests: 3,
  group_booking_id: 'g', notes: null, internal_note: null, total_price: 300000, ...o
});
const group = () => fakeDb({
  date: DATE,
  customers: [{ id: 'c1', name: 'Chị Hoa', phone: '0913', email: null, habits: null }],
  bookings: [bk('b1', { notes: 'của Hoa' }), bk('b2', { notes: 'dị ứng', temporary_name: 'Bé Na', customer_id: null, start_time: '15:30', end_time: '17:15' }), bk('b3')]
});

async function run(db, body, then = () => { }) {
  const paths = ['../supabaseClient', './undoToken'].map(p => require.resolve(p));
  const before = paths.map(p => require.cache[p]);
  require.cache[paths[0]] = { id: paths[0], filename: paths[0], loaded: true, exports: db };
  delete require.cache[paths[1]];
  try {
    const T = require('./undoToken');
    const { change } = staffChange(body);
    const result = await changeBooking(db, { source: 'staff', bookingId: 'b1', scope: body.scope, change, confirm: true });
    assert.equal(result.ok, true, JSON.stringify(result));
    const signed = await T.groupSaveUndo(result, change, 'u1');
    if (!signed) return { signed };
    const action = JSON.parse(JSON.stringify(signed)); // đi một vòng qua dashboard
    assert.deepEqual(T.verifyUndoAction(action, 'u1'), { ok: true });
    then(db, action, T);
    const { rows, skipped } = T.pickRestorable(action, new Map(db.all().map(b => [b.id, { ...b }])));
    const customer = await restoreCustomer(db, action.customer);
    const { failedIds, clashes } = await restoreBookings(db, { rows });
    return { signed: action, skipped: [...skipped, ...failedIds], customer, clashes };
  } finally {
    paths.forEach((p, i) => { if (before[i]) require.cache[p] = before[i]; else delete require.cache[p]; });
  }
}
const col = (db, k) => db.all().map(b => b[k]);
const slot = { service_id: 's1', branch_id: 'br1', employee_id: 'e1', booking_date: DATE };

test('ghi chú cả nhóm → hoàn tác trả ghi chú riêng của từng khách', async () => {
  const db = group();
  const { skipped } = await run(db, { notes: 'chung', scope: 'group' }, () => assert.deepEqual(col(db, 'notes'), ['chung', 'chung', 'chung']));
  assert.deepEqual(col(db, 'notes'), ['của Hoa', 'dị ứng', null]);
  assert.deepEqual(skipped, []);
});

test('ghi chú của một khách đã sửa sau đó → bỏ qua khách đó; chỉ đổi giờ sau đó thì ghi chú vẫn hoàn tác, giờ mới giữ nguyên', async () => {
  const db = group();
  const { skipped } = await run(db, { notes: 'chung', scope: 'group' }, () => {
    db.row('b2').notes = 'mới hơn';
    Object.assign(db.row('b3'), { start_time: '18:00', end_time: '19:00', status: 'arrived' });
  });
  assert.deepEqual(col(db, 'notes'), ['của Hoa', 'mới hơn', null]);
  assert.deepEqual(skipped, ['b2']);
  assert.deepEqual([db.row('b3').start_time, db.row('b3').status], ['18:00', 'arrived']);
});

test('đổi giờ cả nhóm → hoàn tác trả giờ riêng của từng khách; khách đã tới sau đó thì giữ nguyên', async () => {
  const db = group();
  await run(db, { ...slot, start_time: '19:00', end_time: '20:00', scope: 'group' }, () => assert.deepEqual(col(db, 'start_time'), ['19:00', '19:00', '19:00']));
  assert.deepEqual(col(db, 'start_time'), ['15:00', '15:30', '15:00']);
  assert.deepEqual(col(db, 'end_time'), ['16:00', '17:15', '16:00']);
  assert.deepEqual(col(db, 'employee_id'), ['e1', 'e2', 'e4']);

  const later = group();
  const { skipped } = await run(later, { ...slot, start_time: '19:00', end_time: '20:00', scope: 'group' }, () => { later.row('b3').status = 'arrived'; });
  assert.deepEqual(col(later, 'start_time'), ['15:00', '15:30', '19:00']);
  assert.deepEqual(skipped, ['b3']);
});

test('chọn khách đặt khác cho cả nhóm → hoàn tác trả lại tên riêng của từng khách', async () => {
  const db = group();
  await run(db, { customer_id: null, temporary_name: 'Khách lạ', scope: 'group' }, () => assert.deepEqual(col(db, 'temporary_name'), ['Khách lạ', 'Khách lạ', 'Khách lạ']));
  assert.deepEqual(col(db, 'temporary_name'), [null, 'Bé Na', null]);
  assert.deepEqual(col(db, 'customer_id'), ['c1', null, 'c1']);
});

test('đổi tên khách đặt của nhóm → hoàn tác trả tên cũ trong hồ sơ, phần khác của hồ sơ giữ nguyên', async () => {
  const body = { customer_id: 'c1', temporary_name: null, customer_update: { name: 'Hoa Mai', phone: '0913', email: '', habits: '' }, scope: 'group' };
  const db = group();
  const r = await run(db, body, () => { assert.equal(db.customer('c1').name, 'Hoa Mai'); db.customer('c1').habits = 'nước ấm'; });
  assert.deepEqual([db.customer('c1').name, db.customer('c1').habits, r.customer], ['Chị Hoa', 'nước ấm', 'restored']);
  assert.deepEqual(col(db, 'temporary_name'), [null, 'Bé Na', null]);

  const later = group();
  const r2 = await run(later, body, () => { later.customer('c1').name = 'Tên mới nữa'; });
  assert.deepEqual([later.customer('c1').name, r2.customer], ['Tên mới nữa', 'changed']);
});

test('chữ ký gồm cả ô được hoàn tác và hồ sơ khách: sửa thì bị từ chối', async () => {
  const db = group();
  await run(db, { notes: 'x', scope: 'group' }, (_db, action, T) => {
    assert.equal(T.verifyUndoAction({ ...action, fields: ['status'] }, 'u1').ok, false);
    assert.equal(T.verifyUndoAction({ ...action, customer: { id: 'c1', before: { name: 'x' }, after: {} } }, 'u1').ok, false);
    assert.deepEqual(Object.keys(action.snapshot[0]).sort(), ['id', 'notes']); // chỉ gửi phần cần, không gửi ghi chú nội bộ
  });
});

test('lưu chỉ một khách, hoặc không khách nào khác đổi → không có undo của nhóm', async () => {
  assert.equal((await run(group(), { notes: 'x', scope: 'booking' })).signed, undefined);
  assert.equal((await run(group(), { ...slot, employee_id: 'e4', start_time: '15:00', end_time: '16:00', scope: 'group' })).signed, undefined);
});

test('hoàn tác giờ mà giờ cũ đã có lịch khác → vẫn về giờ cũ, kèm nhân viên nào trùng với ai, lúc nào', async () => {
  const db = group();
  const { clashes, skipped } = await run(db, { ...slot, start_time: '19:00', end_time: '20:00', scope: 'group' }, () => {
    db.all().push(bk('x9', { group_booking_id: null, employee_id: 'e2', customer_id: null, temporary_name: 'Anh Tú', start_time: '16:00', end_time: '17:00' }));
  });
  assert.deepEqual(col(db, 'start_time').slice(0, 3), ['15:00', '15:30', '15:00']);
  assert.deepEqual(skipped, []);
  assert.deepEqual(clashes, [{ booking_id: 'b2', employee_name: 'Vy', customer_name: 'Anh Tú', start_time: '16:00', end_time: '17:00' }]);
});

test('hoàn tác không trùng ai, hoặc chỉ hoàn tác ghi chú → không báo trùng', async () => {
  assert.deepEqual((await run(group(), { ...slot, start_time: '19:00', end_time: '20:00', scope: 'group' })).clashes, []);
  assert.deepEqual((await run(group(), { notes: 'x', scope: 'group' })).clashes, []);
});
