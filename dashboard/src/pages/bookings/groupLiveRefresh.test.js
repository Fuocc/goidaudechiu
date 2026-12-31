// Vẽ thật màn Lịch nhóm (jsdom): dòng gõ tắt đang lưu, hoặc còn câu hỏi "đã có lịch", mà máy khác đổi danh sách khách.
// Trước đây cả app trắng tới khi tải lại (code review 31/12).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';

const S = (id, minutes) => ({ id, name: `Dịch vụ ${id}`, duration_minutes: minutes, price: 1000, is_active: true, shortcodes: [id] });
const services = [S('goi', 60), S('yvn', 30), S('mat', 20), S('ydc', 40), S('goi2', 15)];
const guest = (id, name, more = {}) => ({ id, group_booking_id: 'G', branch_id: 'B1', booking_date: '2027-01-05', start_time: '15:00:00', end_time: '16:00:00', status: 'confirmed',
  service_id: 'goi', services: services[0], service_list: [{ ...services[0], service_id: 'goi' }], created_at: `2026-01-01T00:00:0${id}`, notes: '', customers: null, temporary_name: name, employee_id: null, ...more });
const two = [guest('1', 'Khách Một'), guest('2', 'Khách Hai')], third = guest('3', 'Khách Ba');
const tick = ms => new Promise(go => setTimeout(go, ms));
let vite, dom, React, createRoot, Screen, Confirm, Toasts;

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
  Toasts = (await import('react-toastify')).ToastContainer;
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
  }), React.createElement(Toasts)));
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

