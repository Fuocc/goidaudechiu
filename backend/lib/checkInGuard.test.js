// Chỉ check-in khách còn đang chờ (docs/booking-rules.md › "Check-in only from waiting"). Chạy trên Supabase giả trong bộ nhớ.
const test = require('node:test');
const assert = require('node:assert/strict');
const { fakeDb } = require('./testing/fakeDb');

const DATE = '2027-03-01';
const bk = (o = {}) => ({
  id: 'b1', branch_id: 'br1', booking_date: DATE, start_time: '15:00', end_time: '16:00', status: 'confirmed', service_id: 's1',
  employee_id: 'e1', employee_picked: false, bed_id: 'g1', customer_id: null, temporary_name: 'TEST', num_guests: 1,
  group_booking_id: null, notes: null, internal_note: null, total_price: 300000, ...o
});
const inGroup = (id, status, o = {}) => bk({ id, status, group_booking_id: 'g', employee_id: { b1: 'e1', b2: 'e2', b3: 'e4' }[id], bed_id: null, ...o });
const setup = (bookings, o = {}) => fakeDb({ date: DATE, bookings, ...o });

async function checkIn(db, opts = {}, sent = []) {
  const path = require.resolve('../supabaseClient');
  const before = require.cache[path];
  require.cache[path] = { id: path, filename: path, loaded: true, exports: db };
  try {
    return await require('./checkIn').checkInBooking('b1', (type, b) => sent.push(b.id), { override: true, ...opts });
  } finally {
    if (before) require.cache[path] = before; else delete require.cache[path];
  }
}

test('khách đang chờ → "Đã tới"; lần ghi kèm điều kiện "vẫn đang chờ, vẫn ngày, NV, chi nhánh, giờ đó"', async () => {
  for (const status of ['pending', 'confirmed']) {
    const db = setup([bk({ status })]);
    const r = await checkIn(db);
    assert.equal(r.success, true);
    assert.equal(r.checked_in, 1);
    assert.equal(db.row('b1').status, 'arrived');
    assert.deepEqual(db.writes[0].expect, [{
      id: 'b1', statuses: ['pending', 'confirmed'], booking_date: DATE, employee_id: 'e1', branch_id: 'br1', start_time: '15:00', end_time: '16:00'
    }]);
  }
});

test('đã "Đã tới" → thành công, giữ giờ bắt đầu đầu tiên, không ghi gì, không có gì để hoàn tác', async () => {
  const db = setup([bk({ status: 'arrived', start_time: '14:20', end_time: '15:20' })]);
  const was = { ...db.row('b1') };
  const sent = [];
  const r = await checkIn(db, { employeeId: 'e2', serviceIds: ['s1'] }, sent);
  assert.equal(r.success, true);
  assert.equal(r.already, true);
  assert.equal(r.start_time, '14:20');
  assert.deepEqual(r.bookings.map(b => b.id), ['b1']);
  assert.deepEqual(r.snapshot, []);
  assert.deepEqual(db.row('b1'), was);
  assert.equal(db.writes.length, 0);
  assert.deepEqual(sent, []);
});

test('đã hoàn thành / đã hủy → từ chối kèm lý do, không ghi gì, với mọi phạm vi', async () => {
  for (const [status, word] of [['completed', /hoàn thành/], ['cancelled', /hủy/]]) {
    for (const scope of [undefined, 'booking', 'group']) {
      const db = setup([inGroup('b1', status), inGroup('b2', 'confirmed')]);
      const r = await checkIn(db, { scope });
      assert.equal(r.code, 'NOT_WAITING');
      assert.match(r.error, word);
      assert.equal(db.writes.length, 0);
      assert.deepEqual(db.all().map(b => b.status), [status, 'confirmed']);
    }
  }
});

test('Cả nhóm: một khách đã tới, một đã xong, một đang chờ → chỉ khách đang chờ được check-in, hai khách kia y nguyên', async () => {
  const db = setup([inGroup('b1', 'confirmed'), inGroup('b2', 'arrived', { start_time: '14:20', end_time: '15:20' }), inGroup('b3', 'completed', { start_time: '13:00', end_time: '14:00' })]);
  const was = [{ ...db.row('b2') }, { ...db.row('b3') }];
  const r = await checkIn(db, { scope: 'group' });
  assert.equal(r.success, true);
  assert.equal(r.checked_in, 1);
  assert.deepEqual(r.snapshot.map(b => b.id), ['b1']);
  assert.equal(db.row('b1').status, 'arrived');
  assert.deepEqual([db.row('b2'), db.row('b3')], was);
});

