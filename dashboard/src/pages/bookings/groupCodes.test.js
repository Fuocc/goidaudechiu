// Lịch nhóm dùng cùng ô tên và cùng cách đọc mã với Chỉnh lịch (chủ 31/12): mã là của mọi khách, "1ydc 1yvn" thì chia từng khách
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { openGuests, readCodes, withCodes } from './nameCodes.js';
import { missedText, shareChoices } from './groupView.js';
import { guestsToast, savedChange } from './autoSave.js';
import { savedPayload } from './contactSave.js';
import { initialServiceIds, sameList } from './serviceList.js';

const services = ['ydc', 'yvn', 'yvv'].map(id => ({ id, name: `DV ${id}`, duration_minutes: 30, price: 1, is_active: true, shortcodes: [id] }));
const staff = ['Vy', 'Nhung', 'Hoa'].map(name => ({ id: name, name }));
const read = (text, guests, more = {}) => readCodes({ text, saved: 'Chị Mai', base: 'Chị Mai', services, staff, off: [], today: '2026-12-31', now: 600, viewDate: '2026-12-31', open: '08:00', close: '22:00', guests, ...more });
const each = r => r.each && r.each.map(e => e.ids.join('+') + (e.staffId ? `@${e.staffId}` : ''));

test('mã không kèm số là của mọi khách; có số thì chia theo thứ tự khách', () => {
  assert.deepEqual(each(read('Chị Mai yvn', 2)), ['yvn', 'yvn']);
  assert.deepEqual(each(read('Chị Mai yvn yvv', 3)), ['yvn+yvv', 'yvn+yvv', 'yvn+yvv']);
  assert.deepEqual(each(read('Chị Mai 1ydc 1yvn', 2)), ['ydc', 'yvn']);
  assert.deepEqual(each(read('Chị Mai 1ydc+yvv 1yvn', 2)), ['ydc+yvv', 'yvn']);
  assert.deepEqual(each(read('Chị Mai 1ydc yvn', 2)), ['ydc', 'yvn'], 'mã không kèm số là của khách còn lại, như "Lịch mới"');
  const r = read('Chị Mai 5091 2yvn 19h', 2);
  assert.deepEqual([each(r), r.time, r.phone.digits, r.rest, r.extra], [['yvn', 'yvn'], '19:00', '5091', 'Chị Mai 5091', []]);
});
test('nhân viên theo thứ tự khách, như "Lịch mới"; nhiều người hơn số khách thì hỏi', () => {
  assert.deepEqual(each(read('Chị Mai yvn vy', 2)), ['yvn@Vy', 'yvn']);
  assert.deepEqual(each(read('Chị Mai yvn vy nhung', 2)), ['yvn@Vy', 'yvn@Nhung']);
  assert.equal(read('Chị Mai yvn vy nhung hoa', 2).ask.kind, 'staff');
});
test('số phần không khớp số khách: hỏi, chưa chia cho ai', () => {
  for (const [text, guests, parts] of [['Chị Mai 1ydc', 2, 1], ['Chị Mai 1ydc 1yvn', 3, 2], ['Chị Mai 1ydc 2yvn', 2, 3]]) {
    const r = read(text, guests);
    assert.deepEqual([r.ask.kind, r.ask.parts, r.each], ['share', parts, null], text);
  }
  assert.deepEqual(each(read('Chị Mai 1ydc', 2, { share: 1 })), ['', 'ydc']);
  assert.deepEqual(each(read('Chị Mai 1ydc', 2, { share: 0 })), ['ydc', '']);
  assert.deepEqual(each(read('Chị Mai 1ydc', 2, { share: 'all' })), ['ydc', 'ydc']);
  assert.deepEqual(each(read('Chị Mai 1ydc 1yvn', 3, { share: 'order' })), ['ydc', 'yvn', '']);
  assert.deepEqual(shareChoices(1, ['Mai', 'Na']).map(x => x.key), [0, 1, 'all']);
  assert.deepEqual(shareChoices(2, ['Mai', 'Na', 'Tí']).map(x => x.label), ['Lần lượt: Mai, Na', 'Mỗi khách đều có']);
  assert.deepEqual(shareChoices(3, ['Mai', 'Na']).map(x => x.key), ['all']);
});
test('Chỉnh lịch một khách: như cũ, "2ydc" vẫn không đọc', () => {
  const r = read('Chị Mai 2ydc yvn');
  assert.deepEqual([r.each, r.ids, r.extra.map(x => x.word)], [null, ['yvn'], ['2ydc']]);
});
const guest = (id, more = {}) => ({ id, status: 'confirmed', booking_date: '2026-12-31', start_time: '15:00:00', end_time: '15:30:00', service_id: 'yvv', service_list: [{ service_id: 'yvv', name: 'DV yvv', duration_minutes: 30, price: 1 }], temporary_name: id, employee_id: null, ...more });
test('mỗi khách giữ danh sách của mình, mã nối vào sau; khách đã xong hay đã hủy không nhận mã', () => {
  const b = withCodes(guest('Na'), { ids: ['ydc'], time: '16:00', staffId: 'Vy' }, { services, staff });
  assert.deepEqual([initialServiceIds(b), b.start_time, b.end_time, b.employees.name], [['yvv', 'ydc'], '16:00', '17:00', 'Vy']);
  const same = guest('Na');
  assert.equal(withCodes(same, { ids: ['yvv'], time: null, staffId: null }, { services, staff }), same);
  assert.deepEqual(openGuests([guest('a'), guest('b', { status: 'completed' }), guest('c', { status: 'cancelled' }), guest('d', { status: 'arrived' })]).map(x => x.id), ['a', 'd']);
});
test('lưu từng khách: chỉ gửi phần của khách đó, không đụng hồ sơ; lỗi giữa chừng thì cả dòng trở về ô', async () => {
  const jsx = fs.readFileSync(new URL('../Bookings.jsx', import.meta.url), 'utf8'), body = jsx.split("const handleGuestCodes = (jobs, ask, line) => run('saveDetailFlow', async () => {")[1].split('\n  });')[0];
  const jobs = ['a', 'b', 'c'].map(id => ({ id, codes: { ids: ['ydc'], time: null, staffId: null } }));
  const run = async ({ fail, refuse } = {}) => { const sent = [], line = {}, nop = () => {};
    const env = { bookingsRef: { current: [guest('a'), guest('b', { status: 'completed' }), guest('c')] }, openGuests, withCodes, services, employees: staff, initialServiceIds, sameList, savedPayload, seenBase: { baseFor: b => b.id, landed: nop }, takeSaved: nop, loadBookings: nop, savedChange, placementToast: () => 'Đã thêm dịch vụ: X', serviceLookup: nop, guestsToast, phoneToast: nop, describeError: nop, needsReload: () => false, reloadNewest: nop,
      runWithPrompts: async (call, p) => call(p), updateBooking: async (id, p) => { sent.push([id, p]); if (fail?.[0] === id) throw Object.assign(new Error('x'), { status: fail[1] }); return refuse === id ? null : { id }; } };
    const ok = await new Function(...Object.keys(env), 'jobs', 'ask', 'line', `return (async () => {${body}\n})()`)(...Object.values(env), jobs, {}, line); return { ok, sent, line }; };
  const good = await run();
  assert.deepEqual([good.ok, good.sent.map(x => x[0]), good.line.placed.guests.length, good.line.unsent], [true, ['a', 'c'], 2, undefined]);
  for (const [, p] of good.sent) { assert.deepEqual(p.service_ids, ['yvv', 'ydc']); assert.equal(p.scope, 'booking'); for (const k of ['customer_update', 'customer_id', 'temporary_name', 'employee_id', 'notes']) assert.ok(!(k in p), k); }
  for (const status of [undefined, 500, 409]) { const r = await run({ fail: ['c', status] }); assert.deepEqual([r.ok, r.line.unsent, r.line.placed.guests.length], [false, true, 1], String(status)); }
  const no = await run({ fail: ['a', 409] });
  assert.deepEqual([no.ok, no.line.unsent, no.line.placed], [false, undefined, undefined], 'chưa lưu gì mà máy chủ từ chối: như Chỉnh lịch');
  assert.deepEqual((await run({ refuse: 'a' })).line.placed.guests.length, 1, '"Không lưu" một khách thì khách khác vẫn lưu');
});
test('một câu báo cho cả dòng', () => {
  assert.equal(guestsToast(['Đã thêm dịch vụ: X'], ['Na'], 2), 'Đã thêm dịch vụ: X cho Na');
  assert.equal(guestsToast(['Đã thêm dịch vụ: X', 'Đã thêm dịch vụ: X'], ['Na', 'Tí'], 2), 'Đã thêm dịch vụ: X cho cả nhóm');
  assert.equal(guestsToast(['Đã thêm dịch vụ: X', 'Đã thêm dịch vụ: Y'], ['Na', 'Tí'], 2), 'Đã lưu thay đổi cho 2 khách');
});

