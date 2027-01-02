// Vẽ thật màn "Chọn khách hàng" (jsdom), gõ vào ô tìm như nhân viên: "2138" không ra ai (chủ 2/1)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';

const tick = ms => new Promise(go => setTimeout(go, ms));
let vite, dom, React, createRoot, Picker;
before(async () => {
  dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/', pretendToBeVisual: true });
  const w = dom.window;
  w.matchMedia = q => ({ matches: /max-width/.test(q), addEventListener() {}, removeEventListener() {} });
  w.ResizeObserver = w.IntersectionObserver = class { observe() {} disconnect() {} unobserve() {} };
  w.Element.prototype.scrollTo = w.Element.prototype.scrollIntoView = w.scrollTo = () => {};
  for (const k of ['window', 'document', 'navigator', 'matchMedia', 'ResizeObserver', 'IntersectionObserver', 'HTMLElement', 'Element', 'Node', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'localStorage', 'sessionStorage'])
    Object.defineProperty(globalThis, k, { value: k === 'window' ? w : typeof w[k] === 'function' && /^(get|request|cancel)/.test(k) ? w[k].bind(w) : w[k], configurable: true, writable: true });
  React = (await import('react')).default;
  ({ createRoot } = await import('react-dom/client'));
  vite = await createServer({ root: new URL('../../..', import.meta.url).pathname, server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
  Picker = (await vite.ssrLoadModule('/src/pages/bookings/CustomerPickerScreen.jsx')).default;
});
after(async () => { await vite?.close(); dom?.window.close(); });

// answer(chữ tìm) → Response của GET /customers
async function picker(answer, props = {}, first = 330) {
  const real = globalThis.fetch, asked = [];
  globalThis.fetch = async (url) => { const q = new URLSearchParams(String(url).split('?')[1]).get('search') || ''; asked.push(q); return answer(q); };
  const box = document.body.appendChild(document.createElement('div')), root = createRoot(box);
  const draw = () => root.render(React.createElement(Picker, { open: true, onClose() {}, onPick() {}, onWalkIn() {}, onNew() {}, ...props }));
  draw();
  await tick(first);
  const input = box.querySelector('input');
  return {
    asked, type: async (text, wait = 330) => { Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(input, text); input.dispatchEvent(new dom.window.Event('input', { bubbles: true })); await tick(wait); },
    names: () => [...box.querySelectorAll('.ss-people .ss-nm')].map(e => e.textContent), bars: () => [...box.querySelectorAll('.ss-bars .ss-wait')].length, out: () => !!box.querySelector('.ss-bars.out'), busy: () => box.querySelector('.ss-people').getAttribute('aria-busy') === 'true',
    fades: () => [...box.querySelectorAll('.ss-people > .ss-person')].map(e => (e.classList.contains('in') ? e.style.getPropertyValue('--d') : null)), read: () => box.querySelector('[role=status]').textContent,
    again: async (more, wait) => { Object.assign(props, more); draw(); await tick(wait); }, says: () => box.querySelector('.ss-empty')?.textContent ?? null,
    end: () => { globalThis.fetch = real; root.unmount(); box.remove(); }
  };
}
const ok = (...rows) => new Response(JSON.stringify({ data: rows, limited: false }));
const MAI = { id: 'm', name: 'Chị Mai', phone: '0911 213 800' };

test('gõ "2138" vào ô trống, hoặc sau tên điền sẵn, đều ra khách có số đó', async () => {
  const s = await picker(q => (q === '2138' ? ok(MAI) : ok()));
  await s.type('2138');
  assert.deepEqual([s.names(), s.asked], [['Chị Mai'], ['', '2138']]);
  s.end();
  const t = await picker(q => (q === '2138' ? ok(MAI) : ok()), { query: 'Khách Một' });
  await t.type('Khách Một 2138');
  assert.deepEqual(t.names(), ['Chị Mai']);
  t.end();
});
const TU = { id: 't', name: 'Anh Tú', phone: '0900 000 222' };
const later = () => { const go = []; return { go, answer: () => new Promise((r) => { go.push(r); }) }; };
const NONE = 'Không có khách hàng nào khớp', FAIL = 'Chưa tìm được, kéo xuống để thử lại';

test('không có ai và tìm lỗi là hai câu khác nhau; gõ lại thì tìm lại', async () => {
  let mode = 'none';
  const s = await picker(() => (mode === 'none' ? ok() : mode === 'ok' ? ok(MAI) : new Response('{}', { status: 500 })));
  assert.equal(s.says(), NONE);
  mode = 'fail';
  await s.type('213');
  assert.equal(s.says(), FAIL);
  mode = 'ok';
  await s.type('2138');
  assert.deepEqual([s.names(), s.says()], [['Chị Mai'], null]);
  s.end();
});
// Chủ 2/1: "I want a skeleton list loading, like our homescreen."
test('mở màn: vạch xám sau 150ms, rồi biến thành dòng thật từ trên xuống; trình đọc màn hình chỉ nghe "Đang tìm"', async () => {
  const w = later(), s = await picker(w.answer, {}, 80);
  assert.deepEqual([s.bars(), s.says(), s.busy()], [0, null, true], 'chưa tới 150ms thì chưa có gì');
  await tick(150);
  assert.deepEqual([s.bars(), s.says(), s.out(), s.read()], [5, null, false, 'Đang tìm khách hàng']);
  w.go.at(-1)(ok(MAI, TU));
  await tick(50);
  assert.deepEqual([s.names(), s.bars(), s.out(), s.fades(), s.busy(), s.read()], [['Chị Mai', 'Anh Tú'], 5, true, ['0ms', '45ms'], false, '']);
  await tick(750);
  assert.equal(s.bars(), 0);
  s.end();
});
test('dữ liệu về nhanh: không có vạch xám, các dòng chỉ hiện dần; danh sách dài thì dòng cuối không quá 400ms', async () => {
  const s = await picker(() => ok(...Array.from({ length: 20 }, (_, i) => ({ id: `k${i}`, name: `K${i}` }))), {}, 100);
  assert.deepEqual([s.bars(), s.fades()[1], s.fades().at(-1)], [0, '45ms', '400ms']);
  await tick(150);
  assert.equal(s.bars(), 0);
  s.end();
});
test('đang có dòng mà gõ tiếp: giữ các dòng cũ tới khi có kết quả, không vạch xám, không hiện dần lại', async () => {
  const w = later(), s = await picker(q => (q ? w.answer() : ok(MAI, TU)));
  await s.type('T', 500);
  assert.deepEqual([s.names(), s.bars()], [['Chị Mai', 'Anh Tú'], 0]);
  w.go[0](ok(TU, { id: 'x', name: 'Tuyết' }));
  await tick(40);
  assert.deepEqual([s.names(), s.bars(), s.fades()], [['Anh Tú', 'Tuyết'], 0, [null, null]]);
  s.end();
});
test('sau khi không có ai: gõ tiếp thì câu đó ở lại tới lúc vạch xám hiện, rồi tới kết quả', async () => {
  const w = later(), s = await picker(q => (q ? w.answer() : ok()));
  await s.type('M', 60);
  assert.deepEqual([s.says(), s.bars()], [NONE, 0]);
  await tick(270);
  assert.deepEqual([s.says(), s.bars()], [null, 5]);
  w.go[0](ok());
  await tick(40);
  assert.deepEqual([s.says(), s.out()], [NONE, true]);
  s.end();
});
test('mở lại cho khách khác: không thoáng thấy danh sách của lần trước, không tìm chữ cũ', async () => {
  const w = later(), s = await picker(q => (q === 'Tú' ? w.answer() : ok(MAI)), { query: 'Mai' });
  assert.deepEqual(s.names(), ['Chị Mai']);
  await s.again({ open: false }, 60);
  await s.again({ open: true, query: 'Tú' }, 250);
  assert.deepEqual([s.names(), s.bars(), s.asked], [[], 5, ['Mai', 'Tú']]);
  s.end();
});
test('máy chủ im lặng quá lâu thì nói chưa tìm được, không chờ mãi', async () => {
  const s = await picker(() => new Promise(() => {}), { limit: 250 });
  assert.equal(s.says(), FAIL);
  s.end();
});