test('Chỉ khách này trong nhóm đó → chỉ khách được chạm', async () => {
  const db = setup([inGroup('b1', 'confirmed'), inGroup('b2', 'arrived'), inGroup('b3', 'confirmed')]);
  assert.equal((await checkIn(db, { scope: 'booking' })).checked_in, 1);
  assert.deepEqual(db.all().map(b => b.status), ['arrived', 'arrived', 'confirmed']);
});

test('không gửi phạm vi: chỉ hỏi khi còn khách khác đang chờ, và đếm đúng số khách đang chờ', async () => {
  let db = setup([inGroup('b1', 'confirmed'), inGroup('b2', 'arrived'), inGroup('b3', 'confirmed')]);
  assert.deepEqual(await checkIn(db), { scopeRequired: true, groupSize: 2 });
  db = setup([inGroup('b1', 'confirmed'), inGroup('b2', 'arrived'), inGroup('b3', 'completed')]);
  assert.equal((await checkIn(db)).success, true);
  assert.equal(db.row('b1').status, 'arrived');
});

test('Cả nhóm bấm từ khách đã tới: khách còn chờ được check-in, khách đã tới giữ giờ; không còn ai chờ → coi như xong', async () => {
  let db = setup([inGroup('b1', 'arrived', { start_time: '14:20', end_time: '15:20' }), inGroup('b2', 'confirmed')]);
  const r = await checkIn(db, { scope: 'group', employeeId: 'e4' });
  assert.equal(r.success, true);
  assert.deepEqual(r.snapshot.map(b => b.id), ['b2']);
  assert.deepEqual([db.row('b1').start_time, db.row('b1').employee_id, db.row('b2').status, db.row('b2').employee_id], ['14:20', 'e1', 'arrived', 'e2']);

  db = setup([inGroup('b1', 'arrived'), inGroup('b2', 'arrived'), inGroup('b3', 'completed')]);
  const again = await checkIn(db, { scope: 'group' });
  assert.equal(again.already, true);
  assert.deepEqual(again.bookings.map(b => b.id), ['b1', 'b2']);
  assert.equal(again.checked_in, 2);
  assert.equal(db.writes.length, 0);
});

test('lần check-in khác vừa lưu ngay trước lần ghi → thành công, giữ giờ của lần đầu', async () => {
  const db = setup([bk()], { onWrite: t => Object.assign(t.bookings[0], { status: 'arrived', start_time: '14:20', end_time: '15:20' }) });
  const r = await checkIn(db);
  assert.equal(r.already, true);
  assert.equal(r.start_time, '14:20');
  assert.equal(db.row('b1').start_time, '14:20');
  assert.equal(db.writes.length, 0);
});

test('vừa bị hủy / hoàn thành ngay trước lần ghi → từ chối, không kéo về "Đã tới"', async () => {
  for (const status of ['cancelled', 'completed']) {
    const db = setup([bk()], { onWrite: t => { t.bookings[0].status = status; } });
    assert.equal((await checkIn(db)).code, 'NOT_WAITING');
    assert.equal(db.row('b1').status, status);
  }
});

test('Cả nhóm, một khách vừa được check-in ở máy khác → khách còn lại vẫn được check-in, khách kia y nguyên', async () => {
  const db = setup([inGroup('b1', 'confirmed'), inGroup('b2', 'confirmed')], {
    onWrite: t => { if (t.bookings[1].status !== 'arrived') Object.assign(t.bookings[1], { status: 'arrived', start_time: '14:20', end_time: '15:20' }); }
  });
  const r = await checkIn(db, { scope: 'group' });
  assert.equal(r.checked_in, 1);
  assert.deepEqual([db.row('b1').status, db.row('b2').start_time], ['arrived', '14:20']);
});

