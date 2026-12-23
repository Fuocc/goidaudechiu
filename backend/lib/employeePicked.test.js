// "Ai chọn nhân viên" (#52, docs/booking-rules.md › "Who picked the therapist"): lịch nhớ NV do nhân viên / admin chọn
// (employee_picked) để check-in từ Home biết có cần hỏi lại không. Chạy trên Supabase giả trong bộ nhớ.
const test = require('node:test');
const assert = require('node:assert/strict');
const { placeBookings } = require('./bookingEngine');
const { changeBooking, changeStatus, reassignEmployee, restoreBookings } = require('./bookingChange');

const DATE = '2027-03-01';

// Supabase giả: đủ cho các lệnh đọc của booking engine / booking change + booking_guard_write (chỉ phần ghi).
// column = false → database chưa có cột employee_picked (chưa chạy file SQL), báo lỗi như Postgres.
function fakeDb({ bookings = [], column = true, shifts = ['e1', 'e2', 'e3', 'e4'] } = {}) {
  const tables = {
    bookings: bookings.map(b => ({ ...b })),
    employees: [
      { id: 'e1', name: 'Mai', branch_id: 'br1', is_active: true }, { id: 'e2', name: 'Vy', branch_id: 'br1', is_active: true },
      { id: 'e3', name: 'Tí', branch_id: 'br2', is_active: true }, { id: 'e4', name: 'Lan', branch_id: 'br1', is_active: true }
    ],
    services: [{ id: 's1', name: 'Ý dễ chịu', duration_minutes: 60, price: 300000 }],
    branches: [{ id: 'br1', opening_hours: null }, { id: 'br2', opening_hours: null }],
    beds: [{ id: 'g1', branch_id: 'br1', is_active: true }, { id: 'g2', branch_id: 'br1', is_active: true }, { id: 'g3', branch_id: 'br2', is_active: true }],
    employee_schedules: shifts.map(id => ({ employee_id: id, date: DATE, start_time: '09:00', end_time: '22:00', is_day_off: false })),
    settings: []
  };
  const writes = [];
  const from = (name) => {
    let rows = tables[name].map(r => ({ ...r }));
    const q = {
      select: () => q, order: () => q, limit: () => q,
      eq: (k, v) => { rows = rows.filter(r => r[k] === v); return q; },
      neq: (k, v) => { rows = rows.filter(r => r[k] !== v); return q; },
      in: (k, v) => { rows = rows.filter(r => v.includes(r[k])); return q; },
      single: async () => ({ data: rows[0] || null, error: rows[0] ? null : { message: 'not found' } }),
      maybeSingle: async () => ({ data: rows[0] || null, error: null }),
      then: (ok, bad) => Promise.resolve({ data: rows, error: null }).then(ok, bad)
    };
    return q;
  };
  const rpc = async (_fn, { p }) => {
    const sets = [...(p.inserts || []), ...(p.updates || []).map(u => u.set)];
    if (!column && sets.some(s => 'employee_picked' in s)) {
      return { data: null, error: { code: '42703', message: 'column "employee_picked" does not exist' } };
    }
    writes.push(p);
    const ids = [];
    for (const r of p.inserts || []) {
      const id = `new${tables.bookings.length}`;
      tables.bookings.push({ id, status: 'confirmed', ...(column ? { employee_picked: false } : {}), ...r });
      ids.push(id);
    }
    for (const u of p.updates || []) {
      Object.assign(tables.bookings.find(b => b.id === u.id), u.set);
      ids.push(u.id);
    }
    return { data: { ok: true, ids }, error: null };
  };
  return { from, rpc, writes, row: (id) => tables.bookings.find(b => b.id === id), all: () => tables.bookings };
}

const bk = (o = {}) => ({
  id: 'b1', branch_id: 'br1', booking_date: DATE, start_time: '15:00', end_time: '16:00', status: 'confirmed', service_id: 's1',
  employee_id: 'e1', employee_picked: false, bed_id: 'g1', customer_id: null, temporary_name: 'TEST', num_guests: 1,
  group_booking_id: null, notes: null, internal_note: null, total_price: 300000, ...o
});
const create = (db, items) => placeBookings(db, {
  source: 'staff', branchId: 'br1', date: DATE, items: items.map((it, ref) => ({ ref, start: '15:00', end: '16:00', autoEmployee: true, ...it })),
  build: (as) => ({ inserts: as.map(({ employee_id, bed_id, employee_picked }) => ({ employee_id, bed_id, employee_picked })) })
});
const change = (db, c, o = {}) => changeBooking(db, { source: 'staff', bookingId: 'b1', change: c, ...o });

