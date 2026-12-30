import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stopPushHere } from './pushSignOut.js';

const phone = ({ on = true, stuck = false } = {}) => {
  const p = { local: 0 };
  const sub = { endpoint: 'https://push/1', unsubscribe: async () => { p.local++; if (stuck) await new Promise(() => {}); return true; } };
  p.nav = { serviceWorker: { getRegistration: async () => ({ pushManager: { getSubscription: async () => (on ? sub : null) } }) } };
  return p;
};
const run = async (p, send) => { const t = Date.now(); await stopPushHere(send, { nav: p.nav, ms: 40, localMs: 40 }); return Date.now() - t; };

test('đăng xuất: xóa máy này trên máy chủ, giữ đăng ký trong máy để đăng nhập lại là có ngay', async () => {
  const p = phone(), sent = [];
  await run(p, async (url, o) => { sent.push([url, o.method, JSON.parse(o.body).endpoint]); });
  assert.deepEqual([sent, p.local], [[['/notifications/unsubscribe', 'POST', 'https://push/1']], 0]);
});
test('máy chủ lỗi hoặc không trả lời: hủy ngay trên máy, không treo việc đăng xuất', async () => {
  const failed = phone(); await run(failed, async () => { throw new Error('403'); });
  const silent = phone(); const took = await run(silent, () => new Promise(() => {}));
  const stuck = phone({ stuck: true }); const both = await run(stuck, () => new Promise(() => {}));
  assert.deepEqual([failed.local, silent.local, stuck.local], [1, 1, 1]);
  assert.ok(took < 300 && both < 400);
});
test('chưa bật thông báo, trình duyệt không hỗ trợ, service worker treo: đăng xuất như thường', async () => {
  let sent = 0; const send = async () => { sent++; };
  await run(phone({ on: false }), send);
  await run({ nav: {} }, send);
  await run({ nav: { serviceWorker: { getRegistration: () => new Promise(() => {}) } } }, send);
  assert.equal(sent, 0);
});