test('lịch cứ đổi mãi → dừng sau 2 lần, báo vừa thay đổi, không ghi gì', async () => {
  let day = 1, tries = 0;
  const db = setup([bk()], { onWrite: t => { tries += 1; t.bookings[0].booking_date = `2027-03-0${++day}`; } });
  const r = await checkIn(db);
  assert.equal(r.code, 'BOOKING_CHANGED');
  assert.equal(tries, 1, 'ngày đã đổi mà có vướng mắc → dừng trước khi ghi lần hai');
  assert.equal(db.writes.length, 0);
  assert.equal(db.row('b1').status, 'confirmed');
});

test('database chưa có phần kiểm tra → từ chối rõ ràng, không ghi gì; xác nhận "Vẫn lưu" cũng không qua', async (t) => {
  const log = t.mock.method(console, 'error', () => { });
  for (const override of [false, true]) {
    const db = setup([bk()], { guard: false });
    const r = await checkIn(db, { override });
    assert.equal(r.blocked, true);
    assert.equal(r.refused.code, 'DB_OUTDATED');
    assert.equal(db.writes.length, 0);
    assert.equal(db.row('b1').status, 'confirmed');
  }
  assert.match(String(log.mock.calls[0].arguments[0]), /2026-12-25_booking_guard_expect\.sql/);
});

test('Cả nhóm: khách cùng nhóm nhưng khác ngày hoặc khác chi nhánh → không được check-in, y nguyên, không tính vào câu hỏi', async () => {
  const rows = () => [inGroup('b1', 'confirmed'), inGroup('b2', 'confirmed', { booking_date: '2027-03-02' }), inGroup('b3', 'confirmed', { branch_id: 'br2', employee_id: 'e3' })];
  for (const scope of [undefined, 'group']) {
    const db = setup(rows());
    const r = await checkIn(db, { scope });
    assert.equal(r.checked_in, 1);
    assert.deepEqual(r.snapshot.map(b => b.id), ['b1']);
    assert.deepEqual(db.all().slice(1), rows().slice(1));
  }
});

test('Cả nhóm bấm từ khách đã tới: khách khác ngày / chi nhánh vẫn không được check-in', async () => {
  const db = setup([inGroup('b1', 'arrived'), inGroup('b2', 'confirmed', { booking_date: '2027-03-02' }), inGroup('b3', 'arrived', { branch_id: 'br2' })]);
  const r = await checkIn(db, { scope: 'group' });
  assert.equal(r.already, true);
  assert.deepEqual(r.bookings.map(b => b.id), ['b1']);
  assert.equal(db.writes.length, 0);
});

// --- Người khác đổi NV / chi nhánh / giờ đúng lúc đang check-in (code-review 26/12) ---
// Giờ check-in là "bây giờ": giữ đồng hồ ở 15:00 giờ VN để ca làm và lịch trùng không phụ thuộc lúc chạy test
const at15h = (t) => t.mock.timers.enable({ apis: ['Date'], now: new Date('2027-03-01T08:00:00Z') });
const busy = (employee_id, o = {}) => bk({ id: `busy-${employee_id}`, employee_id, bed_id: 'g2', temporary_name: 'TEST · khách khác', status: 'arrived', start_time: '15:00', end_time: '16:00', ...o });
const LATER = { start_time: '17:00', end_time: '18:00' }; // khách tới sớm: lịch 17:00 chưa trùng ai, check-in lúc 15:00 mới trùng
const once = (change) => { let done = false; return t => { if (!done) { done = true; Object.assign(t.bookings[0], change); } }; };
const doubleBooked = (db) => db.all().some((a, i) => db.all().some((b, j) => j > i && a.employee_id && a.employee_id === b.employee_id
  && a.start_time < b.end_time && b.start_time < a.end_time));

test('NV vừa bị đổi sang người đang bận → không check-in chồng lịch, báo đúng NV mới bận', async (t) => {
  at15h(t);
  const db = setup([bk(LATER), busy('e2')], { onWrite: once({ employee_id: 'e2' }) });
  const r = await checkIn(db, { override: false });
  assert.equal(r.blocked, true);
  assert.deepEqual(r.conflicts.map(c => [c.type, c.employee_id]), [['employee_busy', 'e2']]);
  assert.deepEqual([db.row('b1').status, db.row('b1').employee_id], ['confirmed', 'e2'], 'thay đổi của người kia còn nguyên');
  assert.equal(db.writes.length, 0);
  assert.equal(doubleBooked(db), false);
});