// "Lan 1ydc": hỏi "Làm cho khách nào?", trong lúc đó máy khác đổi nhóm. Nút ghi ai thì người đó nhận (tester 31/12).
// Màn thật; lưu bằng đúng handleGuestCodes của Bookings.jsx với máy chủ giả
import fs from 'node:fs';
import * as auto from './autoSave.js';
import * as codes from './nameCodes.js';
import { savedPayload } from './contactSave.js';
import { initialServiceIds, sameList } from './serviceList.js';
import { runWithPrompts } from './editBooking.js';
const jsx = fs.readFileSync(new URL('../Bookings.jsx', import.meta.url), 'utf8');
const saver = (rows, toasts, got) => {
  const env = { ...auto, ...codes, savedPayload, initialServiceIds, sameList, runWithPrompts, services, employees: [], bookingsRef: rows, run: (_k, fn) => fn(), useRef: current => ({ current }), serviceLookup: () => () => null, placementToast: () => 'Đã thêm dịch vụ',
    seenBase: { baseFor: b => b.id, landed() {} }, loadBookings() {}, phoneToast: t => toasts.push(t), describeError: e => e.message, needsReload: () => false, takeSaved() {},
    updateBooking: async (id, p) => { got.push([rows.current.find(b => b.id === id).temporary_name, p.service_ids.filter(s => s !== 'goi').join('+')]); return { id }; } };
  return new Function(...Object.keys(env), `${jsx.slice(jsx.indexOf('  const handleGuestCodes ='), jsx.indexOf('  // Trả phần đặt lịch của một khách về'))}\nreturn saveGuestLine;`)(...Object.values(env));
};
async function askThen(status, text, change, button) {
  const names = { a: 'Lan', b: 'Sen', c: 'Tú', d: 'Mây' }, rows = { current: Object.keys(status).map(id => guest(id, names[id], { status: status[id] })) };
  const w = dom.window, box = w.document.body.appendChild(w.document.createElement('div')), errors = [], toasts = [], got = [], lines = [];
  const root = createRoot(box, { onUncaughtError: e => errors.push(e.message) }), save = saver(rows, toasts, got);
  const draw = () => root.render(React.createElement(Confirm, null, React.createElement(Screen, {
    group: true, booking: rows.current[0], members: rows.current, services, lookup: id => services.find(s => s.id === id) || null, employees: [], schedules: [], dayBookings: rows.current, loadedDate: '2027-01-05', busy: false, isModified: false,
    edit: { ...rows.current[0], start_time: '15:00', end_time: '16:00', service_ids: ['goi'], employee_id: '' }, searchCustomers: async () => [], loadDay: async () => [], onSave: async () => true, onEditChange() {}, onClose() {}, onGuestCodes: save, onLineSaved: l => lines.push(l) }), React.createElement(Toasts)));
  draw();
  await tick(60);
  const field = box.querySelector('.eb-name textarea');
  field.focus();
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value').set.call(field, text);
  field.setSelectionRange(text.length, text.length);
  field.dispatchEvent(new w.Event('input', { bubbles: true }));
  await tick(60);
  field.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  await tick(80);
  rows.current = rows.current.map(b => (change[b.id] ? { ...b, status: change[b.id] } : b));
  draw();
  await tick(80);
  const buttons = [...w.document.querySelectorAll('.ebs button')].filter(b => b.textContent);
  buttons.find(b => b.textContent === button)?.click();
  for (let n = 0; n < 60 && !lines.length; n++) await tick(20);
  await tick(60);
  const field2 = box.querySelector('.eb-name textarea').value, back = box.querySelector('.eb-back');
  const out = { said: [...box.querySelectorAll('.b2-toast-t')].map(e => e.textContent), buttons: buttons.map(b => b.textContent), got: [...got], field: field2, placed: lines.map(l => l.placed?.text).filter(Boolean), errors };
  back.click(); // rời màn: dòng còn trong ô không được tự gửi sang khách khác
  await tick(120);
  root.unmount();
  return { ...out, late: got.slice(out.got.length) };
}
const on = 'confirmed', off = 'cancelled', done = 'completed';
test('"Lan 1yvn", Sen được khôi phục lúc đang hỏi: bấm Tú thì Tú nhận', async () => {
  const r = await askThen({ a: on, b: off, c: on, d: on }, 'Lan 1yvn', { b: on }, 'Tú');
  assert.deepEqual([r.errors, r.buttons, r.got, r.field], [[], ['Lan', 'Tú', 'Mây', 'Mỗi khách đều có'], [['Tú', 'yvn']], 'Lan']);
});
test('"Lan 1yvn", Sen vừa xong lúc đang hỏi: bấm Tú thì Tú nhận', async () => {
  const r = await askThen({ a: on, b: on, c: on }, 'Lan 1yvn', { b: done }, 'Tú');
  assert.deepEqual([r.errors, r.got, r.field], [[], [['Tú', 'yvn']], 'Lan']);
});
test('"Lan 1yvn", chọn đúng Sen mà Sen vừa xong: không lưu cho ai, nói tên, dòng còn trong ô', async () => {
  const r = await askThen({ a: on, b: on, c: on }, 'Lan 1yvn', { b: done }, 'Sen');
  assert.deepEqual([r.errors, r.got, r.said, r.field, r.late], [[], [], ['Chưa lưu cho Sen (đã xong): Dịch vụ yvn'], 'Lan 1yvn', []]);
});
test('"Lan 1yvn 1mat", Sen được khôi phục: nút ghi "Lan, Tú" thì đúng Lan và Tú nhận', async () => {
  const r = await askThen({ a: on, b: off, c: on, d: on }, 'Lan 1yvn 1mat', { b: on }, 'Lần lượt: Lan, Tú');
  assert.deepEqual([r.errors, r.got, r.field], [[], [['Lan', 'yvn'], ['Tú', 'mat']], 'Lan']);
});
test('"Lan 1yvn 1mat", Sen vừa xong: nút ghi "Lan, Sen" thì Lan nhận, nói phần của Sen chưa lưu, ô không còn mã nào', async () => {
  const r = await askThen({ a: on, b: on, c: on }, 'Lan 1yvn 1mat', { b: done }, 'Lần lượt: Lan, Sen');
  assert.deepEqual([r.errors, r.got, r.placed, r.said, r.field, r.late], [[], [['Lan', 'yvn']], ['Đã thêm dịch vụ cho Lan'], ['Chưa lưu cho Sen (đã xong): Dịch vụ mat'], 'Lan', []]);
});