// Chạy đúng handleGuestCodes / undoGuestCodes trong Bookings.jsx với máy chủ giả. answers = câu trả lời khi vướng giờ của từng khách; down = lỗi khi gửi cho khách đó
import { againGuests, undoPayload, placementDiffers, placementOnto } from './autoSave.js';
import { guestsUndone, undoProblem } from './autoSaveProblem.js';
import { createSeenBase } from './seenBase.js';
import { runWithPrompts } from './editBooking.js';
const phone = (rows, { answers = {}, down = {} } = {}) => {
  const jsx = fs.readFileSync(new URL('../Bookings.jsx', import.meta.url), 'utf8');
  const src = jsx.slice(jsx.indexOf('  const handleGuestCodes ='), jsx.indexOf('  // Lịch nhóm (B4)'));
  const db = new Map(rows.map(r => [r.id, structuredClone(r)])), sent = [], asked = [], toasts = [], undos = [], bookingsRef = { current: structuredClone(rows) }, nop = async () => {};
  const env = { useRef: current => ({ current }), run: (_k, fn) => fn(), bookingsRef, openGuests, withCodes, services, employees: staff, initialServiceIds, sameList, savedPayload, seenBase: createSeenBase(), savedChange, serviceLookup: () => () => null, guestsToast, againGuests, placementDiffers, guestsUndone, undoProblem, undoPayload, runWithPrompts,
    placementToast: () => 'Đã đổi giờ', loadBookings: nop, reloadNewest: nop, refreshDetail: nop, latestDetailRef: {}, ownSaves: { sent() {}, landed() {} }, describeError: e => e.message, needsReload: e => e.data?.code === 'BOOKING_CHANGED', phoneToast: t => toasts.push(t), undoToast: (t, fn) => { toasts.push(t); undos.push(fn); }, undoBookingActions: async () => ({ skipped: [] }),
    takeSaved: saved => { bookingsRef.current = bookingsRef.current.map(b => placementOnto(b, saved)); },
    updateBooking: async (id, p) => { const e = down[id]; if (e) throw e; if (answers[id] && !p.allow_conflict) throw Object.assign(new Error('x'), { status: 409, data: { code: 'BOOKING_CONFLICT', conflicts: [] } });
      sent.push(id); const was = db.get(id), now = { ...was, start_time: `${p.start_time}:00`, end_time: `${p.end_time}:00`, ...(p.service_ids ? { service_id: p.service_ids[0], service_list: p.service_ids.map(service_id => ({ service_id })) } : {}) }; db.set(id, now); return { ...now, oldBooking: was }; } };
  const [save, undo] = new Function(...Object.keys(env), `${src}\nreturn [saveGuestLine, undoGuestCodes];`)(...Object.values(env));
  const ask = { conflict: async (_l, _p, { guest: g, onTime }) => { asked.push(g.name); const a = answers[g.name]; if (a === 'time') { onTime(); return null; } return a === 'no' ? null : { allow: true }; } };
  return { save: async jobs => { const line = {}; return { ok: await save(jobs, ask, line), line }; }, undo, sent, asked, toasts, undos, down, lists: () => [...db.values()].map(initialServiceIds),
    edit: (id, change) => { db.set(id, { ...db.get(id), ...change }); bookingsRef.current = bookingsRef.current.map(b => (b.id === id ? { ...b, ...change } : b)); }, starts: () => [...db.values()].map(b => b.start_time.slice(0, 5)) };
};
const at = (time, ...ids) => ids.map(id => ({ id, codes: { ids: [], time, staffId: null } }));
const trio = () => ['a', 'b', 'c'].map(id => guest(id, { group_booking_id: 'G' }));
test('"Chọn giờ khác" ở khách thứ hai: không ai đổi, khách sau không bị hỏi, cả dòng trở về ô', async () => {
  const p = phone(trio(), { answers: { b: 'time', c: 'time' } }), r = await p.save(at('18:30', 'a', 'b', 'c'));
  assert.deepEqual([r.ok, r.line.unsent, r.line.placed, p.asked, p.sent, p.starts()], [false, true, undefined, ['b'], ['a', 'a'], ['15:00', '15:00', '15:00']]);
});
test('"Chọn giờ khác" mà khách đã lưu không trả lại được: nói tên khách đó, còn "Hoàn tác"', async () => {
  const p = phone(trio(), { answers: { b: 'time' } }), save = p.save(at('18:30', 'a', 'b', 'c'));
  p.asked.push = function (x) { p.down.a = new TypeError('Failed to fetch'); return Array.prototype.push.call(this, x); };
  const r = await save;
  assert.deepEqual(r.line.placed.guests.map(g => g.name), ['a']);
  assert.match(r.line.placed.text, /^Chưa trả lại được a/);
  assert.deepEqual(p.toasts, [], 'có người chưa trả lại được thì không nói "Chưa đổi gì"');
});
test('không lưu cho một khách: câu báo nói tên khách đó', async () => {
  const p = phone(trio(), { answers: { b: 'no' } }), r = await p.save(at('18:30', 'a', 'b', 'c'));
  assert.deepEqual([r.ok, r.line.placed.text, p.starts()], [true, 'Đã đổi giờ cho 2 khách, trừ b', ['18:30', '15:00', '18:30']]);
});
test('khách khác đã xong hoặc đã hủy: một khách đổi thì nói tên, không nói "cả nhóm"', async () => {
  const p = phone([guest('a', { group_booking_id: 'G' }), guest('b', { group_booking_id: 'G', status: 'completed' }), guest('c', { group_booking_id: 'G', status: 'cancelled' })]);
  assert.equal((await p.save(at('18:30', 'a'))).line.placed.text, 'Đã đổi giờ cho a');
});
test('lỗi ở khách thứ hai rồi Enter lại: "Hoàn tác" trả cả khách đã lưu lần đầu', async () => {
  const p = phone(trio().slice(0, 2), { down: { b: Object.assign(new Error('x'), { status: 500 }) } }), jobs = at('18:30', 'a', 'b');
  assert.equal((await p.save(jobs)).ok, false);
  delete p.down.b;
  const r = await p.save(jobs);
  assert.deepEqual([r.ok, r.line.placed.text, p.starts()], [true, 'Đã đổi giờ cho cả nhóm', ['18:30', '18:30']]);
  await p.undo(r.line.placed.guests);
  assert.deepEqual([p.starts(), p.toasts.at(-1)], [['15:00', '15:00'], 'Đã hoàn tác']);
});
test('lỗi ở Tí, thêm dịch vụ riêng cho Hoa, rồi gõ lại cả nhóm: "Hoàn tác" chỉ trả Tí, không lấy mất dịch vụ vừa thêm của Hoa', async () => {
  const yvn = ['Hoa', 'Tí'].map(id => ({ id, codes: { ids: ['yvn'], time: null, staffId: null } }));
  const p = phone(['Hoa', 'Tí'].map(id => guest(id, { group_booking_id: 'G' })), { down: { Tí: Object.assign(new Error('x'), { status: 500 }) } });
  assert.equal((await p.save(yvn)).ok, false);
  p.edit('Hoa', { service_list: ['yvv', 'yvn', 'ydc'].map(service_id => ({ service_id })), end_time: '17:00:00' });
  delete p.down.Tí;
  const r = await p.save(yvn);
  assert.deepEqual([r.line.placed.guests.map(g => g.name), r.line.placed.text], [['Tí'], 'Đã đổi giờ cho Tí']);
  await p.undo(r.line.placed.guests);
  assert.deepEqual([p.lists(), p.toasts.at(-1)], [[['yvv', 'yvn', 'ydc'], ['yvv']], 'Đã hoàn tác']);
});
test('"Hoàn tác" gặp khách đã sửa ở nơi khác: giữ khách đó, trả tiếp các khách còn lại', async () => {
  const p = phone(trio()), r = await p.save(at('18:30', 'a', 'b', 'c'));
  p.down.c = Object.assign(new Error('x'), { status: 409, data: { code: 'BOOKING_CHANGED' } });
  await p.undo(r.line.placed.guests);
  assert.deepEqual([p.starts(), p.toasts.at(-1)], [['15:00', '15:00', '18:30'], 'Đã hoàn tác, trừ c vì đã được sửa sau đó']);
  const q = phone(trio()), s = await q.save(at('18:30', 'a', 'b', 'c'));
  q.down.b = Object.assign(new Error('x'), { status: 409, data: { code: 'BOOKING_CONFLICT' } });
  await q.undo(s.line.placed.guests);
  assert.deepEqual([q.starts(), q.toasts.at(-1)], [['15:00', '18:30', '15:00'], 'Đã hoàn tác. Giờ cũ của b đã có lịch khác nên giữ nguyên']);
});
test('"Hoàn tác" mất mạng giữa chừng: nói còn ai, bấm lại thì trả nốt', async () => {
  const p = phone(trio()), r = await p.save(at('18:30', 'a', 'b', 'c'));
  p.down.b = new TypeError('Failed to fetch');
  await p.undo(r.line.placed.guests);
  assert.deepEqual([p.starts(), p.toasts.at(-1)], [['18:30', '18:30', '15:00'], 'Mất mạng, chưa hoàn tác được cho a và b']);
  delete p.down.b;
  await p.undos.at(-1)();
  assert.deepEqual([p.starts(), p.toasts.at(-1)], [['15:00', '15:00', '15:00'], 'Đã hoàn tác']);
});
test('không trả được khách nào: không nói "Đã hoàn tác"', () => {
  const kept = ['a', 'b'].map(name => ({ guest: { name, before: { id: name } }, err: { status: 409, data: { code: 'BOOKING_CHANGED' } } }));
  assert.equal(guestsUndone({ kept }), 'Không hoàn tác được. a và b đã được sửa sau đó');
});
test('có khách vừa bị xóa khỏi lịch: không nói "cả nhóm"; các khách khác đã có sẵn thì vẫn nói tên khách đó', async () => {
  const yvn = ['a', 'b', 'c'].map(id => ({ id, name: id, codes: { ids: ['yvn'], time: null, staffId: null } }));
  const p = phone(trio().slice(0, 2)), r = await p.save(yvn);
  assert.deepEqual([r.ok, r.line.placed.text], [true, 'Đã đổi giờ cho 2 khách']);
  const again = await p.save(yvn);
  assert.deepEqual([again.ok, again.line.placed, again.line.unsaved.map(x => [x.name, x.status])], [true, undefined, [['c', 'none']]]);
});
test('câu nói phần chưa lưu: theo từng khách, lý do, và chỗ chưa chắc', () => {
  const row = (name, codes, more = {}) => ({ name, codes: { ids: [], time: null, staffId: null, ...codes }, ...more });
  const list = [row('Sen', { ids: ['yn1g'] }, { status: 'completed' }), row('Tí', { staffId: 'e1', time: '18:30' }), row('Lan', { ids: ['yn1g'] }, { unsure: true })];
  assert.equal(missedText(list, { services: [{ id: 'yn1g', name: 'Gội' }], staff: [{ id: 'e1', name: 'Vy' }], hour: t => t }),
    'Chưa lưu cho Sen (đã xong): Gội; Tí: nhân viên Vy, giờ 18:30. Chưa chắc đã lưu cho Lan: Gội');
});
