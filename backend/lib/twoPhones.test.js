// Hai điện thoại (docs/booking-rules.md › "Two phones"): lần lưu dựa trên bản cũ không được đè lên thay đổi mới hơn.
const test = require('node:test');
const assert = require('node:assert/strict');
const { fakeDb } = require('./testing/fakeDb');
const { changeBooking, changeStatus, staffChange } = require('./bookingChange');
const { parseStatuses, validBase } = require('./seenBooking');

const DATE = '2027-03-01';
const SERVICES = [{ id: 's1', name: 'Ý dễ chịu', duration_minutes: 60, price: 300000 }, { id: 's2', name: 'Gội', duration_minutes: 30, price: 100000 }, { id: 's3', name: 'Mặt', duration_minutes: 90, price: 500000 }];
const list = (...ids) => ids.map((id, position) => { const s = SERVICES.find(x => x.id === id); return { position, service_id: id, price: s.price, duration_minutes: s.duration_minutes }; });
const bk = (id, o = {}) => ({
  id, branch_id: 'br1', booking_date: DATE, start_time: '15:00:00', end_time: '16:00:00', status: 'confirmed', service_id: 's1', booking_services: list('s1'), employee_id: 'e1',
  employee_picked: true, bed_id: 'g1', customer_id: 'c1', temporary_name: null, num_guests: 1, group_booking_id: null, notes: 'cũ', internal_note: null, total_price: 300000, ...o
});
const seen = (b) => ({
  id: b.id, status: b.status, booking_date: b.booking_date, start_time: b.start_time.slice(0, 5), end_time: b.end_time.slice(0, 5), branch_id: b.branch_id,
  employee_id: b.employee_id, service_ids: b.booking_services.map(s => s.service_id), notes: b.notes, customer_id: b.customer_id, temporary_name: b.temporary_name
});
const setup = (rows = [bk('b1')], o = {}) => fakeDb({ date: DATE, bookings: rows, services: SERVICES, customers: [{ id: 'c1', name: 'Chị Hoa' }], ...o });
// Phần đặt lịch điện thoại luôn gửi, theo bản đang thấy
const place = (b, o = {}) => ({ service_id: b.service_id, branch_id: b.branch_id, booking_date: b.booking_date, start_time: b.start_time.slice(0, 5), end_time: b.end_time.slice(0, 5), ...o });
const save = (db, body, id = 'b1') => {
  const { change, base, error } = staffChange(body);
  assert.equal(error, undefined);
  return changeBooking(db, { source: 'staff', bookingId: id, scope: body.scope, change, base });
};
const refused = (db, r, note) => {
  assert.deepEqual([r.ok, r.status, r.code], [false, 409, 'BOOKING_CHANGED'], note);
  assert.equal(db.writes.length, 0, note);
};
const OLD = bk('b1'), BASE = [seen(OLD)];
const NEW_SERVICE = place(OLD, { service_id: 's2', service_ids: ['s2'], end_time: '15:30', base: BASE });

test('không ai đổi gì → mọi lần lưu bình thường vẫn được ghi', async () => {
  for (const body of [place(OLD, { start_time: '17:00', end_time: '18:00' }), place(OLD, { employee_id: 'e2' }), NEW_SERVICE]) {
    const db = setup();
    const r = await save(db, { ...body, base: BASE });
    assert.deepEqual([r.ok, r.already, db.writes.length], [true, undefined, 1]);
  }
});

test('lịch vừa được thanh toán, hủy hay check-in ở máy khác → không ghi gì, nói đúng chuyện gì', async () => {
  const words = { completed: 'hoàn thành', cancelled: 'bị hủy', arrived: 'được đổi' };
  for (const [status, word] of Object.entries(words)) for (const body of [NEW_SERVICE, place(OLD, { employee_id: 'e2', base: BASE })]) {
    const db = setup([bk('b1', { status })]);
    const r = await save(db, body);
    refused(db, r, status);
    assert.match(r.error, new RegExp(word));
  }
});

test('máy khác đã đổi đúng thứ lần lưu này sẽ thay → không ghi gì', async () => {
  const cases = [
    [{ start_time: '18:00:00', end_time: '19:00:00' }, place(OLD, { employee_id: 'e2' }), 'giờ cũ gửi kèm'],
    [{ service_id: 's3', booking_services: list('s3'), end_time: '16:30:00' }, NEW_SERVICE, 'dịch vụ'],
    [{ booking_services: list('s1', 's2'), end_time: '16:30:00' }, NEW_SERVICE, 'thêm dịch vụ thứ hai'],
    [{ employee_id: 'e2' }, place(OLD, { employee_id: 'e4' }), 'nhân viên'],
    [{ employee_id: null }, place(OLD, { employee_id: 'e4' }), 'nhân viên vừa bị bỏ'],
    [{ booking_date: '2027-03-02' }, place(OLD, { employee_id: 'e2' }), 'ngày'],
    [{ notes: 'dị ứng' }, place(OLD, { employee_id: 'e1', start_time: '17:00', end_time: '18:00', notes: 'cũ' }), 'ghi chú từ form trên máy tính']
  ];
  for (const [now, body, note] of cases) {
    const db = setup([bk('b1', now)]);
    refused(db, await save(db, { ...body, base: BASE }), note);
    assert.deepEqual(db.row('b1'), bk('b1', now), note);
  }
});