test('NV vừa bị đổi sang người đang rảnh → vẫn check-in, giữ người vừa được đổi', async (t) => {
  at15h(t);
  const db = setup([bk()], { onWrite: once({ employee_id: 'e2' }) });
  const r = await checkIn(db, { override: false });
  assert.equal(r.success, true);
  assert.deepEqual([db.row('b1').status, db.row('b1').employee_id], ['arrived', 'e2']);
  assert.equal('employee_id' in r.snapshot[0], false, 'check-in không ghi NV nên Hoàn tác không đụng tới');
});

test('đã bấm "Vẫn lưu" cho NV cũ, NV vừa đổi sang người khác cũng bận → không dùng lại xác nhận đó', async (t) => {
  at15h(t);
  const db = setup([bk(), busy('e1'), busy('e2', { bed_id: null })], { onWrite: once({ employee_id: 'e2' }) });
  const r = await checkIn(db, { override: true });
  assert.equal(r.code, 'BOOKING_CHANGED');
  assert.equal(db.writes.length, 0);
  assert.equal(db.row('b1').employee_id, 'e2');
});

test('đã bấm "Vẫn lưu", lịch không đổi gì → vẫn lưu như trước', async (t) => {
  at15h(t);
  const db = setup([bk(), busy('e1')]);
  assert.equal((await checkIn(db, { override: true })).success, true);
});

test('chọn NV lúc check-in, trong khi người khác vừa đổi NV → không đè, báo lịch vừa thay đổi', async (t) => {
  at15h(t);
  const db = setup([bk()], { onWrite: once({ employee_id: 'e2' }) });
  const r = await checkIn(db, { override: false, employeeId: 'e4' });
  assert.equal(r.code, 'BOOKING_CHANGED');
  assert.equal(db.row('b1').employee_id, 'e2');
  assert.equal(db.writes.length, 0);
});

test('chi nhánh hoặc giờ vừa đổi → đọc lại rồi mới check-in, không ghi theo lịch cũ', async (t) => {
  at15h(t);
  let db = setup([bk()], { onWrite: once({ branch_id: 'br2', employee_id: 'e3', bed_id: 'g3' }) });
  let r = await checkIn(db, { override: false });
  assert.equal(r.success, true);
  assert.deepEqual([db.row('b1').branch_id, db.row('b1').employee_id, db.row('b1').bed_id], ['br2', 'e3', 'g3'], 'giường của chi nhánh mới');

  db = setup([bk()], { onWrite: once({ start_time: '18:00', end_time: '19:30' }) });
  r = await checkIn(db, { override: false });
  assert.equal(r.success, true);
  assert.equal(r.snapshot[0].start_time, '18:00');
});

test('Cả nhóm: NV của một khách vừa đổi sang người đang bận → không khách nào được check-in', async (t) => {
  at15h(t);
  const db = setup([inGroup('b1', 'confirmed', LATER), inGroup('b2', 'confirmed', LATER), busy('e4', { bed_id: null })], {
    onWrite: t => { t.bookings[1].employee_id = 'e4'; }
  });
  const r = await checkIn(db, { scope: 'group', override: false });
  assert.equal(r.blocked, true);
  assert.equal(doubleBooked(db), false);
  assert.deepEqual([db.row('b1').status, db.row('b2').status, db.row('b2').employee_id], ['confirmed', 'confirmed', 'e4']);
});

test('database mới có bản đầu của file SQL (chỉ so trạng thái + ngày) → từ chối, không ghi thiếu kiểm tra', async (t) => {
  t.mock.method(console, 'error', () => { });
  const db = setup([bk()], { guard: 'status' });
  const r = await checkIn(db);
  assert.equal(r.refused.code, 'DB_OUTDATED');
  assert.equal(db.writes.length, 0);
});

