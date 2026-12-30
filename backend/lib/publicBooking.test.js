// Khách (chưa đăng nhập) đặt lịch bằng SĐT của khách đã có hồ sơ: không được sửa hồ sơ, câu trả lời không lộ gì.
const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

// Supabase giả trong bộ nhớ: đủ các lệnh mà POST /bookings dùng, không chạm database thật
const db = {};
let nextId = 0;
const at = (r, path) => path.split('.').reduce((o, k) => o?.[k], r);
const embed = (table, r) => (table === 'bookings' && 'customer_id' in r
  ? { ...r, customers: db.customers.find(c => c.id === r.customer_id) || null, services: db.services.find(s => s.id === r.service_id) || null }
  : { ...r });
function query(table) {
  const filters = [];
  let action = 'select', patch = null, max = Infinity, single = false;
  const where = (fn) => { filters.push(fn); return q; };
  const q = {
    select: () => q, order: () => q,
    insert: (rows) => { action = 'insert'; patch = rows; return q; },
    update: (p) => { action = 'update'; patch = p; return q; },
    delete: () => { action = 'delete'; return q; },
    eq: (c, v) => where(r => at(r, c) === v),
    neq: (c, v) => where(r => at(r, c) !== v),
    in: (c, vs) => where(r => vs.includes(at(r, c))),
    like: (c, v) => where(r => String(at(r, c) || '').startsWith(v.replace(/%$/, ''))),
    gte: (c, v) => where(r => at(r, c) >= v),
    lt: (c, v) => where(r => at(r, c) < v),
    limit: (n) => { max = n; return q; },
    single: () => { single = true; return q; },
    maybeSingle: () => { single = 'maybe'; return q; },
    then: (ok, fail) => Promise.resolve().then(() => {
      if (action === 'insert') {
        const rows = patch.map(r => ({ id: `${table}-${++nextId}`, created_at: new Date().toISOString(), ...r }));
        db[table].push(...rows);
        return { data: single ? rows[0] : rows, error: null };
      }
      const rows = (db[table] || []).filter(r => filters.every(f => f(embed(table, r)))).slice(0, max);
      if (action === 'update') rows.forEach(r => Object.assign(r, patch));
      if (action === 'delete') db[table] = db[table].filter(r => !rows.includes(r));
      if (single === true && rows.length !== 1) return { data: null, error: { message: 'no row' } };
      return { data: single ? (rows[0] ? embed(table, rows[0]) : null) : rows.map(r => embed(table, r)), count: rows.length, error: null };
    }).then(ok, fail)
  };
  return q;
}
async function rpc(_fn, { p }) {
  const ids = [];
  for (const { _services, ...r } of p.inserts || []) {
    const id = `b-${++nextId}`;
    db.bookings.push({ id, created_at: new Date().toISOString(), ...r });
    ids.push(id);
  }
  for (const u of p.updates || []) {
    Object.assign(db.bookings.find(b => b.id === u.id), u.set);
    ids.push(u.id);
  }
  return { data: { ok: true, ids }, error: null };
}
const clientPath = require.resolve('../supabaseClient');
require.cache[clientPath] = { id: clientPath, filename: clientPath, loaded: true, exports: { from: query, rpc } };
// Webhook: ghi lại nội dung gửi đi, không gọi ra ngoài
const hooks = [];
const urlPath = require.resolve('./safeUrl');
require.cache[urlPath] = { id: urlPath, filename: urlPath, loaded: true, exports: { safeWebhookFetch: async (_url, o) => { hooks.push(JSON.parse(o.body).data); } } };
// Khóa web-push tạo tại chỗ: router cần có khi nạp, test không gửi push nào
const keys = require('web-push').generateVAPIDKeys();
Object.assign(process.env, { VAPID_SUBJECT: 'mailto:test@example.com', VAPID_PUBLIC_KEY: keys.publicKey, VAPID_PRIVATE_KEY: keys.privateKey });
// Hẹn giờ dọn bộ nhớ của router không được giữ tiến trình test chạy mãi
const realInterval = global.setInterval;
global.setInterval = (...a) => realInterval(...a).unref();
const router = require('../routes/bookings');
global.setInterval = realInterval;
const { changeBooking } = require('./bookingChange');
const { HOLD_NOTE_PREFIX } = require('./holds');

const DATE = new Date(Date.now() + 3 * 24 * 3600e3).toISOString().slice(0, 10);
const LAN = { id: 'c1', name: 'TEST · Lan', phone: '0900000001', email: 'lan@example.com', habits: 'TEST · thích trà gừng', created_at: '2026-01-01' };
const SECRET = 'TEST · ghi chú nội bộ';

let server, base, staff;
const sent = [];
test.before(async () => {
  const app = express().use(express.json());
  app.set('trust proxy', true);
  app.use((req, _res, next) => { if (staff) req.auth = { id: 'u1', role: 'staff' }; next(); });
  app.set('broadcastSSE', (type, data) => sent.push({ type, data }));
  app.use('/bookings', router);
  await new Promise(done => { server = app.listen(0, '127.0.0.1', done); });
  base = `http://127.0.0.1:${server.address().port}/bookings`;
});
test.after(() => server.close());

