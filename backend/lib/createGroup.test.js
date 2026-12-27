// POST /bookings của nhân viên với lựa chọn riêng của từng khách (#55): chạy đúng route, database giả
const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { fakeDb } = require('./testing/fakeDb');
const { vnToday } = require('./timeOfDay');

let db;
const clientPath = require.resolve('../supabaseClient');
require.cache[clientPath] = { id: clientPath, filename: clientPath, loaded: true, exports: { from: (t) => db.from(t), rpc: (...a) => db.rpc(...a) } };
const keys = require('web-push').generateVAPIDKeys();
Object.assign(process.env, { VAPID_SUBJECT: 'mailto:test@example.com', VAPID_PUBLIC_KEY: keys.publicKey, VAPID_PRIVATE_KEY: keys.privateKey });
const realInterval = global.setInterval;
global.setInterval = (...a) => realInterval(...a).unref();
const router = require('../routes/bookings');
global.setInterval = realInterval;

const DATE = vnToday(new Date(Date.now() + 3 * 24 * 3600e3));
const services = [
  { id: 'gc', name: 'Giữ chỗ', duration_minutes: 75, price: 0 },
  { id: 's1', name: 'Ý dễ chịu', duration_minutes: 60, price: 300000 },
  { id: 's2', name: 'Ủ tóc', duration_minutes: 30, price: 50000 }
];
let server, base, staff;
test.before(async () => {
  const app = express().use(express.json());
  app.use((req, _res, next) => { if (staff) req.auth = { id: 'u1', role: 'staff' }; next(); });
  app.use('/bookings', router);
  await new Promise(done => { server = app.listen(0, '127.0.0.1', done); });
  base = `http://127.0.0.1:${server.address().port}/bookings`;
});
test.after(() => server.close());
// Chi nhánh br1: Mai (e1), Vy (e2), Lan (e4); e3 làm ở br2
const reset = (o = {}) => { staff = true; db = fakeDb({ date: DATE, services, beds: 5, ...o }); };
test.beforeEach(() => reset());
const send = async (o = {}) => {
  const res = await fetch(base, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({
    branch_id: 'br1', booking_date: DATE, start_time: '14:00', temporary_name: 'TEST · Mia', num_guests: 2, service_id: 's1', service_ids: ['s1'], notes: 'TEST · cần yên tĩnh', ...o
  }) });
  return { status: res.status, body: await res.json() };
};
const saved = () => db.all().map(b => ({ staff: b.employee_id, picked: b.employee_picked, end: b.end_time, price: b.total_price, service: b.service_id, status: b.status }));

