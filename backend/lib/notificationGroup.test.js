const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

// Supabase giả trong bộ nhớ: đủ các lệnh mà routes/notifications.js dùng, không chạm database thật
const db = {};
function query(table) {
  const filters = [];
  let action = 'select', patch = null, sort = null, max = Infinity, single = false;
  const q = {
    select: () => q,
    update: (p) => { action = 'update'; patch = p; return q; },
    delete: () => { action = 'delete'; return q; },
    eq: (c, v) => { filters.push(r => r[c] === v); return q; },
    neq: (c, v) => { filters.push(r => r[c] !== v); return q; },
    in: (c, vs) => { filters.push(r => vs.includes(r[c])); return q; },
    lte: (c, v) => { filters.push(r => r[c] <= v); return q; },
    order: (c, { ascending }) => { sort = (a, b) => (a[c] < b[c] ? -1 : 1) * (ascending ? 1 : -1); return q; },
    limit: (n) => { max = n; return q; },
    single: () => { single = true; return q; },
    maybeSingle: () => { single = 'maybe'; return q; },
    then: (ok, fail) => Promise.resolve().then(() => {
      let rows = db[table].filter(r => filters.every(f => f(r)));
      if (sort) rows = [...rows].sort(sort);
      rows = rows.slice(0, max);
      if (action === 'update') rows.forEach(r => Object.assign(r, patch));
      if (action === 'delete') db[table] = db[table].filter(r => !rows.includes(r));
      if (single === true && rows.length !== 1) return { data: null, error: { message: 'no row' } };
      return { data: single ? rows[0] ?? null : rows.map(r => ({ ...r })), error: null };
    }).then(ok, fail)
  };
  return q;
}
const clientPath = require.resolve('../supabaseClient');
require.cache[clientPath] = { id: clientPath, filename: clientPath, loaded: true, exports: { from: query } };
// Khóa web-push tạo tại chỗ: router cần có khi nạp, test không gửi push nào
const keys = require('web-push').generateVAPIDKeys();
Object.assign(process.env, { VAPID_SUBJECT: 'mailto:test@example.com', VAPID_PUBLIC_KEY: keys.publicKey, VAPID_PRIVATE_KEY: keys.privateKey });
const router = require('../routes/notifications');

let server, base;
test.before(async () => {
  const app = express().use(express.json()).use('/n', router);
  await new Promise(done => { server = app.listen(0, '127.0.0.1', done); });
  base = `http://127.0.0.1:${server.address().port}/n/dashboard`;
});
test.after(() => server.close());

// Nhóm g1: đặt 1 lịch lúc 9h, thêm khách lúc 10h (mỗi lần tạo một thông báo). Lịch lẻ b9 không liên quan.
test.beforeEach(() => {
  db.bookings = [
    { id: 'b1', group_booking_id: 'g1', status: 'confirmed' },
    { id: 'b2', group_booking_id: 'g1', status: 'confirmed' },
    { id: 'b9', group_booking_id: null, status: 'confirmed' }
  ];
  db.dashboard_notifications = [
    { id: 'n1', booking_id: 'b1', read: false, created_at: '2026-12-25T09:00:00Z' },
    { id: 'n2', booking_id: 'b2', read: false, created_at: '2026-12-25T10:00:00Z' },
    { id: 'n9', booking_id: 'b9', read: false, created_at: '2026-12-25T08:00:00Z' }
  ];
});
const list = async () => (await (await fetch(base)).json()).map(n => `${n.id}${n.read ? '' : '*'}`);
const setRead = (id, read) => fetch(`${base}/${id}/read`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ read }) });
const remove = id => fetch(`${base}/${id}`, { method: 'DELETE' });

test('nhóm chỉ hiện một thông báo, bản mới nhất', async () => {
  assert.deepEqual(await list(), ['n2*', 'n9*']);
});

test('xóa thông báo của nhóm: thông báo cũ hơn của khách khác trong nhóm không hiện lại', async () => {
  assert.equal((await remove('n2')).status, 200);
  assert.deepEqual(await list(), ['n9*']);
});

test('đã đọc / chưa đọc đi theo cả nhóm, trả về đúng thông báo được bấm', async () => {
  const res = await setRead('n2', true);
  assert.equal((await res.json()).id, 'n2');
  assert.deepEqual(db.dashboard_notifications.map(n => n.read), [true, true, false]);
  await setRead('n2', false);
  assert.deepEqual(db.dashboard_notifications.map(n => n.read), [false, false, false]);
});

test('khách thêm vào nhóm sau đó: thông báo mới hơn không bị xóa hay đánh dấu theo', async () => {
  await setRead('n1', true);
  assert.deepEqual(await list(), ['n2*', 'n9*']);
  await remove('n1');
  assert.deepEqual(await list(), ['n2*', 'n9*']);
});

test('lịch lẻ, và thông báo có lịch đã bị xóa: chỉ đụng đúng một thông báo', async () => {
  await remove('n9');
  assert.deepEqual(await list(), ['n2*']);
  db.dashboard_notifications.push({ id: 'n8', booking_id: 'mất', read: false, created_at: '2026-12-25T07:00:00Z' });
  await setRead('n8', true);
  assert.deepEqual(await list(), ['n2*', 'n8']);
  await remove('n8');
  assert.deepEqual(await list(), ['n2*']);
});

test('danh sách: báo nhóm còn bao nhiêu khách chưa hủy, kể cả khi còn 0 (#57)', async () => {
  const card = async () => (await (await fetch(base)).json()).find(n => n.id === 'n2').bookings;
  db.bookings[1].status = 'cancelled';
  assert.equal((await card()).active_guests, 1);
  assert.equal((await card()).num_guests, 1);
  db.bookings[0].status = 'cancelled';
  assert.equal((await card()).active_guests, 0);
});

test('đánh dấu thông báo đã bị xóa: trả 404 để máy kia biết mà bỏ thẻ (#57)', async () => {
  const res = await fetch(`${base}/khong-co/read`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{"read":true}' });
  assert.equal(res.status, 404);
});
