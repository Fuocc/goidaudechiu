// Vẽ thật màn Lịch nhóm (jsdom): dòng gõ tắt đang lưu, hoặc còn câu hỏi "đã có lịch", mà máy khác đổi danh sách khách.
// Trước đây cả app trắng tới khi tải lại (code review 31/12).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';

const S = (id, minutes) => ({ id, name: `Dịch vụ ${id}`, duration_minutes: minutes, price: 1000, is_active: true, shortcodes: [id] });
const services = [S('goi', 60), S('yvn', 30), S('mat', 20), S('ydc', 40)];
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
    edit: { ...rows.current[0], start_time: '15:00', end_time: '16:00', service_ids: ['goi'], employee_id: '' }, searchCustomers: async () => [], loadDay: async () => [], onSave: async () => true, onEditChange() {}, onClose() {}, onGuestCodes: save, onLineSaved: l => lines.push(l) })));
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
  const out = { buttons: buttons.map(b => b.textContent), got: [...got], field: field2, said: [...toasts, ...lines.map(l => l.placed?.text).filter(Boolean)], errors };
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
  assert.deepEqual([r.errors, r.got, r.said, r.field, r.late], [[], [], ['Chưa lưu cho Sen (đã xong)'], 'Lan 1yvn', []]);
});
test('"Lan 1yvn 1mat", Sen được khôi phục: nút ghi "Lan, Tú" thì đúng Lan và Tú nhận', async () => {
  const r = await askThen({ a: on, b: off, c: on, d: on }, 'Lan 1yvn 1mat', { b: on }, 'Lần lượt: Lan, Tú');
  assert.deepEqual([r.errors, r.got, r.field], [[], [['Lan', 'yvn'], ['Tú', 'mat']], 'Lan']);
});
test('"Lan 1yvn 1mat", Sen vừa xong: nút ghi "Lan, Sen" thì Lan nhận, nói Sen chưa lưu, phần của Sen còn trong ô và không tự sang Tú', async () => {
  const r = await askThen({ a: on, b: on, c: on }, 'Lan 1yvn 1mat', { b: done }, 'Lần lượt: Lan, Sen');
  assert.deepEqual([r.errors, r.got, r.said, r.field, r.late], [[], [['Lan', 'yvn']], ['Đã thêm dịch vụ cho Lan. Chưa lưu cho Sen (đã xong)'], 'Lan 1mat', []]);
});