test('đã bấm "Vẫn lưu", lịch vừa bị dời sang ngày mai, NV ngày mai cũng bận → không dùng lại xác nhận đó', async (t) => {
  at15h(t);
  const db = setup([bk(), busy('e1', { booking_date: '2027-03-02', bed_id: 'g1' })], { onWrite: once({ booking_date: '2027-03-02' }) });
  const r = await checkIn(db, { override: true });
  assert.equal(r.code, 'BOOKING_CHANGED');
  assert.equal(db.writes.length, 0);
  assert.deepEqual([db.row('b1').status, db.row('b1').booking_date], ['confirmed', '2027-03-02']);
});

test('giờ đặt cứ đổi trước mỗi lần ghi, không vướng mắc gì → thử đúng 2 lần rồi dừng', async (t) => {
  at15h(t);
  let tries = 0;
  const db = setup([bk(LATER)], { onWrite: tb => { tries += 1; tb.bookings[0].start_time = `17:0${tries}`; } });
  assert.equal((await checkIn(db, { override: false })).code, 'BOOKING_CHANGED');
  assert.equal(tries, 2);
  assert.equal(db.writes.length, 0);
});

// --- Hoàn tác chỉ trả lại phần lần check-in đó đã ghi (tester 26/12) ---
const EDITS = { notes: 'TEST · dị ứng', internal_note: 'TEST · khách quen', temporary_name: 'TEST · Mai', total_price: 250000 };
// afterRead: người khác sửa sau khi check-in đã đọc lại lịch, trước khi undo được ký
async function checkInThenUndo(db, opts = {}, afterRead = () => { }) {
  process.env.UNDO_SIGNING_SECRET ||= 'test';
  const path = require.resolve('../supabaseClient');
  const before = require.cache[path];
  require.cache[path] = { id: path, filename: path, loaded: true, exports: db };
  const undoPath = require.resolve('./undoToken');
  delete require.cache[undoPath];
  try {
    const T = require('./undoToken');
    const result = await require('./checkIn').checkInBooking('b1', () => { }, { override: false, ...opts });
    assert.equal(result.success, true);
    afterRead(db);
    const undo = await T.checkInUndo(result, 'u1');
    if (!undo) return { undo };
    const { rows, skipped } = T.pickRestorable(JSON.parse(JSON.stringify(undo)), new Map(db.all().map(b => [b.id, { ...b }])));
    await require('./bookingChange').restoreBookings(db, { rows });
    return { undo, skipped };
  } finally {
    delete require.cache[undoPath];
    if (before) require.cache[path] = before; else delete require.cache[path];
  }
}
const pick = (row, keys) => Object.fromEntries(keys.map(k => [k, row[k]]));

test('đồng nghiệp sửa ghi chú, ghi chú nội bộ, tên, giá đúng lúc check-in đang lưu → Hoàn tác chỉ trả giờ + trạng thái, giữ phần họ sửa', async (t) => {
  at15h(t);
  const db = setup([bk(LATER)], { onWrite: once(EDITS) });
  await checkInThenUndo(db);
  assert.deepEqual(pick(db.row('b1'), ['status', 'start_time', 'end_time']), { status: 'confirmed', ...LATER });
  assert.deepEqual(pick(db.row('b1'), Object.keys(EDITS)), EDITS);
});

test('đồng nghiệp sửa ngay sau khi lưu, trước khi nút Hoàn tác được ký → không mất phần họ sửa', async (t) => {
  at15h(t);
  for (const edit of [EDITS, { employee_id: 'e2' }, { start_time: '16:30', end_time: '17:30' }]) {
    const db = setup([bk(LATER)]);
    await checkInThenUndo(db, {}, d => Object.assign(d.row('b1'), edit));
    assert.deepEqual(pick(db.row('b1'), Object.keys(edit)), edit);
  }
});

test('phần check-in vừa ghi đã bị người khác đổi trước khi đọc lại → không đưa nút Hoàn tác', async (t) => {
  at15h(t);
  const db = setup([bk(LATER)]);
  const rpc = db.rpc;
  db.rpc = async (fn, a) => { const r = await rpc(fn, a); if (a.p.updates) Object.assign(db.row('b1'), { start_time: '16:30', end_time: '17:30' }); return r; };
  assert.equal((await checkInThenUndo(db)).undo, undefined);
  assert.equal(db.row('b1').start_time, '16:30');
});

