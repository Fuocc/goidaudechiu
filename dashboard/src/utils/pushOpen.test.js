// Bấm thông báo điện thoại mở đúng lịch: chạy service worker thật (public/sw.js) với trình duyệt giả
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import { inflateSync } from 'node:zlib';
import { cannotOpen, createPushOpen } from './pushOpen.js';

const SW = readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8');
const ORIGIN = 'https://spa.test';
const tick = () => new Promise(go => setTimeout(go, 5));

function phone({ ua = 'Android', pages = 0, noCache = false, hiccup = false } = {}) {
  const store = new Map(), on = {}, shown = [], opened = [], heard = [];
  const caches = { open: async () => { if (noCache) throw new Error('không có'); return { put: async (k, r) => { store.set(k, await r.json()); }, match: async k => (store.has(k) ? { json: async () => store.get(k) } : undefined), delete: async k => store.delete(k) }; } };
  const list = Array.from({ length: pages }, (_, i) => ({ url: `${ORIGIN}/x`, focused: false, visibilityState: 'hidden', n: i, focus: async () => { if (hiccup) throw new Error('x'); heard.push(['focus', i]); }, postMessage: m => heard.push(['msg', i, m.booking]) }));
  const self = { addEventListener: (t, f) => { on[t] = f; }, skipWaiting() {}, navigator: { userAgent: ua }, location: { origin: ORIGIN }, registration: { showNotification: async (title, o) => shown.push({ title, ...o }) } };
  vm.runInNewContext(SW, { self, caches, clients: { claim() {}, matchAll: async () => list, openWindow: async u => opened.push(u) }, Response, URL, Date, Math });
  const fire = async (type, e) => { let p; on[type]({ ...e, waitUntil: x => { p = x; } }); await p; };
  return { store, caches, shown, opened, heard, list,
    push: d => fire('push', { data: { json: () => JSON.parse(typeof d === 'string' ? d : JSON.stringify(d)), text: () => d } }),
    click: url => fire('notificationclick', { notification: { close() {}, data: { url } } }) };
}
function page(caches, href = `${ORIGIN}/`) {
  const on = {}; const w = { url: href, got: [], t: Date.now() };
  const win = { location: { href }, caches, history: { state: null, replaceState: (_s, _t, u) => { w.url = u; } },
    navigator: { serviceWorker: { addEventListener: (_t, f) => { on.message = f; } } }, document: { visibilityState: 'visible', addEventListener: (_t, f) => { on.visible = f; } } };
  const listen = createPushOpen({ win, now: () => w.t });
  return Object.assign(w, { listen: () => listen(id => w.got.push(id)), message: d => on.message({ data: d }), wake: () => on.visible() });
}