test('máy khác đổi thứ lần lưu này không đụng tới → lưu, và giữ thay đổi đó', async () => {
  const db = setup([bk('b1', { employee_id: 'e2', notes: 'dị ứng' })]);
  assert.equal((await save(db, place(OLD, { start_time: '17:00', end_time: '18:00', base: BASE }))).ok, true);
  assert.deepEqual([db.row('b1').start_time, db.row('b1').employee_id, db.row('b1').notes], ['17:00', 'e2', 'dị ứng']);
});

test('mạng chậm, bấm lại đúng lần lưu đó → coi là đã lưu, không ghi lần hai', async () => {
  const bodies = [
    NEW_SERVICE, place(OLD, { service_id: 's1', service_ids: ['s1', 's2'], end_time: '16:00', base: BASE }), // màn gửi giờ kết thúc cũ
    place(OLD, { start_time: '17:00', end_time: '18:00', employee_id: 'e2', base: BASE }), place(OLD, { employee_id: null, base: BASE }),
    place(OLD, { branch_id: 'br2', base: BASE }) // đổi chi nhánh: app tự xếp nhân viên
  ];
  for (const body of bodies) {
    const db = setup();
    assert.equal((await save(db, body)).ok, true);
    const after = { ...db.row('b1') };
    const r = await save(db, body);
    assert.deepEqual([r.ok, r.already, db.writes.length], [true, true, 1]);
    assert.equal(r.booking.id, 'b1');
    assert.deepEqual(db.row('b1'), after);
  }
});

test('lần đầu đã lưu, rồi máy khác đổi tiếp, rồi mới bấm lại → không đè', async () => {
  const db = setup();
  await save(db, NEW_SERVICE);
  Object.assign(db.row('b1'), { service_id: 's3', booking_services: list('s3'), end_time: '16:30' });
  assert.equal((await save(db, NEW_SERVICE)).code, 'BOOKING_CHANGED');
  assert.equal(db.writes.length, 1);
  Object.assign(db.row('b1'), { service_id: 's2', booking_services: list('s2'), end_time: '15:30', status: 'completed' });
  assert.equal((await save(db, NEW_SERVICE)).code, 'BOOKING_CHANGED', 'đã thanh toán');
});

test('máy khác lưu ngay giữa lúc máy chủ kiểm tra và ghi → vẫn không đè (so lại trong lần ghi)', async () => {
  for (const [set, body] of [[{ status: 'completed' }, NEW_SERVICE], [{ status: 'completed' }, place(OLD, { base: BASE, service_ids: ['s1'], notes: 'mới' })], [{ employee_id: 'e2' }, place(OLD, { employee_id: 'e4', base: BASE })]]) {
    const db = setup(undefined, { onWrite: t => Object.assign(t.bookings[0], set) });
    const r = await save(db, body);
    assert.equal(r.code, 'BOOKING_CHANGED');
    assert.equal(db.writes.length, 0);
  }
});

test('database chưa có bản cập nhật → vẫn lưu được, vẫn so trước khi ghi', async () => {
  const ok = setup(undefined, { guard: false });
  assert.equal((await save(ok, NEW_SERVICE)).ok, true);
  const paid = setup([bk('b1', { status: 'completed' })], { guard: false });
  refused(paid, await save(paid, NEW_SERVICE));
});

test('trang cũ không gửi base → chạy như trước', async () => {
  const db = setup([bk('b1', { status: 'completed', employee_id: 'e2' })]);
  const { base: _none, ...old } = NEW_SERVICE;
  assert.equal((await save(db, old)).ok, true);
  assert.equal(db.writes[0].expect, undefined);
  assert.equal((await changeStatus(setup(), { source: 'staff', bookingId: 'b1', status: 'completed' })).ok, true);
});

const g = (id, o) => bk(id, { group_booking_id: 'g', num_guests: 2, ...o });
const TWO = [g('b1'), g('b2', { employee_id: 'e2', bed_id: 'g2' })];
const LATER = place(TWO[0], { start_time: '17:00', end_time: '18:00', scope: 'group', base: TWO.map(seen) });

