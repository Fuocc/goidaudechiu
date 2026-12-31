// Vẽ thật màn Lịch nhóm (jsdom): dòng gõ tắt đang lưu, hoặc còn câu hỏi "đã có lịch", mà máy khác đổi danh sách khách.
// Trước đây cả app trắng tới khi tải lại (code review 31/12).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';

const S = (id, minutes) => ({ id, name: `Dịch vụ ${id}`, duration_minutes: minutes, price: 1000, is_active: true, shortcodes: [id] });
const services = [S('goi', 60), S('yvn', 30)];
const guest = (id, name, more = {}) => ({ id, group_booking_id: 'G', branch_id: 'B1', booking_date: '2027-01-05', start_time: '15:00:00', end_time: '16:00:00', status: 'confirmed',
  service_id: 'goi', services: services[0], service_list: [{ ...services[0], service_id: 'goi' }], created_at: `2026-01-01T00:00:0${id}`, notes: '', customers: null, temporary_name: name, employee_id: null, ...more });
const two = [guest('1', 'Khách Một'), guest('2', 'Khách Hai')], third = guest('3', 'Khách Ba');
const tick = ms => new Promise(go => setTimeout(go, ms));
let vite, dom, React, createRoot, Screen, Confirm;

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
  Screen = (await vite.ssrLoadModule('/src/pages/bookings/EditBookingScreen.jsx')).default;
  Confirm = (await vite.ssrLoadModule('/src/components/ConfirmDialog.jsx')).ConfirmProvider;
});
after(async () => { await vite?.close(); dom?.window.close(); });

// Gõ "yvn" rồi Enter; onGuestCodes (lưu) đứng yên tới khi done(). refresh(khách) = lần cập nhật từ máy khác
async function typeAndHold({ ask = false } = {}) {
  const w = dom.window, box = w.document.body.appendChild(w.document.createElement('div')), errors = [], jobs = [];
  let done, members = two;
  const root = createRoot(box, { onUncaughtError: e => errors.push(e.message) });
  const draw = () => root.render(React.createElement(Confirm, null, React.createElement(Screen, {
    group: true, booking: members[0], members, services, lookup: id => services.find(s => s.id === id) || null, employees: [], schedules: [], dayBookings: members, loadedDate: '2027-01-05', busy: false, isModified: false,
    edit: { ...members[0], start_time: '15:00', end_time: '16:00', service_ids: ['goi'], employee_id: '' }, searchCustomers: async () => [], loadDay: async () => [], onSave: async () => true, onEditChange() {}, onClose() {},
    onGuestCodes: (list, askers) => { jobs.push(list.map(j => [j.id, j.codes.ids])); return ask ? askers.conflict([{ type: 'no_bed' }], {}, { guest: { name: 'Khách Một', start: '15:00', end: '16:30' }, canPickStaff: false }).then(r => !!r) : new Promise(go => { done = go; }); }
  })));
  draw();
  await tick(60);
  const field = box.querySelector('.eb-name textarea');
  field.focus();
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value').set.call(field, 'Khách Một yvn');
  field.setSelectionRange(field.value.length, field.value.length);
  field.dispatchEvent(new w.Event('input', { bubbles: true }));
  await tick(60);
  field.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  for (let n = 0; n < 50 && !jobs.length; n++) await tick(20);
  await tick(60);
  return { box, errors, jobs, done: () => done?.(true), refresh: async (list) => { members = list; draw(); await tick(80); },
    shown: () => [...box.querySelectorAll('.eb-guest')].map(g => [...g.querySelectorAll('.se-nm')].map(x => { const c = x.cloneNode(true); c.querySelectorAll('.sweep-say').forEach(e => e.remove()); return c.textContent; })), close: () => root.unmount() };
}
const PLAIN = ['Dịch vụ goi'], MORE = ['Dịch vụ goi', 'Dịch vụ yvn'];

for (const ask of [false, true]) {
  const when = ask ? 'đang hỏi "đã có lịch"' : 'đang lưu';
  test(`${when}, máy khác thêm khách → màn còn nguyên, khách mới giữ dịch vụ của mình`, async () => {
    const s = await typeAndHold({ ask });
    assert.deepEqual(s.jobs, [[['1', ['yvn']], ['2', ['yvn']]]], 'chỉ lưu cho hai khách lúc Enter');
    assert.deepEqual(s.shown(), [MORE, MORE]);
    if (ask) assert.match(dom.window.document.body.textContent, /Chọn giờ khác/);
    await s.refresh([...two, third]);
    assert.deepEqual(s.errors, []);
    assert.deepEqual(s.shown(), [MORE, MORE, PLAIN]);
    s.done();
    s.close();
  });
}
test('đang lưu, khách đầu vừa xong ở máy khác → phần xem trước vẫn đúng khách, không dồn sang người khác', async () => {
  const s = await typeAndHold();
  await s.refresh([{ ...two[0], status: 'completed' }, two[1], third]);
  assert.deepEqual(s.errors, []);
  assert.deepEqual(s.shown().at(-1), PLAIN);
  assert.ok(s.shown().some(x => x.length === 2));
  s.done();
  s.close();
});
