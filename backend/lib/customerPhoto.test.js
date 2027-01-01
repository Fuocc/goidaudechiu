// Ảnh khách (#56): lưu, xem, xóa theo khách. Supabase giả trong bộ nhớ, không chạm kho thật
const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

process.env.CLERK_SECRET_KEY ||= 'sk_test_x'; process.env.CLERK_PUBLISHABLE_KEY ||= 'pk_test_x';
let db, store, ready, onUpload;
const query = () => {
  const only = []; let act = 'select', patch, one = false;
  const q = {
    select: () => q, order: () => q, single: () => { one = true; return q; }, maybeSingle: () => { one = true; return q; },
    eq: (_c, v) => { only.push(v); return q; },
    insert: ([r]) => { act = 'insert'; patch = r; return q; }, update: (p) => { act = 'update'; patch = p; return q; }, delete: () => { act = 'delete'; return q; },
    then: (ok, no) => Promise.resolve().then(() => {
      if (act === 'insert') { const r = { id: 'moi', ...patch }; db.push(r); return { data: r, error: null }; }
      const rows = db.filter(r => only.includes(r.id));
      if (act === 'update') { if (!ready && 'photo_at' in patch) return { data: null, error: { message: 'no column' } }; rows.forEach(r => Object.assign(r, patch)); }
      if (act === 'delete') db = db.filter(r => !rows.includes(r));
      return { data: one ? rows[0] || null : rows, count: 0, error: null };
    }).then(ok, no)
  };
  return q;
};
const no = { data: null, error: { message: 'Bucket not found' } };
const bucket = {
  upload: async (name, body, o) => { if (!ready) return no; assert.deepEqual([o.contentType, o.upsert], ['image/jpeg', true]); store.set(name, Buffer.from(body)); onUpload?.(); return { data: {}, error: null }; },
  download: async name => (ready && store.has(name) ? { data: new Blob([store.get(name)]), error: null } : no),
  remove: async (names) => { if (!ready) return no; names.forEach(n => store.delete(n)); return { data: [], error: null }; }
};
const client = require.resolve('../supabaseClient');
require.cache[client] = { id: client, filename: client, loaded: true, exports: { from: table => (table === 'bookings' ? { select: () => ({ eq: async () => ({ count: 0, error: null }) }) } : query()), storage: { from: (b) => { assert.equal(b, 'customer-photos'); return bucket; } } } };

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
let server, base;
test.before(async () => {
  const app = express().use(express.json({ limit: '100kb' })).use('/customers', require('../routes/customers'));
  app.use((err, _q, res, _n) => res.status(err.status || 500).json({ error: err.type }));
  await new Promise((go) => { server = app.listen(0, '127.0.0.1', go); });
  base = `http://127.0.0.1:${server.address().port}/customers`;
});
test.after(() => server.close());
test.beforeEach(() => { db = [{ id: 'k1', name: 'TEST · Lan' }]; store = new Map(); ready = true; onUpload = null; });
const put = (id, body, type = 'image/jpeg') => fetch(`${base}/${id}/photo`, { method: 'PUT', headers: { 'content-type': type }, body });

test('lưu ảnh rồi xem lại; gửi hai lần vẫn một file', async () => {
  const res = await put('k1', JPEG);
  assert.equal(res.status, 200);
  assert.ok((await res.json()).photo_at && db[0].photo_at);
  await put('k1', JPEG);
  assert.deepEqual([...store.keys()], ['k1.jpg']);
  const seen = await fetch(`${base}/k1/photo`);
  assert.deepEqual([seen.status, seen.headers.get('content-type'), Buffer.from(await seen.arrayBuffer())], [200, 'image/jpeg', JPEG]);
});
test('chỉ nhận JPEG thật, không quá 512 KB, của khách có thật', async () => {
  assert.equal((await put('k1', '<svg onload=alert(1)>')).status, 415, 'khai là JPEG mà không phải');
  assert.equal((await put('k1', JPEG, 'image/png')).status, 415);
  assert.equal((await put('k1', '{"a":1}', 'application/json')).status, 415);
  assert.equal((await put('k1', Buffer.concat([JPEG, Buffer.alloc(512 * 1024)]))).status, 413);
  assert.equal((await put('la', JPEG)).status, 404);
  assert.deepEqual([store.size, db[0].photo_at], [0, undefined]);
  for (const id of ['k1', 'la', '..%2Fk1']) assert.equal((await fetch(`${base}/${id}/photo`)).status, 404, id);
});
test('xóa khách thì xóa luôn ảnh; khách bị xóa đúng lúc đang gửi ảnh thì không để lại file', async () => {
  await put('k1', JPEG);
  assert.equal((await fetch(`${base}/k1`, { method: 'DELETE' })).status, 200);
  assert.deepEqual([db.length, store.size], [0, 0]);
  db = [{ id: 'k2', name: 'TEST · Tú' }];
  onUpload = () => { db = []; };
  assert.equal((await put('k2', JPEG)).status, 404);
  assert.equal(store.size, 0);
});
test('chưa chạy file SQL: lưu ảnh báo 503, còn tạo, xem và xóa khách vẫn như cũ', async () => {
  ready = false;
  assert.equal((await put('k1', JPEG)).status, 503);
  const made = await fetch(base, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'TEST · Mới', phone: '0900000009' }) });
  assert.equal(made.status, 201);
  assert.equal((await fetch(`${base}/k1`)).status, 200);
  assert.equal((await fetch(`${base}/k1`, { method: 'DELETE' })).status, 200);
});
test('ảnh khách cần đăng nhập, kể cả xem; không có đường khác', () => {
  const { requiredRoleFor } = require('../middleware/security');
  assert.deepEqual(['GET', 'PUT', 'DELETE', 'POST'].map(m => requiredRoleFor(m, '/customers/k1/photo')), ['staff', 'staff', 'admin', 'admin']);
});