test('thông báo: lịch khác nhau xếp chồng, cùng lịch thì thay; một nút; Android không có logo thứ hai', async () => {
  const p = phone();
  await p.push({ title: 'A', body: 'b', url: '/?booking=1', tag: 'booking-1' });
  await p.push({ title: 'cũ', body: 'server cũ', url: '/' }); await p.push({ title: 'cũ', body: 'server cũ', url: '/' });
  await p.push('không phải json');
  assert.equal(new Set(p.shown.map(n => n.tag)).size, 4);
  assert.deepEqual([p.shown[0].tag, p.shown[0].renotify], ['booking-1', true]);
  assert.equal(JSON.stringify(p.shown[0].actions), '[{"action":"open","title":"Xem lịch"}]');
  assert.equal(p.shown[3].body, 'không phải json');
  const pc = phone({ ua: 'Windows' }); await pc.push({ title: 'A' });
  assert.equal(pc.shown[0].icon, '/favicon-256x256.png');
});
// Đọc hình nằm trong service worker: trả về kích thước và 4 kênh màu của từng điểm ảnh
function readPng(url) {
  const [head, body] = url.split(',');
  assert.equal(head, 'data:image/png;base64');
  const png = Buffer.from(body, 'base64'), parts = [];
  assert.equal(png.toString('latin1', 1, 4), 'PNG');
  const w = png.readUInt32BE(16), h = png.readUInt32BE(20), row = w * 4;
  assert.deepEqual([png[24], png[25], png[28]], [8, 6, 0]); // 8 bit, có độ trong suốt
  for (let at = 8; at < png.length; at += png.readUInt32BE(at) + 12) if (png.toString('latin1', at + 4, at + 8) === 'IDAT') parts.push(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)));
  const raw = inflateSync(Buffer.concat(parts)), out = Buffer.alloc(row * h);
  assert.equal(raw.length, h * (row + 1));
  for (let y = 0; y < h; y++) for (let i = 0; i < row; i++) {
    const a = i < 4 ? 0 : out[y * row + i - 4], b = y ? out[(y - 1) * row + i] : 0, c = y && i >= 4 ? out[(y - 1) * row + i - 4] : 0;
    const d = a + b - c, near = [a, b, c].reduce((m, v) => (Math.abs(d - v) < Math.abs(d - m) ? v : m));
    out[y * row + i] = raw[y * (row + 1) + 1 + i] + [0, a, b, (a + b) >> 1, near][raw[y * (row + 1)]];
  }
  return { w, h, at: (x, y) => [...out.subarray(y * row + x * 4, y * row + x * 4 + 4)], all: out };
}
test('Android: hình trong suốt nằm sẵn trong service worker, không phải tải (tải hỏng thì Chrome vẽ chữ "G")', async () => {
  const p = phone(); await p.push({ title: 'A' });
  const png = readPng(p.shown[0].icon);
  assert.deepEqual([png.w, png.h], [96, 96]);
  assert.ok(png.all.every(b => b === 0));
});
test('hình nhỏ trên thanh trạng thái: mèo trắng liếc sang phải, hai mắt và bốn góc trong suốt, không phải tải', async () => {
  const p = phone(); await p.push({ title: 'A' });
  const png = readPng(p.shown[0].badge), alpha = (x, y) => png.at(x, y)[3];
  assert.deepEqual([png.w, png.h], [96, 96]);
  for (const [x, y] of [[0, 0], [95, 0], [0, 95], [95, 95]]) assert.equal(alpha(x, y), 0, `góc ${x},${y}`);
  for (const [x, y] of [[48, 50], [72, 50]]) assert.equal(alpha(x, y), 0, `mắt ${x},${y}`);
  for (const [x, y] of [[24, 50], [60, 50], [48, 75], [16, 20], [80, 20]]) assert.deepEqual(png.at(x, y), [255, 255, 255, 255], `mặt và tai ${x},${y}`);
});
test('app đang đóng: mở đúng địa chỉ; trang mở lịch một lần và bỏ địa chỉ để tải lại không mở nữa', async () => {
  const p = phone(); await p.click('/?booking=b7');
  assert.deepEqual(p.opened, [`${ORIGIN}/?booking=b7`]);
  const w = page(p.caches, `${ORIGIN}/?booking=b7&x=1`);
  await tick(); assert.deepEqual(w.got, []); // chưa đăng nhập xong
  w.listen(); w.wake(); await tick();
  assert.deepEqual([w.got, w.url], [['b7'], '/?x=1']);
  const again = page(p.caches); again.listen(); await tick();
  assert.deepEqual(again.got, []);
});
test('iPhone mở app ở trang đầu thay vì đúng địa chỉ: vẫn mở được lịch', async () => {
  const p = phone({ ua: 'iPhone' }); await p.click('/?booking=b7');
  const w = page(p.caches); w.listen(); await tick();
  assert.deepEqual(w.got, ['b7']);
});
test('app đang mở: đưa lên trước, không tải lại trang, mở lịch đúng một lần; bấm lại sau đó thì mở lại', async () => {
  const p = phone({ pages: 2 }); p.list[1].visibilityState = 'visible';
  await p.click('/?booking=b7');
  assert.deepEqual([p.heard, p.opened], [[['focus', 1], ['msg', 1, 'b7']], []]);
  const w = page(p.caches); w.listen();
  w.message({ type: 'open-booking', booking: 'b7' }); w.wake(); await tick();
  assert.deepEqual([w.got, p.store.size], [['b7'], 0]);
  w.t += 6000; w.message({ type: 'open-booking', booking: 'b7' }); w.message({ type: 'khác' }); await tick();
  assert.deepEqual(w.got, ['b7', 'b7']);
});
test('app ngủ nên lỡ tin nhắn: mở lại là thấy; lần bấm cũ quá một phút thì thôi', async () => {
  for (const [late, want] of [[0, ['b7']], [61000, []]]) {
    const p = phone(); const w = page(p.caches); w.listen(); await tick();
    await p.click('/?booking=b7'); w.t = Date.now() + late; w.wake(); await tick();
    assert.deepEqual(w.got, want);
  }
});
test('không có Cache, không đưa app lên trước được, địa chỉ lạ, tin thử của server cũ', async () => {
  const p = phone({ noCache: true, pages: 1, hiccup: true }); await p.click('/?booking=b7');
  assert.deepEqual(p.opened, [`${ORIGIN}/?booking=b7`]);
  const w = page(p.caches, `${ORIGIN}/?booking=b7`); w.listen(); await tick(); assert.deepEqual(w.got, ['b7']);
  const q = phone(); await q.click('https://evil.test/?booking=1'); assert.deepEqual(q.opened, [ORIGIN]);
  const r = phone({ pages: 1 }); await r.click('/'); assert.deepEqual(r.heard, [['focus', 0]]);
});
test('không mở được lịch: chỉ nói "đã bị xóa" khi máy chủ báo không có lịch', () => {
  assert.deepEqual([404, 500, 503, undefined].map(s => /đã bị xóa/.test(cannotOpen(s))), [true, false, false, false]);
  assert.match(cannotOpen(undefined), /kiểm tra mạng/);
});