test('cả nhóm: lưu bình thường, bấm lại không ghi lần hai', async () => {
  const db = setup(TWO);
  assert.equal((await save(db, LATER)).ok, true);
  assert.deepEqual(db.all().map(b => b.start_time), ['17:00', '17:00']);
  const again = await save(db, LATER);
  assert.deepEqual([again.already, again.groupUpdatedIds, db.writes.length], [true, ['b2'], 1]);
});

test('cả nhóm: một khách đã thanh toán, đổi giờ, hoặc vừa vào nhóm → không khách nào bị ghi', async () => {
  for (const rows of [[TWO[0], { ...TWO[1], status: 'completed' }], [TWO[0], { ...TWO[1], start_time: '18:00:00', end_time: '19:00:00' }], [...TWO, g('b3', { employee_id: 'e4', bed_id: 'g3' })]]) {
    const db = setup(rows);
    refused(db, await save(db, LATER));
  }
  const cancelled = setup([TWO[0], { ...TWO[1], status: 'cancelled' }]); // khách đã hủy không bị đụng tới
  assert.equal((await save(cancelled, LATER)).ok, true);
  assert.equal(cancelled.row('b2').start_time, '15:00:00');
});

test('thêm dịch vụ cho cả nhóm, bấm lại → không thêm hai lần', async () => {
  const body = place(TWO[0], { service_ids: ['s1', 's2'], scope: 'group', base: TWO.map(seen) });
  const db = setup(TWO);
  await save(db, body);
  assert.equal((await save(db, body)).already, true);
  assert.deepEqual(db.all().map(b => b.booking_services.map(s => s.service_id)), [['s1', 's2'], ['s1', 's2']]);
});

const status = (db, to, base, o = {}) => changeStatus(db, { source: 'staff', bookingId: 'b1', status: to, base, ...o });
test('thanh toán, hủy, khôi phục theo bản cũ → không ghi đè trạng thái mới', async () => {
  for (const [now, was, to] of [['cancelled', 'arrived', 'completed'], ['completed', 'arrived', 'cancelled'], ['completed', 'cancelled', 'confirmed']]) {
    const db = setup([bk('b1', { status: now })]);
    refused(db, await status(db, to, [{ id: 'b1', status: was }]), `${was} → ${to}`);
    assert.equal(db.row('b1').status, now);
  }
  const race = setup([bk('b1', { status: 'arrived' })], { onWrite: t => { t.bookings[0].status = 'completed'; } });
  assert.equal((await status(race, 'cancelled', [{ id: 'b1', status: 'arrived' }])).code, 'BOOKING_CHANGED');
  assert.equal(race.row('b1').status, 'completed');
});

test('thanh toán, hủy bình thường vẫn chạy; bấm lại → đã xong, không lỗi, không ghi lần hai', async () => {
  for (const to of ['completed', 'cancelled']) {
    const db = setup([bk('b1', { status: 'arrived' })]), base = [{ id: 'b1', status: 'arrived' }];
    assert.equal((await status(db, to, base)).ok, true);
    const again = await status(db, to, base);
    assert.deepEqual([again.ok, again.already, again.booking.status, db.writes.length], [true, true, to, 1]);
  }
  const back = setup([bk('b1', { status: 'cancelled' })]);
  assert.equal((await status(back, 'confirmed', [{ id: 'b1', status: 'cancelled' }])).ok, true);
});

test('hủy / thanh toán cả nhóm: tất cả hoặc không, theo đúng những gì màn đang thấy', async () => {
  const base = TWO.map(({ id, status: s }) => ({ id, status: s }));
  const ok = setup(TWO);
  assert.deepEqual((await status(ok, 'cancelled', base, { scope: 'group' })).updatedIds, ['b1', 'b2']);
  assert.deepEqual((await status(ok, 'cancelled', base, { scope: 'group' })).updatedIds, ['b1', 'b2'], 'bấm lại');
  const partly = setup([{ ...TWO[0], status: 'completed' }, TWO[1]]); // máy khác vừa thanh toán riêng một khách
  refused(partly, await status(partly, 'completed', base, { scope: 'group' }));
  const other = setup([TWO[0], { ...TWO[1], status: 'arrived' }]);
  refused(other, await status(other, 'completed', base, { scope: 'group' }));
});

test('màn chỉ thấy một khách (nhóm đã dời sang ngày khác): "Cả nhóm" không đè khách đã thanh toán ở máy khác', async () => {
  const paid = [TWO[0], { ...TWO[1], status: 'completed' }], alone = [seen(TWO[0])];
  for (const body of [{ ...LATER, base: alone }, { ...NEW_SERVICE, scope: 'group', base: alone }]) {
    const db = setup(paid);
    refused(db, await save(db, body));
    assert.deepEqual(db.row('b2'), paid[1]);
  }
  const free = setup(TWO); // chưa ai thanh toán: vẫn lưu cả nhóm
  assert.equal((await save(free, { ...LATER, base: alone })).ok, true);
  assert.deepEqual(free.all().map(b => b.start_time), ['17:00', '17:00']);
  const one = setup(paid); // "Chỉ khách này" vẫn được
  assert.equal((await save(one, { ...LATER, scope: 'booking', base: alone })).ok, true);
  assert.equal(one.row('b2').start_time, '15:00:00');
});