// Chia theo thứ tự khách mà gửi muộn: nhóm đổi trong lúc đợi thì không tự gửi, Enter mới gửi
async function sendLate(lines, { fail = false, flip = false, swap = false, employees = [] } = {}) {
  const w = dom.window, box = w.document.body.appendChild(w.document.createElement('div')), jobs = [];
  let members = [guest('a', 'Lan'), guest('b', 'Sen', { status: off }), guest('c', 'Tú')], end;
  const root = createRoot(box, { onUncaughtError: e => { throw e; } });
  const draw = () => root.render(React.createElement(Confirm, null, React.createElement(Screen, {
    group: true, booking: members[0], members, services, lookup: id => services.find(s => s.id === id) || null, employees, schedules: [], dayBookings: members, loadedDate: '2027-01-05', busy: false, isModified: false,
    edit: { ...members[0], start_time: '15:00', end_time: '16:00', service_ids: ['goi'], employee_id: '' }, searchCustomers: async () => [], loadDay: async () => [], onSave: async () => true, onEditChange() {}, onClose() {},
    onGuestCodes: (list, _ask, line) => { jobs.push(list.map(j => [j.name, j.codes.staffId || j.codes.ids.join('+')])); if (jobs.length > 1) return Promise.resolve(true); return new Promise(go => { end = () => { if (fail) line.unsent = true; go(!fail); }; }); } })));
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
test('nhân viên theo thứ tự khách: lưu lỗi, nhóm đổi, bấm quay lại thì không tự gửi; Enter thì mỗi phần vẫn về đúng khách của nó', async () => {
  const employees = [{ id: 'e1', name: 'Vy', is_active: true }, { id: 'e2', name: 'Nhung', is_active: true }];
  const r = await sendLate(['Lan yvn vy nhung'], { fail: true, employees });
  assert.deepEqual([r.early, r.field], [1, 'Lan yvn vy nhung']);
  assert.deepEqual(r.jobs, [[['Lan', 'e1'], ['Tú', 'e2']], [['Lan', 'e1'], ['Tú', 'e2']]], 'Nhung vẫn là của Tú, không sang Sen vừa được khôi phục');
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

// Enter lại sau khi có khách bị sót (tester 31/12): phần đã lưu không bao giờ được chia lần nữa. Màn thật, handleGuestCodes thật, máy chủ giả giữ dữ liệu
async function story(list, { employees = [], onSave = () => {} } = {}) {
  const names = { a: 'Lan', b: 'Sen', c: 'Tú', d: 'Mây', e: 'Na' }, rows = { current: list.map(id => guest(id, names[id], { status: on })) };
  const w = dom.window, box = w.document.body.appendChild(w.document.createElement('div')), toasts = [], lines = [], sent = [];
  const root = createRoot(box, { onUncaughtError: e => { throw e; } });
  const draw = async () => { root.render(React.createElement(Confirm, null, React.createElement(Screen, {
    group: true, booking: rows.current[0], members: rows.current, services, lookup: id => services.find(s => s.id === id) || null, employees, schedules: [], dayBookings: rows.current, loadedDate: '2027-01-05', busy: false, isModified: false,
    edit: { ...rows.current[0], start_time: '15:00', end_time: '16:00', service_ids: ['goi'], employee_id: '' }, searchCustomers: async () => [], loadDay: async () => [], onSave: async () => true, onEditChange() {}, onClose() {},
    onGuestCodes: save, onLineSaved: l => lines.push(l) }))); await tick(80); };
  const env = { ...auto, ...codes, savedPayload, initialServiceIds, sameList, runWithPrompts, services, employees, bookingsRef: rows, run: (_k, fn) => fn(), useRef: current => ({ current }), serviceLookup: () => () => null, placementToast: () => 'Đã lưu',
    seenBase: { baseFor: b => b.id, leftBy: id => id, landed() {} }, loadBookings() {}, phoneToast: t => toasts.push(t), undoToast: t => toasts.push(t), describeError: e => e.message, needsReload: () => false, guestsUndone: () => 'Đã hoàn tác', undoProblem: e => e.message, latestDetailRef: {}, reloadNewest() {}, refreshDetail() {},
    takeSaved: x => { rows.current = rows.current.map(b => auto.placementOnto(b, x)); },
    updateBooking: async (id, p) => { const was = rows.current.find(b => b.id === id); await onSave(api, id, sent.length); sent.push(names[id]); return { ...was, start_time: `${p.start_time}:00`, end_time: `${p.end_time}:00`, employee_id: p.employee_id === undefined ? was.employee_id : p.employee_id, ...(p.service_ids ? { service_id: p.service_ids[0], service_list: p.service_ids.map(service_id => ({ service_id })) } : {}), oldBooking: was }; } };
  const [save, undo] = new Function(...Object.keys(env), `${jsx.slice(jsx.indexOf('  const handleGuestCodes ='), jsx.indexOf('  // Lịch nhóm (B4)'))}\nreturn [saveGuestLine, undoGuestCodes];`)(...Object.values(env));
  const field = () => box.querySelector('.eb-name textarea'), sheet = () => [...w.document.querySelectorAll('.ebs-ov.open .ebs button, .ebs.open button')].filter(b => b.textContent);
  const api = {
    set: (id, status) => { rows.current = rows.current.map(b => (b.id === id ? { ...b, status } : b)); }, add: id => { rows.current = [...rows.current, guest(id, names[id], { status: on })]; }, draw,
    type: async (text) => { const f = field(); f.focus(); Object.getOwnPropertyDescriptor(Object.getPrototypeOf(f), 'value').set.call(f, text); f.setSelectionRange(text.length, text.length); f.dispatchEvent(new w.Event('input', { bubbles: true })); await tick(60); },
    enter: async () => { field().focus(); field().dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); await tick(200); await draw(); },
    tap: async (label) => { const b = sheet().find(x => x.textContent === label); assert.ok(b, `không có nút ${label}: ${sheet().map(x => x.textContent)}`); b.click(); await tick(250); await draw(); },
    buttons: () => sheet().map(b => b.textContent), field: () => field().value, toasts, lines, sent, undo,
    has: () => Object.fromEntries(rows.current.map(b => [names[b.id], [...initialServiceIds(b).filter(x => x !== 'goi'), ...(b.employee_id ? [b.employee_id] : [])].join('+')])),
    back: async () => { box.querySelector('.eb-back').click(); await tick(120); }, end: () => root.unmount()
  };
  await draw();
  return api;
}
const crew2 = [{ id: 'e1', name: 'Vy', is_active: true }, { id: 'e2', name: 'Nhung', is_active: true }];
test('"1ydc 1mat 1yvn", Sen xong lúc đang hỏi: chỉ phần của Sen ở lại; Enter lại thì hỏi, không ai nhận hai lần', async () => {
  const s = await story(['a', 'b', 'c', 'd']);
  await s.type('Lan 1ydc 1mat 1yvn');
  await s.enter();
  s.set('b', done);
  await s.draw();
  await s.tap('Lần lượt: Lan, Sen, Tú');
  assert.deepEqual([s.has(), s.field()], [{ Lan: 'ydc', Sen: '', Tú: 'yvn', Mây: '' }, 'Lan 1mat']);
  await s.enter();
  assert.deepEqual([s.buttons(), s.sent.length], [['Mây', 'Lan', 'Tú', 'Bỏ phần này'], 2]);
  await s.tap('Mây');
  assert.deepEqual([s.has(), s.field()], [{ Lan: 'ydc', Sen: '', Tú: 'yvn', Mây: 'mat' }, 'Lan']);
  await s.undo(s.lines.at(-1).placed.guests); // "Hoàn tác" của lần Enter thứ hai: chỉ phần vừa đưa cho Mây
  assert.deepEqual(s.has(), { Lan: 'ydc', Sen: '', Tú: 'yvn', Mây: '' });
  s.end();
});
test('không có câu hỏi: Sen xong lúc đang lưu và có khách mới → phần của Sen vẫn phải hỏi', async () => {
  const s = await story(['a', 'b', 'c'], { onSave: async (x, _id, n) => { if (!n) { x.set('b', done); x.add('d'); await x.draw(); } } });
  await s.type('Lan 1ydc 1mat 1yvn');
  await s.enter();
  assert.deepEqual([s.has(), s.field()], [{ Lan: 'ydc', Sen: '', Tú: 'yvn', Mây: '' }, 'Lan 1mat']);
  await s.enter();
  assert.deepEqual([s.has().Mây, s.buttons()[0]], ['', 'Mây']);
  await s.tap('Bỏ phần này');
  assert.deepEqual([s.has(), s.field()], [{ Lan: 'ydc', Sen: '', Tú: 'yvn', Mây: '' }, 'Lan']);
  s.end();
});
test('phần còn thiếu là nhân viên: hỏi, không tự về khách đầu; bấm quay lại thì không gửi', async () => {
  const s = await story(['a', 'b', 'c'], { employees: crew2, onSave: async (x, _id, n) => { if (!n) { x.set('b', done); await x.draw(); } } });
  await s.type('Lan yvn vy nhung');
  await s.enter();
  assert.deepEqual([s.has(), s.field()], [{ Lan: 'yvn+e1', Sen: '', Tú: 'yvn' }, 'Lan 1yvn Nhung']);
  await s.back();
  assert.equal(s.sent.length, 2);
  await s.enter();
  assert.deepEqual([s.has(), s.buttons()], [{ Lan: 'yvn+e1', Sen: '', Tú: 'yvn' }, ['Tú', 'Lan', 'Bỏ phần này']]);
  await s.tap('Tú');
  assert.deepEqual(s.has(), { Lan: 'yvn+e1', Sen: '', Tú: 'yvn+e2' });
  s.end();
});
test('chỉ còn một khách: vẫn hỏi, đóng khay thì không lưu gì', async () => {
  const s = await story(['a', 'b'], { onSave: async (x, _id, n) => { if (!n) { x.set('b', off); await x.draw(); } } });
  await s.type('Lan 1ydc 1mat');
  await s.enter();
  await s.enter();
  assert.deepEqual([s.has(), s.buttons()], [{ Lan: 'ydc', Sen: '' }, ['Lan', 'Bỏ phần này']]);
  await s.tap('Lan');
  assert.deepEqual(s.has(), { Lan: 'ydc+mat', Sen: '' });
  s.end();
});
test('hai khách cùng bị sót, lần sau khách được chọn lại vừa xong: hỏi từng phần, không phần nào mất hay nhân đôi', async () => {
  const s = await story(['a', 'b', 'c', 'd', 'e'], { onSave: async (x, _id, n) => { if (!n) { x.set('b', done); x.set('c', off); await x.draw(); } } });
  await s.type('Lan 1ydc 1mat 1yvn');
  await s.enter();
  await s.tap('Lần lượt: Lan, Sen, Tú');
  assert.deepEqual([s.has(), s.field()], [{ Lan: 'ydc', Sen: '', Tú: '', Mây: '', Na: '' }, 'Lan 1mat 1yvn']);
  await s.enter();
  await s.tap('Mây');
  s.set('d', done); // vừa được chọn thì xong
  await s.draw();
  await s.tap('Na');
  assert.deepEqual([s.has(), s.field()], [{ Lan: 'ydc', Sen: '', Tú: '', Mây: '', Na: 'yvn' }, 'Lan 1mat']);
  await s.enter();
  assert.deepEqual(s.buttons(), ['Lan', 'Na', 'Bỏ phần này']);
  s.end();
});
test('Lan đã lưu, Tú lỗi mạng, rồi nhóm đổi: Enter gửi đúng phần của Tú cho Tú, khách mới không nhận; sửa dòng thì không gửi', async () => {
  let down = true;
  const s = await story(['a', 'c'], { onSave: (_x, id) => { if (down && id === 'c') throw new TypeError('Failed to fetch'); } });
  await s.type('Lan 1ydc 1mat');
  await s.enter();
  assert.deepEqual([s.has(), s.field()], [{ Lan: 'ydc', Tú: '' }, 'Lan 1ydc 1mat']);
  s.set('a', done);
  s.add('d');
  await s.draw();
  down = false;
  await s.type('Lan 1ydc 1mat 1yvn');
  await s.enter();
  assert.deepEqual([s.has(), s.toasts.length], [{ Lan: 'ydc', Tú: '', Mây: '' }, 1]);
  await s.type('Lan 1ydc 1mat');
  await s.enter();
  assert.deepEqual([s.has(), s.field()], [{ Lan: 'ydc', Tú: 'mat', Mây: '' }, 'Lan']);
  s.end();
});
test('lỗi mạng, nhóm không đổi: Enter lại như cũ, không hỏi thêm', async () => {
  let down = true;
  const s = await story(['a', 'c'], { onSave: (_x, id) => { if (down && id === 'c') throw new TypeError('Failed to fetch'); } });
  await s.type('Lan 1ydc 1mat');
  await s.enter();
  down = false;
  await s.enter();
  assert.deepEqual([s.has(), s.buttons(), s.field()], [{ Lan: 'ydc', Tú: 'mat' }, [], 'Lan']);
  s.end();
});
