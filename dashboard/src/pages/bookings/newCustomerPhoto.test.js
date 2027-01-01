// Vẽ thật màn "Thêm khách hàng mới" và "Chọn khách hàng" (jsdom): khay ảnh, ảnh chỉ gửi sau khi khách đã lưu (#56)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';

const tick = ms => new Promise(go => setTimeout(go, ms));
let vite, dom, React, createRoot, Screen, Picker, Confirm, Toasts, lib;
before(async () => {
  dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/', pretendToBeVisual: true });
  const w = dom.window;
  w.matchMedia = q => ({ matches: /max-width/.test(q), addEventListener() {}, removeEventListener() {} });
  w.ResizeObserver = w.IntersectionObserver = class { observe() {} disconnect() {} unobserve() {} };
  w.Element.prototype.scrollTo = w.Element.prototype.scrollIntoView = w.scrollTo = () => {};
  w.Element.prototype.getAnimations = () => [];
  w.Element.prototype.animate = () => { const a = { cancel() {}, finish() {} }; setTimeout(() => a.onfinish?.(), 0); return a; };
  for (const k of ['window', 'document', 'navigator', 'matchMedia', 'ResizeObserver', 'IntersectionObserver', 'HTMLElement', 'Element', 'Node', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'localStorage', 'sessionStorage'])
    Object.defineProperty(globalThis, k, { value: k === 'window' ? w : typeof w[k] === 'function' && /^(get|request|cancel)/.test(k) ? w[k].bind(w) : w[k], configurable: true, writable: true });
  React = (await import('react')).default;
  ({ createRoot } = await import('react-dom/client'));
  vite = await createServer({ root: new URL('../../..', import.meta.url).pathname, server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
  Screen = (await vite.ssrLoadModule('/src/pages/bookings/CreateCustomerScreen.jsx')).default;
  Picker = (await vite.ssrLoadModule('/src/pages/bookings/CustomerPickerScreen.jsx')).default;
  lib = await vite.ssrLoadModule('/src/pages/bookings/customerPhoto.js');
  Toasts = (await import('react-toastify')).ToastContainer;
  Confirm = (await vite.ssrLoadModule('/src/components/ConfirmDialog.jsx')).ConfirmProvider;
});
after(async () => { await vite?.close(); dom?.window.close(); });

async function form({ find = async () => [], save = async d => ({ id: 'moi', ...d }), savePhoto = async () => {}, shrink = async f => new Blob([`nhỏ ${f.name}`]) } = {}) {
  const w = dom.window, box = w.document.body.appendChild(w.document.createElement('div')), log = [];
  const { toast } = await import('react-toastify');
  toast.dismiss(); toast.clearWaitingQueue?.();
  const root = createRoot(box);
  root.render(React.createElement(Confirm, null, React.createElement(Screen, {
    open: true, query: { name: 'Chị Thử', phone: '0900000001' }, find, shrink, onClose: () => log.push('đóng'), onSaved: c => log.push(`xong ${c.id}`),
    save: async (d) => { log.push('tạo'); return save(d); }, savePhoto: async (id, b) => { log.push(`ảnh ${id} ${await b.text()}`); return savePhoto(id, b); }
  }), React.createElement(Toasts)));
  await tick(60);
  const buttons = () => [...box.querySelectorAll('.ebs-ov .eb-qa-row')].map(b => b.textContent);
  const click = async (el) => { el.click(); await tick(60); };
  const s = {
    box, log, buttons, tap: text => click([...w.document.querySelectorAll('button')].find(b => b.textContent === text)), pencil: () => click(box.querySelector('[aria-label="Đổi ảnh"]')),
    open: () => !!box.querySelector('.ebs-ov.open'), shown: () => box.querySelector('.cf-av img')?.getAttribute('src') || (box.querySelector('.cf-av > svg') ? 'hình người' : '?'),
    pick: async (name, which = 1) => {
      const input = box.querySelectorAll('input[type=file]')[which];
      Object.defineProperty(input, 'files', { value: [{ name }], configurable: true });
      Object.defineProperty(input, 'value', { value: '', writable: true, configurable: true });
      input.dispatchEvent(new w.Event('change', { bubbles: true }));
      await tick(60);
    },
    submit: async () => { box.querySelector('form').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); await tick(150); },
    said: () => [...box.querySelectorAll('.b2-toast-t')].map(e => e.textContent), end: () => { root.unmount(); box.remove(); }
  };
  return s;
}

test('bút chì mở khay không tiêu đề, không nút dưới, không viền; "Xóa ảnh" chỉ hiện khi đã có ảnh', async () => {
  const s = await form();
  assert.equal(s.shown(), 'hình người');
  await s.pencil();
  assert.deepEqual(s.buttons(), ['Chụp ảnh', 'Chọn từ thư viện']);
  assert.deepEqual([s.box.querySelectorAll('.ebs-ov .ebs-head, .ebs-ov .ebs-cta').length, s.box.querySelectorAll('.eb-qa-grp').length, !!s.box.querySelector('.eb-qa-grp.plain')], [0, 1, true]);
  const inputs = [...s.box.querySelectorAll('input[type=file]')], opened = [];
  inputs.forEach((el, i) => { el.click = () => opened.push(i); });
  await s.tap('Chụp ảnh'); await s.tap('Chọn từ thư viện');
  assert.deepEqual([opened, inputs.map(el => [el.accept, el.getAttribute('capture')])], [[0, 1], [['image/*', 'environment'], ['image/*', null]]]);
  await s.pick('a.jpg', 0);
  assert.match(s.shown(), /^blob:/);
  assert.equal(s.open(), false, 'chọn xong khay đóng');
  await tick(450);
  await s.pencil();
  assert.deepEqual([s.buttons(), s.box.querySelector('.eb-qa-row.danger').textContent], [['Chụp ảnh', 'Chọn từ thư viện', 'Xóa ảnh'], 'Xóa ảnh']);
  await s.tap('Xóa ảnh');
  assert.deepEqual([s.shown(), s.open()], ['hình người', false]);
  await s.submit();
  assert.deepEqual(s.log, ['tạo', 'xong moi'], 'ảnh đã xóa thì không gửi');
  s.end();
});
test('ảnh chỉ gửi sau khi khách đã lưu, và form không chờ ảnh', async () => {
  const s = await form({ savePhoto: () => new Promise(() => {}) });
  await s.pick('a.jpg');
  await s.pick('b.jpg');
  assert.deepEqual(s.log, []);
  await s.submit();
  assert.deepEqual([s.log, s.said()], [['tạo', 'xong moi', 'ảnh moi nhỏ b.jpg'], []]);
  s.end();
});
test('gửi ảnh lỗi: khách vẫn lưu, một lần, và nói ảnh chưa lưu', async () => {
  const s = await form({ savePhoto: async () => { throw new Error('mất mạng'); } });
  await s.pick('a.jpg');
  await s.submit();
  assert.deepEqual([s.log, s.said()], [['tạo', 'xong moi', 'ảnh moi nhỏ a.jpg'], ['Đã lưu Chị Thử, nhưng chưa lưu được ảnh']]);
  s.end();
});
test('lưu khách mất trả lời rồi bấm lại: không tạo hai lần, ảnh gửi cho khách đã lưu', async () => {
  const db = [];
  const s = await form({ find: async () => db, save: async (d) => { db.push({ id: 'moi', ...d }); throw new Error('Failed to fetch'); } });
  await s.pick('a.jpg');
  await s.submit();
  assert.deepEqual([s.log, /^blob:/.test(s.shown())], [['tạo'], true], 'ảnh còn nguyên để bấm lại');
  await s.submit();
  assert.deepEqual(s.log, ['tạo', 'xong moi', 'ảnh moi nhỏ a.jpg']);
  s.end();
});
test('số đã có và chọn khách đó: không đè ảnh của hồ sơ có sẵn, nói là ảnh chưa lưu', async () => {
  const s = await form({ find: async () => [{ id: 'cu', name: 'Chị Cũ', phone: '0900000001' }] });
  await s.pick('a.jpg');
  await s.submit();
  await s.tap('Chọn khách này');
  await tick(100);
  assert.deepEqual([s.log, s.said()], [['xong cu'], ['Khách này đã có sẵn, ảnh mới chưa được lưu']]);
  s.end();
});
test('file không mở được thì nói; ảnh đang có giữ nguyên. Đã chọn ảnh mà quay lại thì hỏi trước', async () => {
  const s = await form({ shrink: async (f) => { if (f.name === 'hỏng') throw new Error('x'); return new Blob(['ok']); } });
  await s.pick('a.jpg');
  const was = s.shown();
  await s.pick('hỏng');
  assert.deepEqual([s.shown(), s.said()], [was, ['Không mở được ảnh này, chọn ảnh khác nhé']]);
  s.box.querySelector('.ss-back').click();
  await tick(80);
  assert.ok(/Bỏ khách này\?/.test(dom.window.document.body.textContent));
  assert.deepEqual(s.log, []);
  s.end();
});
test('bấm Lưu khi ảnh còn đang thu nhỏ: chờ ảnh', async () => {
  let done;
  const s = await form({ shrink: () => new Promise((go) => { done = go; }) });
  await s.pick('a.jpg');
  await s.submit();
  assert.deepEqual(s.log, []);
  done(new Blob(['nhỏ']));
  await tick(150);
  assert.deepEqual(s.log, ['tạo', 'xong moi', 'ảnh moi nhỏ']);
  s.end();
});

test('gửi ảnh: rớt mạng thì tự gửi lại một lần; máy chủ từ chối thì thôi', async () => {
  const run = async (errors) => { let n = 0; const ok = await lib.sendPhoto('k', 'x', async () => { const e = errors[n++]; if (e) throw e; return {}; }).then(() => true, () => false); return [ok, n]; };
  const net = new Error('x'), refused = Object.assign(new Error('x'), { status: 415 }), busy = Object.assign(new Error('x'), { status: 503 });
  assert.deepEqual([await run([]), await run([net]), await run([busy, busy]), await run([refused])], [[true, 1], [true, 2], [false, 2], [false, 1]]);
});
test('thu nhỏ: cắt vuông ở giữa, vẽ lại 320 × 320 thành JPEG', async () => {
  const calls = [], old = { Image: globalThis.Image, create: document.createElement };
  globalThis.Image = class { naturalWidth = 4000; naturalHeight = 3000; async decode() {} };
  document.createElement = () => ({ getContext: () => ({ fillRect() {}, drawImage: (_i, ...a) => calls.push(a) }), toBlob: (cb, type) => cb(new Blob(['x'], { type })) });
  try {
    assert.equal((await lib.shrinkPhoto(new Blob(['to']))).type, 'image/jpeg');
    assert.deepEqual(calls, [[500, 0, 3000, 3000, 0, 0, 320, 320]]);
  } finally { globalThis.Image = old.Image; document.createElement = old.create; }
});

test('"Chọn khách hàng": có ảnh thì hiện ảnh, chưa có hoặc tải lỗi thì chữ cái đầu; tải một lần', async () => {
  const real = globalThis.fetch, asked = [];
  globalThis.fetch = async (url) => { asked.push(String(url).split('/customers')[1]); return /hong/.test(url) ? new Response('{}', { status: 404 }) : new Response('ảnh'); };
  const box = document.body.appendChild(document.createElement('div')), root = createRoot(box);
  const rows = [{ id: 'co', name: 'Lan', photo_at: '2027-01-01' }, { id: 'khong', name: 'Tú' }, { id: 'hong', name: 'Mai', photo_at: '2027-01-01' }];
  const draw = open => root.render(React.createElement(Picker, { open, search: async () => rows, onClose() {}, onPick() {}, onWalkIn() {}, onNew() {} }));
  try {
    draw(true); await tick(400);
    const seen = () => [...box.querySelectorAll('.ss-people .ss-av')].map(a => (a.querySelector('img') ? 'ảnh' : a.textContent));
    assert.deepEqual(seen(), ['ảnh', 'T', 'M']);
    draw(false); await tick(60); draw(true); await tick(400);
    assert.deepEqual(asked, ['/co/photo', '/hong/photo']);
  } finally { globalThis.fetch = real; root.unmount(); box.remove(); }
});