test('màn chỉ thấy một khách: đưa cả nhóm về "Đã đặt" không kéo khách đã thanh toán về theo', async () => {
  const db = setup([{ ...TWO[0], status: 'arrived' }, { ...TWO[1], status: 'completed' }]);
  refused(db, await status(db, 'confirmed', [{ id: 'b1', status: 'arrived' }], { scope: 'group' }));
  assert.equal(db.row('b2').status, 'completed');
});

test('hai máy cùng dời sang một chi nhánh, máy sau còn chọn nhân viên → không báo "đã lưu" khi nhân viên đó chưa được lưu', async () => {
  const mine = place(OLD, { branch_id: 'br2', employee_id: 'e3', base: BASE });
  const late = setup([bk('b1', { branch_id: 'br2', employee_id: 'e9', bed_id: 'g3' })]);
  refused(late, await save(late, mine));
  assert.equal(late.row('b1').employee_id, 'e9');
  const db = setup(); // chính lần lưu này gửi lại: vẫn là đã lưu
  assert.equal((await save(db, mine)).ok, true);
  const again = await save(db, mine);
  assert.deepEqual([again.already, again.booking.employee_id, db.writes.length], [true, 'e3', 1]);
});

test('dữ liệu gửi lên sai dạng', () => {
  assert.ok(staffChange({ ...NEW_SERVICE, base: 'x' }).error && !validBase([{ status: 'x' }]));
  assert.deepEqual(parseStatuses('b1:arrived,b2:confirmed'), [{ id: 'b1', status: 'arrived' }, { id: 'b2', status: 'confirmed' }]);
  assert.deepEqual([parseStatuses(undefined), parseStatuses(''), parseStatuses('abc')], [undefined, undefined, undefined]);
});

// Cả đường đi: route thật + máy chủ giả, để chắc base tới được đúng chỗ
test('qua HTTP: PUT, PUT status, DELETE, check-in đều nhận base', async () => {
  const webpush = require('web-push');
  const keys = webpush.generateVAPIDKeys();
  Object.assign(process.env, { VAPID_SUBJECT: 'mailto:test@example.com', VAPID_PUBLIC_KEY: keys.publicKey, VAPID_PRIVATE_KEY: keys.privateKey });
  let db = setup();
  const path = require.resolve('../supabaseClient');
  require.cache[path] = { id: path, filename: path, loaded: true, exports: { from: n => db.from(n), rpc: (...a) => db.rpc(...a) } };
  const express = require('express');
  const app = express();
  app.use(express.json());
  // Các bộ đếm của route (giới hạn số lần gọi…) không được giữ tiến trình test sống mãi
  const { setInterval: every } = global;
  global.setInterval = (...a) => every(...a).unref();
  app.use('/b', require('../routes/bookings'));
  global.setInterval = every;
  const server = app.listen(0);
  const call = async (method, url, body) => {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/b${url}`, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
    return [res.status, (await res.json()).code];
  };
  try {
    db = setup([bk('b1', { status: 'completed' })]);
    assert.deepEqual(await call('PUT', '/b1', NEW_SERVICE), [409, 'BOOKING_CHANGED']);
    assert.deepEqual(await call('DELETE', '/b1?base=b1:arrived'), [409, 'BOOKING_CHANGED']);
    db = setup([bk('b1', { status: 'cancelled' })]);
    assert.deepEqual(await call('PUT', '/b1/status', { status: 'completed', base: [{ id: 'b1', status: 'arrived' }] }), [409, 'BOOKING_CHANGED']);
    db = setup([bk('b1', { service_id: 's3', booking_services: list('s3') })]);
    assert.deepEqual(await call('POST', '/b1/check-in', { service_ids: ['s2'], base: BASE }), [409, 'BOOKING_CHANGED']);
    db = setup([bk('b1', { employee_id: 'e2' })]);
    assert.deepEqual(await call('POST', '/b1/check-in', { employee_id: 'e4', base: BASE }), [409, 'BOOKING_CHANGED']);
    assert.equal(db.writes.length, 0);
    db = setup();
    assert.equal((await call('PUT', '/b1', NEW_SERVICE))[0], 200);
    assert.equal((await call('PUT', '/b1', NEW_SERVICE))[0], 200);
    assert.equal((await call('PUT', '/b1/status', { status: 'completed', base: [{ id: 'b1', status: 'confirmed' }] }))[0], 200);
    assert.equal(db.writes.length, 2);
  } finally { server.close(); server.closeAllConnections(); }
});