let ip = 0;
test.beforeEach(() => {
  staff = false; ip += 1; sent.length = 0; hooks.length = 0;
  Object.assign(db, {
    customers: [{ ...LAN }],
    bookings: [],
    services: [{ id: 's1', name: 'Ý dễ chịu', duration_minutes: 60, price: 300000 }],
    branches: [{ id: 'br1', opening_hours: null }],
    employees: ['e1', 'e2', 'e3'].map(id => ({ id, name: id, branch_id: 'br1', is_active: true })),
    employee_schedules: ['e1', 'e2', 'e3'].map(id => ({ employee_id: id, date: DATE, start_time: '09:00', end_time: '22:00', is_day_off: false })),
    beds: ['g1', 'g2', 'g3'].map(id => ({ id, name: id, branch_id: 'br1', is_active: true })),
    settings: [],
    webhooks: ['booking.confirmed', 'booking.pending'].map(event => ({ id: event, name: 'TEST', event, is_active: true, url: 'https://example.com' }))
  });
});
const form = (o = {}) => ({
  branch_id: 'br1', service_id: 's1', num_guests: 1, booking_date: DATE, start_time: '14:00',
  customer_name: 'TEST · Người lạ', customer_phone: '0900 000 001', customer_email: 'nguoila@example.com', notes: 'TEST · đến sớm', ...o
});
const post = (body) => fetch(base, {
  method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.0.0.${ip}` }, body: JSON.stringify(body)
});
// Không phần nào của hồ sơ có sẵn, SĐT, email hay mã nội bộ được nằm trong câu trả lời
const assertNothingLeaks = (text) => {
  for (const s of ['Lan', '0900000001', '@example.com', 'trà gừng', SECRET, 'c1', 'e1', 'customer', 'employee', 'internal_note', 'client_ip', 'temporary_name']) {
    assert.ok(!text.includes(s), `câu trả lời có "${s}": ${text}`);
  }
};

test('khách lạ gõ SĐT của khách cũ: hồ sơ giữ nguyên, lịch vẫn lưu và mang tên khách gõ', async () => {
  const res = await post(form());
  assert.equal(res.status, 201);
  assertNothingLeaks(await res.text());
  assert.deepEqual(db.customers, [LAN]);
  assert.equal(db.bookings.length, 1);
  assert.equal(db.bookings[0].customer_id, 'c1', 'vẫn gắn hồ sơ để nhân viên có SĐT');
  assert.equal(db.bookings[0].temporary_name, 'TEST · Người lạ');
  assert.equal(db.bookings[0].notes, 'TEST · đến sớm');
});

test('màn của nhân viên và webhook vẫn nhận đủ lịch, với tên khách gõ', async () => {
  await post(form());
  await new Promise(r => setTimeout(r, 20));
  const created = sent.find(e => e.type === 'booking.created')?.data;
  assert.equal(created.temporary_name, 'TEST · Người lạ');
  assert.equal(created.customers.phone, '0900000001');
  assert.equal(hooks[0].customer_name, 'TEST · Người lạ');
});

test('chốt giữ chỗ: hồ sơ giữ nguyên, tên khách gõ nằm trên lịch, trả lời không lộ gì', async () => {
  db.customers.push({ id: 'c0', name: 'Giữ Chỗ Tạm Thời', phone: '0000000000', email: null });
  db.bookings.push({
    id: 'h1', customer_id: 'c0', temporary_name: null, service_id: 's1', employee_id: 'e1', bed_id: 'g1', branch_id: 'br1', status: 'pending',
    booking_date: DATE, start_time: '14:00', end_time: '15:00', num_guests: 1, created_at: new Date().toISOString(),
    internal_note: `${HOLD_NOTE_PREFIX} EXPIRES:${Date.now() + 60000}`, hold_expires_at: new Date(Date.now() + 60000).toISOString()
  });
  const res = await post(form({ hold_ids: ['h1'] }));
  assert.equal(res.status, 200);
  assertNothingLeaks(await res.text());
  assert.deepEqual(db.customers[0], LAN);
  assert.equal(db.bookings.length, 1);
  assert.equal(db.bookings[0].customer_id, 'c1');
  assert.equal(db.bookings[0].temporary_name, 'TEST · Người lạ');
});

test('đặt nhóm: mọi khách mang tên khách gõ, hồ sơ giữ nguyên', async () => {
  const res = await post(form({ num_guests: 2 }));
  assert.equal(res.status, 201);
  assertNothingLeaks(await res.text());
  assert.deepEqual(db.customers, [LAN]);
  assert.deepEqual(db.bookings.map(b => b.temporary_name), ['TEST · Người lạ', 'TEST · Người lạ']);
});

test('khách quen gõ đúng tên mình (khác hoa thường / khoảng trắng): không cần tên riêng', async () => {
  await post(form({ customer_name: '  test ·  LAN ' }));
  assert.deepEqual(db.customers, [LAN]);
  assert.equal(db.bookings[0].temporary_name, null);
});

test('khách mới: tạo hồ sơ như cũ, câu trả lời giống hệt khi SĐT đã có hồ sơ', async () => {
  const known = await (await post(form())).text();
  const res = await post(form({ customer_phone: '0900000002', customer_name: 'TEST · Mai', start_time: '16:00' }));
  assert.equal(res.status, 201);
  assert.equal(await res.text(), known, 'không dò được SĐT nào đã có hồ sơ');
  const mai = db.customers.find(c => c.phone === '0900000002');
  assert.equal(mai.name, 'TEST · Mai');
  assert.equal(mai.email, 'nguoila@example.com');
  const b = db.bookings.find(x => x.customer_id === mai.id);
  assert.equal(b.temporary_name, null);
});

test('nhân viên đăng nhập đặt lịch: tên gõ khác là tên riêng của lịch (chủ 30/12), email vẫn vào hồ sơ, nhận lại đủ lịch', async () => {
  staff = true;
  const res = await post(form({ customer_phone: '0900000001', customer_name: 'TEST · Lan Anh' }));
  assert.equal(res.status, 201);
  const body = await res.json();
  assert.equal(body.customers.name, LAN.name);
  assert.equal(body.customers.phone, '0900000001');
  assert.equal(db.customers[0].name, LAN.name);
  assert.equal(db.customers[0].email, 'nguoila@example.com');
  assert.equal(db.bookings[0].temporary_name, 'TEST · Lan Anh');
});

// Màn Chi tiết trên máy tính gửi lại mọi ô khi lưu: customer_update mang tên ĐANG HIỆN (tên khách gõ online).
// Nhân viên chỉ sửa ghi chú thì tên đó không được chép đè vào hồ sơ.
const saveDetail = (o = {}) => changeBooking({ from: query, rpc }, {
  source: 'staff', bookingId: 'b1', scope: o.scope,
  change: {
    service_id: 's1', branch_id: 'br1', employee_id: 'e1', booking_date: DATE, start_time: '14:00', end_time: '15:00',
    customer_id: 'c1', temporary_name: null, notes: 'TEST · ghi chú mới',
    customer_update: { name: 'TEST · Người lạ', phone: LAN.phone, email: LAN.email, habits: LAN.habits, ...o.cust }
  }
});
const online = (id, o = {}) => ({
  id, customer_id: 'c1', temporary_name: 'TEST · Người lạ', service_id: 's1', employee_id: 'e1', bed_id: 'g1', branch_id: 'br1',
  status: 'confirmed', booking_date: DATE, start_time: '14:00', end_time: '15:00', num_guests: 1, notes: null, group_booking_id: null, ...o
});

test('nhân viên lưu ghi chú ở màn Chi tiết: hồ sơ giữ nguyên, lịch giữ tên khách gõ', async () => {
  db.bookings.push(online('b1'));
  const r = await saveDetail();
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(db.customers, [LAN]);
  assert.equal(db.bookings[0].temporary_name, 'TEST · Người lạ');
  assert.equal(db.bookings[0].notes, 'TEST · ghi chú mới');
});

test('nhân viên sửa SĐT: chỉ SĐT của hồ sơ đổi, tên hồ sơ và tên trên lịch giữ nguyên', async () => {
  db.bookings.push(online('b1'));
  const r = await saveDetail({ cust: { phone: '0900000009' } });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(db.customers, [{ ...LAN, phone: '0900000009' }]);
  assert.equal(db.bookings[0].temporary_name, 'TEST · Người lạ');
});

test('nhân viên tự gõ tên mới: chỉ tên trên lịch đổi, hồ sơ giữ nguyên (chủ 30/12)', async () => {
  db.bookings.push(online('b1'));
  const r = await saveDetail({ cust: { name: 'TEST · Lan Anh' } });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(db.customers, [LAN]);
  assert.equal(db.bookings[0].customer_id, 'c1');
  assert.equal(db.bookings[0].temporary_name, 'TEST · Lan Anh');
});

test('web gửi kèm lựa chọn từng khách hoặc "Đã tới" (#55) → bị bỏ qua hẳn', async () => {
  const res = await post(form({ num_guests: 2, guest_staff: ['e3', 'e3'], guest_services: [['zzz'], []], arrived: true, employee_id: 'e3' }));
  assert.equal(res.status, 201);
  assert.equal(db.bookings.length, 2);
  assert.ok(db.bookings.every(b => b.status !== 'arrived' && b.service_id === 's1' && b.end_time === '15:00' && !b.employee_picked));
  assert.notDeepEqual(db.bookings.map(b => b.employee_id), ['e3', 'e3']);
});