// Chia theo thứ tự khách mà gửi muộn: nhóm đổi trong lúc đợi thì không tự gửi, Enter mới gửi
async function sendLate(lines, { fail = false, flip = false, swap = false, employees = [] } = {}) {
  const w = dom.window, box = w.document.body.appendChild(w.document.createElement('div')), jobs = [];
  let members = [guest('a', 'Lan'), guest('b', 'Sen', { status: off }), guest('c', 'Tú')], end;
  const root = createRoot(box, { onUncaughtError: e => { throw e; } });
  const draw = () => root.render(React.createElement(Confirm, null, React.createElement(Screen, {
    group: true, booking: members[0], members, services, lookup: id => services.find(s => s.id === id) || null, employees, schedules: [], dayBookings: members, loadedDate: '2027-01-05', busy: false, isModified: false,
    edit: { ...members[0], start_time: '15:00', end_time: '16:00', service_ids: ['goi'], employee_id: '' }, searchCustomers: async () => [], loadDay: async () => [], onSave: async () => true, onEditChange() {}, onClose() {},
    onGuestCodes: (list, _ask, line) => { jobs.push(list.map(j => [j.name, j.codes.staffId || j.codes.ids.join('+')])); if (jobs.length > 1) return Promise.resolve(true); return new Promise(go => { end = () => { if (fail) line.unsent = true; go(!fail); }; }); } }), React.createElement(Toasts)));
  const type = async (text) => {
    const field = box.querySelector('.eb-name textarea');
    field.focus();
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value').set.call(field, text);
    field.setSelectionRange(text.length, text.length);
    field.dispatchEvent(new w.Event('input', { bubbles: true }));
    await tick(60);
  };
  const enter = async () => { const f = box.querySelector('.eb-name textarea'); f.focus(); f.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); await tick(120); };
  draw();
  await tick(60);
  const swapped = () => members.map(b => ({ ...b, status: { b: off, c: on }[b.id] === b.status ? { b: on, c: off }[b.id] : { b: off, c: on }[b.id] || b.status }));
  for (const line of lines) {
    if (flip && jobs.length) { members = swapped(); draw(); await tick(60); } // nhóm đổi giữa hai dòng, rồi đổi lại như lúc đầu
    await type(line);
    await enter();
  }
  members = flip ? swapped() : members.map(b => ({ ...b, status: b.id === 'b' ? on : swap && b.id === 'c' ? off : on }));
  draw();
  await tick(60);
  end();
  await tick(200);
  if (fail && lines.length === 1) { box.querySelector('.eb-back').click(); await tick(150); }
  const early = jobs.length, field = box.querySelector('.eb-name textarea').value;
  await enter();
  root.unmount();
  return { jobs, early, field };
}
test('gõ thêm "1yvn 1mat" lúc dòng trước còn đang lưu, Tú hủy và Sen được khôi phục: không tự gửi theo thứ tự mới', async () => {
  const r = await sendLate(['Lan yvn', 'Lan 1yvn 1mat'], { swap: true });
  assert.deepEqual([r.early, r.field], [1, 'Lan 1yvn 1mat']);
  assert.deepEqual(r.jobs.at(-1), [['Lan', 'yvn'], ['Sen', 'mat']], 'Enter thì gửi theo nhóm đang thấy');
});
test('nhân viên theo thứ tự khách: lưu lỗi, nhóm đổi, bấm quay lại thì không tự gửi; Enter thì gửi theo nhóm đang thấy', async () => {
  const employees = [{ id: 'e1', name: 'Vy', is_active: true }, { id: 'e2', name: 'Nhung', is_active: true }];
  const r = await sendLate(['Lan yvn vy nhung'], { fail: true, employees });
  assert.deepEqual([r.early, r.field], [1, 'Lan yvn vy nhung']);
  assert.deepEqual(r.jobs, [[['Lan', 'e1'], ['Tú', 'e2']], [['Lan', 'e1'], ['Sen', 'e2'], ['Tú', 'yvn']]]);
});
test('dòng trước lưu lỗi đúng lúc Tú hủy và Sen được khôi phục: dòng sau không tự gửi theo thứ tự mới', async () => {
  const r = await sendLate(['Lan yvn', 'Lan 1yvn 1mat'], { fail: true, swap: true });
  assert.deepEqual([r.early, r.field], [1, 'Lan 1yvn 1mat']);
  assert.deepEqual(r.jobs.at(-1), [['Lan', 'yvn'], ['Sen', 'mat']]);
});
test('hai dòng giống hệt nhau, dòng trước lưu lỗi: vẫn theo khách lúc Enter dòng sau', async () => {
  const same = 'Lan 1yvn 1mat', r = await sendLate([same, same], { fail: true, swap: true });
  assert.deepEqual([r.early, r.field], [1, same]);
  // dòng trước: Lan, Tú. Dòng sau: Lan, Sen. Lúc gửi nhóm lại là Lan, Tú: không được gửi phần của Sen cho Tú
  const back = await sendLate([same, same], { fail: true, flip: true });
  assert.deepEqual([back.jobs[0], back.early, back.field], [[['Lan', 'yvn'], ['Tú', 'mat']], 1, same]);
});