test('không gửi gì mới → như trước: một người chọn cho khách đầu, khách sau tự xếp, cùng dịch vụ', async () => {
  const { status } = await send({ employee_id: 'e2' });
  assert.equal(status, 201);
  assert.deepEqual(saved().map(({ staff: s, ...r }) => ({ ...r, isVy: s === 'e2' })), [
    { picked: true, end: '15:00', price: 300000, service: 's1', status: 'confirmed', isVy: true },
    { picked: false, end: '15:00', price: 300000, service: 's1', status: 'confirmed', isVy: false }
  ]);
});
test('nhân viên từng khách: giữ đúng người, ghi là nhân viên chọn; cả nhóm một lần ghi, cùng ghi chú', async () => {
  const { status, body } = await send({ employee_id: 'e2', guest_staff: ['e2', 'e1'] });
  assert.equal(status, 201);
  assert.deepEqual(body.map(b => b.employee_id), ['e2', 'e1'], 'câu trả lời theo thứ tự khách');
  assert.deepEqual(saved().map(b => [b.staff, b.picked]), [['e2', true], ['e1', true]]);
  assert.equal(db.writes.length, 1);
  assert.equal(new Set(db.all().map(b => b.group_booking_id)).size, 1);
  assert.ok(db.all().every(b => b.notes === 'TEST · cần yên tĩnh'));
});
test('khách đầu ai cũng được, khách sau chọn: khách đầu không lấy mất người đó, thứ tự khách giữ nguyên', async () => {
  for (const wanted of ['e1', 'e2', 'e4']) {
    reset();
    const { status, body } = await send({ guest_staff: [null, wanted] });
    assert.equal(status, 201, JSON.stringify(body));
    assert.equal(body[1].employee_id, wanted);
    assert.ok(body[0].employee_id && body[0].employee_id !== wanted);
    assert.deepEqual(saved().map(b => b.picked), [false, true]);
  }
});
test('khách tự xếp không còn ai rảnh → hỏi; "Vẫn lưu" thì khách đó chưa có nhân viên', async () => {
  reset({ shifts: ['e2'] });
  const ask = await send({ guest_staff: [null, 'e2'] });
  assert.equal(ask.status, 409);
  assert.deepEqual(ask.body.conflicts.map(c => c.type), ['no_employee']);
  assert.equal(db.all().length, 0);
  assert.equal((await send({ guest_staff: [null, 'e2'], allow_conflict: true })).status, 201);
  assert.deepEqual(saved().map(b => b.staff), [null, 'e2']);
});
test('một nhân viên cho hai khách cùng giờ → hỏi "Vẫn lưu?", đồng ý thì lưu', async () => {
  const ask = await send({ guest_staff: ['e2', 'e2'] });
  assert.equal(ask.status, 409);
  assert.equal(ask.body.code, 'BOOKING_CONFLICT');
  assert.equal(db.all().length, 0);
  assert.equal((await send({ guest_staff: ['e2', 'e2'], allow_conflict: true })).status, 201);
  assert.deepEqual(saved().map(b => b.staff), ['e2', 'e2']);
});
test('dịch vụ từng khách: giờ xong, giá và danh sách riêng, giờ xong gửi lên bị bỏ qua; khách thiếu lấy dịch vụ chung', async () => {
  const { status } = await send({ num_guests: 3, end_time: '15:00', guest_services: [['s1', 's2'], ['gc']] });
  assert.equal(status, 201);
  assert.deepEqual(saved().map(b => [b.service, b.end, b.price]), [['s1', '15:30', 350000], ['gc', '15:15', 0], ['s1', '15:00', 300000]]);
  assert.deepEqual(db.all().map(b => b._services.map(r => r.service_id)), [['s1', 's2'], ['gc'], ['s1']]);
});
test('khách dài hơn được kiểm tra trùng theo giờ xong của chính họ', async () => {
  const later = { id: 'b0', branch_id: 'br1', employee_id: 'e2', bed_id: null, booking_date: DATE, start_time: '15:10', end_time: '16:00', status: 'confirmed', temporary_name: 'TEST · Sau' };
  reset({ bookings: [later] });
  assert.equal((await send({ guest_staff: ['e1', 'e2'], guest_services: [['s1'], ['s1', 's2']] })).status, 409);
  assert.equal((await send({ guest_staff: ['e2', 'e1'], guest_services: [['s1'], ['s1', 's2']] })).status, 201);
});
test('sai dữ liệu → 400, không lưu ai', async () => {
  for (const o of [{ guest_staff: ['e1', 'e2', 'e4'] }, { guest_staff: ['e3'] }, { guest_staff: ['nobody'] }, { guest_services: [['s1'], []] }, { guest_services: [['zzz']] }, { guest_services: 's1' }, { arrived: true }]) {
    const { status, body } = await send(o);
    assert.equal(status, 400, JSON.stringify(o));
    assert.equal(typeof body.error, 'string');
  }
  assert.equal(db.writes.length, 0);
});
test('"Đã tới": chỉ khách đầu; vẫn hỏi khi trùng', async () => {
  const today = { booking_date: vnToday(), start_time: '00:00', arrived: true };
  reset({ date: vnToday(), hours: ['00:00', '23:59'] });
  assert.equal((await send({ ...today, employee_id: 'e2', guest_staff: ['e2', 'e1'] })).status, 201);
  assert.deepEqual(saved().map(b => b.status), ['arrived', 'confirmed']);
  assert.equal((await send({ ...today, num_guests: 1, employee_id: 'e2' })).status, 409);
  assert.equal((await send({ ...today, num_guests: 1, employee_id: 'e4' })).status, 201);
  assert.equal(saved().at(-1).status, 'arrived');
  assert.equal((await send({ ...today, num_guests: 1 })).status, 400, 'chưa chọn nhân viên');
  assert.equal((await send({ ...today, num_guests: 1, employee_id: 'e4', service_id: 'gc', service_ids: undefined })).status, 400, 'chỉ giữ chỗ');
});