test('tạo lịch: NV được chọn → ghi nhận "đã chọn"; khách đi cùng được tự xếp → không', async () => {
  const db = fakeDb();
  const r = await create(db, [{ employeeId: 'e2', employeePicked: true }, {}]);
  assert.equal(r.ok, true);
  assert.deepEqual(db.all().map(b => [b.employee_id, b.employee_picked]), [['e2', true], ['e1', false]]);
});

test('database chưa có cột employee_picked → vẫn lưu lịch như trước, chỉ không ghi "đã chọn"', async () => {
  const db = fakeDb({ column: false });
  const r = await create(db, [{ employeeId: 'e2', employeePicked: true }]);
  assert.equal(r.ok, true);
  assert.equal(db.all()[0].employee_id, 'e2');
  assert.equal('employee_picked' in db.all()[0], false);
});

test('sửa lịch: đổi sang NV khác → "đã chọn"; bỏ NV → không; dời giờ → giữ nguyên ghi nhận cũ', async () => {
  let db = fakeDb({ bookings: [bk()] });
  assert.equal((await change(db, { employee_id: 'e2' })).ok, true);
  assert.deepEqual([db.row('b1').employee_id, db.row('b1').employee_picked], ['e2', true]);

  db = fakeDb({ bookings: [bk({ employee_picked: true })] });
  await change(db, { employee_id: null });
  assert.deepEqual([db.row('b1').employee_id, db.row('b1').employee_picked], [null, false]);

  for (const picked of [true, false]) {
    db = fakeDb({ bookings: [bk({ employee_picked: picked })] });
    await change(db, { employee_id: 'e1', start_time: '17:00' });
    assert.deepEqual([db.row('b1').start_time, db.row('b1').employee_picked], ['17:00', picked]);
  }
});

test('đổi chi nhánh: tự xếp người khác → không còn "đã chọn"; chọn luôn NV ở chi nhánh mới → "đã chọn"', async () => {
  let db = fakeDb({ bookings: [bk({ employee_picked: true })] });
  assert.equal((await change(db, { branch_id: 'br2' })).ok, true);
  assert.deepEqual([db.row('b1').employee_id, db.row('b1').employee_picked], ['e3', false]);

  db = fakeDb({ bookings: [bk()] });
  await change(db, { branch_id: 'br2', employee_id: 'e3' });
  assert.deepEqual([db.row('b1').employee_id, db.row('b1').employee_picked], ['e3', true]);
});

test('khôi phục lịch đã hủy → giữ ghi nhận cũ', async () => {
  const db = fakeDb({ bookings: [bk({ status: 'cancelled', employee_picked: true })] });
  assert.equal((await changeStatus(db, { source: 'staff', bookingId: 'b1', status: 'confirmed' })).ok, true);
  assert.equal(db.row('b1').employee_picked, true);
});

test('hoàn tác lần đổi NV → trả lại cả NV lẫn ghi nhận cũ', async () => {
  const snapshot = bk({ employee_id: 'e1', employee_picked: false });
  const db = fakeDb({ bookings: [bk({ employee_id: 'e2', employee_picked: true })] });
  await restoreBookings(db, { rows: [{ current: { ...db.row('b1') }, snapshot }] });
  assert.deepEqual([db.row('b1').employee_id, db.row('b1').employee_picked], ['e1', false]);
});