test('NV chọn lúc check-in thì Hoàn tác vẫn trả lại NV cũ', async (t) => {
  at15h(t);
  const db = setup([bk(LATER)], { onWrite: once(EDITS) });
  await checkInThenUndo(db, { employeeId: 'e2' });
  assert.deepEqual(pick(db.row('b1'), ['employee_id', 'employee_picked', 'status', 'notes']), { employee_id: 'e1', employee_picked: false, status: 'confirmed', notes: EDITS.notes });
});

test('NV vừa bị người khác đổi lúc đang check-in → Hoàn tác giữ NV mới đó', async (t) => {
  at15h(t);
  const db = setup([bk(LATER)], { onWrite: once({ employee_id: 'e2' }) });
  await checkInThenUndo(db);
  assert.deepEqual(pick(db.row('b1'), ['status', 'start_time', 'employee_id']), { status: 'confirmed', start_time: '17:00', employee_id: 'e2' });
});

// --- Lịch bị dời sang ngày khác lúc nhân viên đang check-in (chủ chốt 26/12: khách đang ở đây hôm nay → dừng, báo "vừa thay đổi") ---
const TOMORROW = '2027-03-02';
const bothDays = (db) => { // ngày mai cũng có ca, không vướng gì
  const from = db.from;
  db.from = (name) => { const q = from(name); if (name === 'employee_schedules') { const eq = q.eq; q.eq = (k, v) => eq(k, k === 'date' ? DATE : v); } return q; };
  return db;
};
const refused = (r, db) => { assert.equal(r.code, 'BOOKING_CHANGED'); assert.match(r.error, /vừa thay đổi/); assert.equal(db.writes.length, 0); };

test('ngày bị dời đúng lúc đang lưu, ngày mới còn trống → không ghi gì, có "Vẫn lưu" hay token của AI cũng không qua', async (t) => {
  at15h(t);
  for (const override of [false, true, () => true]) {
    const db = bothDays(setup([bk()], { onWrite: once({ booking_date: TOMORROW }) }));
    refused(await checkIn(db, { override }), db);
    assert.deepEqual(pick(db.row('b1'), ['status', 'booking_date', 'start_time']), { status: 'confirmed', booking_date: TOMORROW, start_time: '15:00' });
  }
});

test('ngày đã bị dời trước khi máy chủ đọc, nhân viên còn thấy ngày cũ trên màn → không ghi gì', async (t) => {
  at15h(t);
  for (const override of [false, true, () => true]) {
    const db = bothDays(setup([bk({ booking_date: TOMORROW })]));
    refused(await checkIn(db, { override, days: { b1: DATE } }), db);
  }
});

test('nhân viên thấy đúng ngày (kể cả đang xem ngày khác) → check-in như thường', async (t) => {
  at15h(t);
  for (const booking_date of [DATE, TOMORROW]) {
    const db = bothDays(setup([bk({ booking_date })]));
    assert.equal((await checkIn(db, { override: false, days: { b1: booking_date } })).success, true);
  }
});

test('Cả nhóm: một khách bị dời ngày (lúc đang lưu, hoặc ngay trước đó) → không khách nào được check-in', async (t) => {
  at15h(t);
  const during = bothDays(setup([inGroup('b1', 'confirmed'), inGroup('b2', 'confirmed')], { onWrite: tb => { tb.bookings[1].booking_date = TOMORROW; } }));
  refused(await checkIn(during, { scope: 'group', override: true }), during);
  const before = bothDays(setup([inGroup('b1', 'confirmed'), inGroup('b2', 'confirmed', { booking_date: TOMORROW })]));
  refused(await checkIn(before, { scope: 'group', override: true, days: { b1: DATE, b2: DATE } }), before);
  assert.deepEqual(before.all().map(b => b.status), ['confirmed', 'confirmed']);
});

test('Chỉ khách này: khách khác trong nhóm bị dời ngày thì không ảnh hưởng', async (t) => {
  at15h(t);
  const db = setup([inGroup('b1', 'confirmed'), inGroup('b2', 'confirmed', { booking_date: TOMORROW })]);
  assert.equal((await checkIn(db, { scope: 'booking', override: false, days: { b1: DATE, b2: DATE } })).checked_in, 1);
});

