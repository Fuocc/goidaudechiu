// Lịch nhóm dùng cùng ô tên và cùng cách đọc mã với Chỉnh lịch (chủ 31/12): mã là của mọi khách, "1ydc 1yvn" thì chia từng khách
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { openGuests, readCodes, withCodes } from './nameCodes.js';
import { shareChoices } from './groupView.js';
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