test('dồn lịch: người nhận được nêu tên và rảnh → "đã chọn"; người đó bận hoặc không nêu tên → tự xếp, không "đã chọn"', async () => {
  const move = (db, toEmployeeId) => reassignEmployee(db, { source: 'ai', fromEmployeeId: 'e1', toEmployeeId, date: DATE });
  let db = fakeDb({ bookings: [bk()] });
  await move(db, 'e2');
  assert.deepEqual([db.row('b1').employee_id, db.row('b1').employee_picked], ['e2', true]);

  db = fakeDb({ bookings: [bk(), bk({ id: 'b2', employee_id: 'e2', bed_id: 'g2' })] });
  await move(db, 'e2');
  assert.deepEqual([db.row('b1').employee_id, db.row('b1').employee_picked], ['e4', false]);

  db = fakeDb({ bookings: [bk({ employee_picked: true })] });
  await move(db, null);
  assert.deepEqual([db.row('b1').employee_id, db.row('b1').employee_picked], ['e2', false]);
});

// checkInBooking tự lấy supabaseClient → đặt Supabase giả vào require.cache trước khi gọi
async function checkIn(db, opts) {
  const path = require.resolve('../supabaseClient');
  const before = require.cache[path];
  require.cache[path] = { id: path, filename: path, loaded: true, exports: db };
  try {
    return await require('./checkIn').checkInBooking('b1', () => { }, { override: true, ...opts });
  } finally {
    if (before) require.cache[path] = before; else delete require.cache[path];
  }
}

test('check-in: chọn NV (kể cả bấm lại đúng người đang xếp) → "đã chọn"; đóng không chọn → giữ NV và ghi nhận cũ', async () => {
  for (const employeeId of ['e1', 'e2']) {
    const db = fakeDb({ bookings: [bk()] });
    assert.equal((await checkIn(db, { employeeId })).success, true);
    assert.deepEqual([db.row('b1').status, db.row('b1').employee_id, db.row('b1').employee_picked], ['arrived', employeeId, true]);
  }
  for (const picked of [true, false]) {
    const db = fakeDb({ bookings: [bk({ employee_picked: picked })] });
    await checkIn(db);
    assert.deepEqual([db.row('b1').status, db.row('b1').employee_id, db.row('b1').employee_picked], ['arrived', 'e1', picked]);
  }
});

test('check-in Cả nhóm: chỉ khách được chạm được ghi nhận "đã chọn"', async () => {
  const db = fakeDb({ bookings: [bk({ group_booking_id: 'g' }), bk({ id: 'b2', group_booking_id: 'g', employee_id: 'e2', bed_id: 'g2' })] });
  assert.equal((await checkIn(db, { scope: 'group', employeeId: 'e4' })).success, true);
  assert.deepEqual(db.all().map(b => [b.employee_id, b.employee_picked]), [['e4', true], ['e2', false]]);
});

test('sửa lịch kèm employee_picked rõ ràng: "Hoàn tác" trên điện thoại (false) không biến người tự xếp thành "đã chọn"', async () => {
  const db = fakeDb({ bookings: [bk({ employee_id: 'e2', employee_picked: true })] });
  await change(db, { employee_id: 'e1', employee_picked: false });
  assert.deepEqual([db.row('b1').employee_id, db.row('b1').employee_picked], ['e1', false]);
});

test('Chat nêu đúng tên người đang được xếp (không đổi gì khác) → "đã chọn"; chưa có cột thì vẫn lưu', async () => {
  let db = fakeDb({ bookings: [bk()] });
  assert.equal((await change(db, { employee_id: 'e1', employee_picked: true })).ok, true);
  assert.equal(db.row('b1').employee_picked, true);

  const { employee_picked: _none, ...old } = bk();
  db = fakeDb({ bookings: [old], column: false });
  assert.equal((await change(db, { employee_id: 'e1', employee_picked: true, notes: 'x' })).ok, true);
  assert.deepEqual([db.row('b1').notes, 'employee_picked' in db.row('b1')], ['x', false]);
});

test('dấu vân tay hoàn tác không tính employee_picked → thêm cột không làm hỏng nút Hoàn tác đã phát ra', () => {
  const path = require.resolve('../supabaseClient');
  require.cache[path] ||= { id: path, filename: path, loaded: true, exports: {} };
  const { fingerprintRow } = require('./undoToken');
  const { employee_picked: _none, ...old } = bk();
  assert.equal(fingerprintRow(old), fingerprintRow(bk({ employee_picked: false })));
  assert.notEqual(fingerprintRow(old), fingerprintRow({ ...old, employee_id: 'e2' }));
});