// Lưu được một phần rồi nhóm đổi (pm 31/12): không giữ chữ cũ trong ô, chỉ nói phần nào chưa lưu. Màn thật, handleGuestCodes thật, máy chủ giả giữ dữ liệu
async function story(list, { employees = [], onSave = () => {}, lost = () => false, pause = 80 } = {}) {
  const names = { a: 'Lan', b: 'Sen', c: 'Tú', d: 'Mây', e: 'Na', f: 'Moi', g: 'Bi' }, rows = { current: list.map(id => guest(id, names[id], { status: on })) };
  const w = dom.window, box = w.document.body.appendChild(w.document.createElement('div')), toasts = [], lines = [], sent = [];
  const db = new Map(rows.current.map(b => [b.id, b])); // máy chủ; rows = bản trên máy này, tải lại (sync) khi máy khác đổi gì đó
  const sync = () => { rows.current = [...db.values()]; };
  const root = createRoot(box, { onUncaughtError: e => { throw e; } });
  const draw = async () => { root.render(React.createElement(Confirm, null, React.createElement(Screen, {
    group: true, booking: rows.current[0], members: rows.current, services, lookup: id => services.find(s => s.id === id) || null, employees, schedules: [], dayBookings: rows.current, loadedDate: '2027-01-05', busy: false, isModified: false,
    edit: { ...rows.current[0], start_time: '15:00', end_time: '16:00', service_ids: ['goi'], employee_id: '' }, searchCustomers: async () => [], loadDay: async () => [], onSave: async () => true, onEditChange() {}, onClose() {},
    onGuestCodes: save, onLineSaved: l => lines.push(l) }), React.createElement(Toasts))); await tick(pause); };
  const env = { ...auto, ...codes, savedPayload, initialServiceIds, sameList, runWithPrompts, services, employees, bookingsRef: rows, run: (_k, fn) => fn(), useRef: current => ({ current }), serviceLookup: () => () => null, placementToast: () => 'Đã lưu',
    seenBase: { baseFor: b => b.id, leftBy: id => id, landed() {} }, loadBookings() {}, phoneToast: t => toasts.push(t), undoToast: t => toasts.push(t), describeError: e => e.message, needsReload: () => false, guestsUndone: () => 'Đã hoàn tác', undoProblem: e => e.message, latestDetailRef: {}, reloadNewest() {}, refreshDetail() {},
    takeSaved: x => { rows.current = rows.current.map(b => auto.placementOnto(b, x)); },
    updateBooking: async (id, p) => { const was = db.get(id); await onSave(api, id, sent.length, p); sent.push(names[id]); const now = { ...was, start_time: `${p.start_time}:00`, end_time: `${p.end_time}:00`, employee_id: p.employee_id === undefined ? was.employee_id : p.employee_id, ...(p.service_ids ? { service_id: p.service_ids[0], service_list: p.service_ids.map(service_id => ({ service_id })) } : {}), oldBooking: was }; db.set(id, { ...auto.placementOnto(db.get(id), now) }); if (lost(id)) throw new TypeError('Failed to fetch'); return now; } };
  const [send, undo] = new Function(...Object.keys(env), `${jsx.slice(jsx.indexOf('  const handleGuestCodes ='), jsx.indexOf('  // Lịch nhóm (B4)'))}\nreturn [saveGuestLine, undoGuestCodes];`)(...Object.values(env));
  let busy = 0;
  const save = async (...x) => { busy++; try { return await send(...x); } finally { busy--; } };
  const field = () => box.querySelector('.eb-name textarea'), sheet = () => [...w.document.querySelectorAll('.ebs-ov.open .ebs button, .ebs.open button')].filter(b => b.textContent);
  const api = {
    set: (id, status) => { db.set(id, { ...db.get(id), status }); sync(); }, add: id => { db.set(id, guest(id, names[id], { status: on })); sync(); }, draw, db: () => [...db.values()], names,
    type: async (text) => { const f = field(); f.focus(); Object.getOwnPropertyDescriptor(Object.getPrototypeOf(f), 'value').set.call(f, text); f.setSelectionRange(text.length, text.length); f.dispatchEvent(new w.Event('input', { bubbles: true })); await tick(60); },
    enter: async () => { field().focus(); field().dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); await tick(pause * 2.5); await draw(); },
    tap: async (label) => { const b = sheet().find(x => x.textContent === label); assert.ok(b, `không có nút ${label}: ${sheet().map(x => x.textContent)}`); b.click(); await tick(pause * 3); await draw(); },
    buttons: () => sheet().map(b => b.textContent), field: () => field().value, toasts, lines, sent, undo, said: () => [...box.querySelectorAll('.b2-toast-t')].map(e => e.textContent), idle: async () => { while (busy && !sheet().length) await tick(5); await tick(15); },
    has: () => Object.fromEntries([...db.values()].map(b => [names[b.id], [...initialServiceIds(b).filter(x => x !== 'goi'), ...(b.employee_id ? [b.employee_id] : [])].join('+')])),
    back: async () => { box.querySelector('.eb-back').click(); await tick(120); }, end: () => root.unmount()
  };
  await draw();
  return api;
}
const crew2 = [{ id: 'e1', name: 'Vy', is_active: true }, { id: 'e2', name: 'Nhung', is_active: true }];
const net = () => { throw new TypeError('Failed to fetch'); }, clash = () => { throw Object.assign(new Error('x'), { status: 409, data: { code: 'BOOKING_CONFLICT', conflicts: [{ type: 'no_bed' }] } }); };
const first = change => async (x, _id, n) => { if (!n) { change(x); await x.draw(); } };
test('"1ydc 1mat 1yvn", Sen xong lúc đang hỏi: ô sạch mã, nói phần của Sen; Enter lại không gửi gì, "Hoàn tác" vẫn đủ', async () => {
  const s = await story(['a', 'b', 'c', 'd']);
  await s.type('Lan 1ydc 1mat 1yvn');
  await s.enter();
  s.set('b', done);
  await s.draw();
  await s.tap('Lần lượt: Lan, Sen, Tú');
  assert.deepEqual([s.has(), s.field(), s.said()], [{ Lan: 'ydc', Sen: '', Tú: 'yvn', Mây: '' }, 'Lan', ['Chưa lưu cho Sen (đã xong): Dịch vụ mat']]);
  await s.enter();
  assert.deepEqual([s.sent, s.buttons()], [['Lan', 'Tú'], []]);
  await s.type('Lan 1mat'); // gõ lại cho Mây
  await s.enter();
  await s.tap('Mây');
  assert.deepEqual(s.has(), { Lan: 'ydc', Sen: '', Tú: 'yvn', Mây: 'mat' });
  await s.undo(s.lines.at(-1).placed.guests);
  await s.undo(s.lines[0].placed.guests);
  assert.deepEqual(s.has(), { Lan: '', Sen: '', Tú: '', Mây: '' });
  s.end();
});
test('không có câu hỏi: Sen xong lúc đang lưu và có khách mới → ô sạch mã', async () => {
  const s = await story(['a', 'b', 'c'], { onSave: first(x => { x.set('b', done); x.add('d'); }) });
  await s.type('Lan 1ydc 1mat 1yvn');
  await s.enter();
  await s.enter();
  assert.deepEqual([s.has(), s.field(), s.said()], [{ Lan: 'ydc', Sen: '', Tú: 'yvn', Mây: '' }, 'Lan', ['Chưa lưu cho Sen (đã xong): Dịch vụ mat']]);
  s.end();
});
test('C: "16h vy nhung chi", Sen xong lúc đang lưu → nói Nhung chưa lưu; không hỏi, Vy của Lan còn nguyên', async () => {
  const s = await story(['a', 'b', 'c'], { employees: [...crew2, { id: 'e3', name: 'Chi', is_active: true }], onSave: first(x => x.set('b', done)) });
  await s.type('Lan 16h vy nhung chi');
  await s.enter();
  await s.enter();
  assert.deepEqual([s.has(), s.field(), s.buttons()], [{ Lan: 'e1', Sen: '', Tú: 'e3' }, 'Lan', []]);
  assert.match(s.said().join(), /^Chưa lưu cho Sen \(đã xong\): nhân viên Nhung, giờ /);
  s.end();
});
test('D: gõ tiếp sau khi có khách bị sót → chỉ mã vừa gõ được tính, phần của Sen không quay lại', async () => {
  const s = await story(['a', 'b', 'c', 'd'], { onSave: first(x => x.set('b', done)) });
  await s.type('Lan 1ydc 1mat 1yvn');
  await s.enter();
  await s.tap('Lần lượt: Lan, Sen, Tú');
  await s.type(`${s.field()} 1goi2`);
  await s.enter();
  await s.tap('Mây');
  assert.deepEqual(s.has(), { Lan: 'ydc', Sen: '', Tú: 'yvn', Mây: 'goi2' });
  s.end();
});
test('chỉ còn một khách, khách kia đã hủy: ô sạch mã, không tự về khách còn lại', async () => {
  const s = await story(['a', 'b'], { onSave: first(x => x.set('b', off)) });
  await s.type('Lan 1ydc 1mat');
  await s.enter();
  await s.enter();
  assert.deepEqual([s.has(), s.field(), s.said()], [{ Lan: 'ydc', Sen: '' }, 'Lan', ['Chưa lưu cho Sen (đã hủy): Dịch vụ mat']]);
  s.end();
});
test('A: "yvn vy", Lan đã lưu với Vy, Tú lỗi mạng, rồi Lan xong lúc dòng còn trong ô → ô sạch ngay, nói phần của Tú', async () => {
  let down = true;
  const s = await story(['a', 'c'], { employees: crew2, onSave: (_x, id) => { if (down && id === 'c') net(); } });
  await s.type('Lan yvn vy');
  await s.enter();
  assert.equal(s.field(), 'Lan yvn vy');
  down = false;
  s.set('a', done);
  await s.draw();
  assert.deepEqual([s.field(), s.said().filter(t => /chắc/.test(t))], ['Lan', ['Chưa chắc đã lưu cho Tú: Dịch vụ yvn']]);
  await s.enter();
  assert.deepEqual(s.has(), { Lan: 'yvn+e1', Tú: '' });
  s.end();
});
test('B: Lan đã lưu, Tú lỗi, Enter lại "Chọn giờ khác", rồi Lan xong và có khách mới → vẫn nhớ Lan đã lưu, không gửi, kể cả khi đã sửa giờ', async () => {
  for (const edited of [false, true]) {
    let mode = net;
    const s = await story(['a', 'c'], { onSave: (_x, id, _n, p) => { if (id === 'c' && !p.allow_conflict) mode?.(); } });
    await s.type('Lan 1ydc 1mat 16h');
    await s.enter();
    mode = clash;
    await s.enter();
    await s.tap('Chọn giờ khác');
    assert.deepEqual([s.has(), s.field()], [{ Lan: 'ydc', Tú: '' }, 'Lan 1ydc 1mat 16h'], 'phần lưu ở lần đầu không bị trả lại');
    mode = null;
    if (edited) await s.type('Lan 1ydc 1mat 17h');
    s.set('a', done);
    s.add('f');
    await s.draw();
    assert.equal(s.field(), 'Lan');
    await s.enter();
    assert.deepEqual([s.has(), s.buttons()], [{ Lan: 'ydc', Tú: '', Moi: '' }, []]);
    s.end();
  }
});
test('máy chủ đã lưu cho Lan mà mất trả lời, rồi nhóm đổi: bỏ dòng và nói "chưa chắc đã lưu"', async () => {
  let cut = true;
  const s = await story(['a', 'c'], { lost: id => cut && id === 'a' });
  await s.type('Lan 1ydc 1mat');
  await s.enter();
  cut = false;
  s.set('a', done);
  s.add('f');
  await s.draw();
  await s.enter();
  assert.deepEqual([s.has(), s.field()], [{ Lan: 'ydc', Tú: '', Moi: '' }, 'Lan']);
  assert.ok(s.said().includes('Chưa lưu cho Tú: Dịch vụ mat. Chưa chắc đã lưu cho Lan: Dịch vụ ydc'), s.said().join(' | '));
  s.end();
});
test('lỗi mạng, nhóm không đổi: Enter lại như cũ, "Hoàn tác" trả cả hai; dòng có câu hỏi thì theo câu trả lời cũ', async () => {
  let down = 'c';
  const s = await story(['a', 'c', 'd'], { onSave: (_x, id) => { if (id === down) net(); } });
  await s.type('Lan 1ydc 1mat');
  await s.enter();
  await s.tap('Lần lượt: Lan, Tú');
  assert.deepEqual([s.has(), s.field()], [{ Lan: 'ydc', Tú: '', Mây: '' }, 'Lan 1ydc 1mat']);
  down = '';
  await s.enter();
  assert.deepEqual([s.has(), s.buttons(), s.field()], [{ Lan: 'ydc', Tú: 'mat', Mây: '' }, [], 'Lan']);
  await s.undo(s.lines.at(-1).placed.guests);
  assert.deepEqual(s.has(), { Lan: '', Tú: '', Mây: '' });
  s.end();
});
test('Lan đã lưu, Tú lỗi, sửa thành thứ tự khác: phần của Lan không sang Tú', async () => {
  let down = true;
  const s = await story(['a', 'c'], { onSave: (_x, id) => { if (down && id === 'c') net(); } });
  await s.type('Lan 1ydc 1mat');
  await s.enter();
  down = false;
  await s.type('Lan 1mat 1ydc');
  await s.enter();
  assert.deepEqual([s.has(), s.field()], [{ Lan: 'ydc', Tú: '' }, 'Lan']);
  s.end();
});
test('gõ dòng khác trong lúc lưu, dòng trước lưu được Lan rồi lỗi và nhóm đổi: chữ đang gõ còn nguyên, chỉ nói phần của dòng trước', async () => {
  const s = await story(['a', 'c'], { onSave: async (x, id) => { if (id === 'c') { await x.type('Lan 1yvn 1goi2'); x.set('a', done); x.add('f'); await x.draw(); net(); } } });
  await s.type('Lan 1ydc 1mat');
  await s.enter();
  await s.idle();
  assert.deepEqual([s.has(), s.field()], [{ Lan: 'ydc', Tú: '', Moi: '' }, 'Lan 1yvn 1goi2']);
  assert.ok(s.said().includes('Chưa chắc đã lưu cho Tú: Dịch vụ mat'), s.said().join(' | '));
  s.end();
});
test('số hoặc tên mới trong dòng chưa lưu thì cũng nói ra, không để lại trong ô', async () => {
  const s = await story(['a', 'c'], { onSave: (_x, id) => { if (id === 'c') net(); } });
  await s.type('Lan 0909123456 1ydc 1mat');
  await s.enter();
  s.add('f');
  await s.draw();
  assert.equal(s.field(), 'Lan');
  assert.ok(s.said().some(t => /Chưa lưu "Lan 0909123456"$/.test(t)), s.said().join(' | '));
  s.end();
});

