// Đăng xuất một máy, tài khoản dùng chung (chủ 30/12): chạy đúng route /unsubscribe và /subscribe thật, supabase giả, không gửi push thật
const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

const db = { push_subscriptions: [], bookings: [], branches: [{ id: 'cn1', name: 'CN 1' }], employees: [], customers: [], services: [] };
function query(table) {
  const filters = []; let run = rows => rows.map(r => ({ ...r }));
  const q = {
    select: () => q, eq: (c, v) => { filters.push(r => r[c] === v); return q; }, in: (c, vs) => { filters.push(r => vs.includes(r[c])); return q; }, neq: (c, v) => { filters.push(r => r[c] !== v); return q; },
    delete: () => { run = (rows) => { db[table] = db[table].filter(r => !rows.includes(r)); }; return q; },
    upsert: async (row, { onConflict }) => { db[table] = [...db[table].filter(r => r[onConflict] !== row[onConflict]), { ...row }]; return { error: null }; },
    then: (ok, bad) => Promise.resolve().then(() => ({ data: run(db[table].filter(r => filters.every(f => f(r)))), error: null })).then(ok, bad)
  };
  return q;
}
const clientPath = require.resolve('../supabaseClient');
require.cache[clientPath] = { id: clientPath, filename: clientPath, loaded: true, exports: { from: query } };
const keys = require('web-push').generateVAPIDKeys();
Object.assign(process.env, { VAPID_SUBJECT: 'mailto:test@example.com', VAPID_PUBLIC_KEY: keys.publicKey, VAPID_PRIVATE_KEY: keys.privateKey });
const router = require('../routes/notifications');
const { createPushNews } = require('./pushNews');

test('hai máy chung một tài khoản, một máy đăng xuất: máy kia vẫn nhận; đăng nhập lại thì nhận lại', async () => {
  const app = express().use(express.json()).use((req, _res, next) => { req.auth = { id: 'chung', role: 'staff' }; next(); }).use('/n', router);
  const server = await new Promise((go) => { const s = app.listen(0, '127.0.0.1', () => go(s)); });
  const call = async (path, body) => assert.ok((await fetch(`http://127.0.0.1:${server.address().port}/n/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).ok);
  const signIn = name => call('subscribe', { subscription: { endpoint: `https://push/${name}`, keys: { p256dh: 'k', auth: 'k' } } }); // như useWebPush khi mở app
  const heard = async () => {
    const to = [];
    const b = { id: 'b1', status: 'confirmed', booking_date: '2026-12-30', start_time: '17:10:00', end_time: '18:10:00', branch_id: 'cn1', temporary_name: 'Lan Anh', created_at: '1' };
    db.bookings = [b];
    const news = createPushNews({ supabase: { from: query }, clock: () => Date.parse('2026-12-30T13:00:00+07:00'), setTimer: () => 0, clearTimer() {}, send: async (sub) => { to.push(sub.endpoint.slice(13)); } });
    news.note(b); await news.flush('b1');
    return to.sort();
  };
  try {
    await signIn('mai'); await signIn('vy');
    assert.deepEqual(new Set(db.push_subscriptions.map(s => s.user_id)), new Set(['chung']));
    assert.deepEqual(await heard(), ['mai', 'vy']);
    await call('unsubscribe', { endpoint: 'https://push/mai' });
    assert.deepEqual(await heard(), ['vy']);
    await signIn('mai');
    assert.deepEqual(await heard(), ['mai', 'vy']);
  } finally { server.close(); }
});