test('đã "Đã tới" / đã hủy thì vẫn trả lời như cũ, dù ngày cũng đã đổi', async (t) => {
  at15h(t);
  assert.equal((await checkIn(setup([bk({ status: 'arrived', booking_date: TOMORROW })]), { days: { b1: DATE } })).already, true);
  assert.equal((await checkIn(setup([bk({ status: 'cancelled', booking_date: TOMORROW })]), { days: { b1: DATE } })).code, 'NOT_WAITING');
});

test('bị chặn vì vướng mắc → trả kèm ngày của từng khách, để "Vẫn lưu" trong Chat nhớ ngày lúc hỏi', async (t) => {
  at15h(t);
  const r = await checkIn(setup([bk(LATER), busy('e1')]), { override: false });
  assert.equal(r.blocked, true);
  assert.deepEqual(r.days, { b1: DATE });
});

test('Chat: ngày đã thấy khi tìm lịch, và ngày lúc hỏi "Vẫn lưu?", đều được so lại khi check-in', async (t) => {
  at15h(t);
  process.env.UNDO_SIGNING_SECRET ||= 'test';
  process.env.GEMINI_API_KEY ||= 'test';
  const paths = ['../supabaseClient', './undoToken', './confirmToken', '../routes/bookingCommandsV2'].map(p => require.resolve(p));
  const old = paths.map(p => require.cache[p]);
  const chat = async (db, params, seenDays, req = {}) => { // cùng req = cùng một lệnh Chat
    paths.forEach(p => delete require.cache[p]);
    require.cache[paths[0]] = { id: paths[0], filename: paths[0], loaded: true, exports: db };
    Object.assign(req, { auth: { id: 'u1' }, app: { get: () => () => { } }, ...(seenDays && { seenDays }) });
    const context = { supabase: db, req };
    return require('../routes/bookingCommandsV2').executeTool('check_in_booking', { booking_id: 'b1', ...params }, context);
  };
  try {
    let db = bothDays(setup([bk({ booking_date: TOMORROW })]));
    refused(await chat(db, {}, { b1: DATE }), db);

    db = bothDays(setup([bk(LATER), busy('e1')]));
    const asked = await chat(db, {});
    assert.equal(asked.blocked, true);
    assert.ok(asked.confirm_token);
    assert.equal('days' in asked, false, 'ngày nằm trong token, không đưa cho model');
    db.row('b1').booking_date = TOMORROW; // bị dời trong lúc chờ trả lời; ngày mai trống
    refused(await chat(db, { confirm_token: asked.confirm_token }), db);

    db = setup([bk(LATER), busy('e1')]);
    const again = await chat(db, {});
    assert.equal((await chat(db, { confirm_token: again.confirm_token })).success, true, 'không ai dời → "Vẫn lưu" như trước');

    // Bị báo "vừa thay đổi" rồi model gọi lại ngay trong cùng lệnh, không tìm lịch trước: ngày cũ vẫn được nhớ
    // 1) trả lời thẻ lịch (Chat chưa biết ngày), lịch bị dời đúng lúc đang lưu
    db = bothDays(setup([bk()], { onWrite: once({ booking_date: TOMORROW }) }));
    let req = {};
    for (const attempt of [1, 2, 3]) {
      const r = await chat(db, {}, undefined, req);
      refused(r, db);
      assert.equal('days' in r, false, `lần ${attempt}: ngày không đưa cho model`);
    }
    // 2) "Vẫn lưu" kèm token bị từ chối, rồi gọi lại không kèm token
    db = bothDays(setup([bk(LATER), busy('e1')]));
    const third = await chat(db, {});
    db.row('b1').booking_date = TOMORROW;
    req = {};
    refused(await chat(db, { confirm_token: third.confirm_token }, undefined, req), db);
    refused(await chat(db, {}, undefined, req), db);
    // 3) bị hỏi "Vẫn lưu?", lịch bị dời, gọi lại không kèm token trong cùng lệnh
    db = bothDays(setup([bk(LATER), busy('e1')]));
    req = {};
    assert.equal((await chat(db, {}, undefined, req)).blocked, true);
    db.row('b1').booking_date = TOMORROW;
    refused(await chat(db, {}, undefined, req), db);
  } finally {
    paths.forEach((p, i) => { if (old[i]) require.cache[p] = old[i]; else delete require.cache[p]; });
  }
});