// Chơi ngẫu nhiên: lưu, lỗi, mất trả lời, vướng giờ, khách vào / xong / hủy / trở lại, sửa giờ, Enter, quay lại. Sau mỗi bước không phần nào nằm ở hai khách.
// Mỗi dịch vụ và nhân viên trong dòng chỉ gõ một lần nên hai khách cùng có là sai. GROUP_RUNS / GROUP_SEED: chạy nhiều hơn
const RUNS = Number(process.env.GROUP_RUNS || 12), SEED = Number(process.env.GROUP_SEED || 1);
const dice = seed => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
test(`${RUNS} lượt ngẫu nhiên: không phần nào tới hai khách`, async () => {
  let saves = 0, enters = 0, taps = 0;
  for (let run = 0; run < RUNS; run++) {
    const seed = SEED + run, r = dice(seed), pick = list => list[Math.floor(r() * list.length)], log = [];
    const change = (x) => {
      const rows = x.db(), open = rows.filter(b => b.status === on), next = ['e', 'f', 'g'].find(id => !rows.some(b => b.id === id)), back = rows.filter(b => b.status !== on), roll = r();
      if (roll < .55 && open.length > 1) { const b = pick(open); x.set(b.id, pick([done, off])); log.push(`${x.names[b.id]} xong/hủy`); }
      else if (roll < .8 && next) { x.add(next); log.push(`thêm ${x.names[next]}`); }
      else if (back.length) { const b = pick(back); x.set(b.id, on); log.push(`${x.names[b.id]} trở lại`); }
    };
    let cut = false;
    const s = await story(['a', 'b', 'c', 'd'].slice(0, 2 + Math.floor(r() * 3)), { employees: crew2, pause: 24, lost: () => cut, onSave: async (x, id, _n, p) => {
      saves++;
      cut = false;
      if (r() < .25) { change(x); await x.draw(); }
      const roll = r();
      log.push(`lưu ${x.names[id]}${roll < .2 ? ' mất mạng' : roll < .3 ? ' mất trả lời' : roll < .42 ? ' vướng' : ''}`);
      if (roll < .2) net();
      if (roll < .3) cut = true;
      else if (roll < .42 && !p.allow_conflict) clash();
    } });
    const check = () => {
      const got = s.db().flatMap(b => [...initialServiceIds(b).filter(x => x !== 'goi'), ...(b.employee_id ? [b.employee_id] : [])]);
      assert.equal(new Set(got).size, got.length, `lượt ${seed}: ${log.join(' > ')} => ${JSON.stringify(s.has())}`);
    };
    const parts = ['1ydc', '1mat', '1yvn'].slice(0, 1 + Math.floor(r() * 3)), line = ['Lan', ...parts, ...pick([[], ['vy'], ['vy', 'nhung']])];
    log.push(line.join(' '));
    await s.type(line.join(' '));
    for (let step = 0; step < 9; step++) {
      const buttons = s.buttons().filter(b => b !== 'Mỗi khách đều có'), roll = r();
      if (buttons.length) {
        if (r() < .3) { change(s); await s.draw(); }
        const b = pick(buttons);
        log.push(`bấm ${b}`);
        taps++;
        await s.tap(b);
      } else if (roll < .5) { log.push(`Enter "${s.field()}"`); enters++; await s.enter(); }
      else if (roll < .8) { change(s); await s.draw(); }
      else if (roll < .92 && /\d|vy|nhung/i.test(s.field())) { const text = `${s.field().replace(/ \d+h$/, '')} ${pick([16, 17, 18])}h`; log.push(`sửa "${text}"`); await s.type(text); }
      else { log.push('quay lại'); await s.back(); }
      await s.idle();
      check();
    }
    s.end();
  }
  assert.ok(saves > RUNS && enters > RUNS, 'có lưu thật');
  if (process.env.GROUP_RUNS) console.log(`${RUNS} lượt, ${enters} Enter, ${taps} lần chọn, ${saves} lần lưu`);
});
