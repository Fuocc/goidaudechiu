import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { assignPayload, assignText, groupMoves, holdGroup, latestWithin, newestRow, placedIds, sameGroup, stillUnassigned, stillWaiting } from './homeAssign.js';
import { checkInSteps } from './checkInSteps.js';
import { homeSections } from './homeSections.js';
import { createDayLoader } from '../bookings/dayLoader.js';

const HOLD = [{ service_id: 'h', name: 'Giữ chỗ', duration_minutes: 75 }], REAL = [{ service_id: 's', name: 'Gội', duration_minutes: 60 }];
const bk = (id, o = {}) => ({ id, group_booking_id: 'g', num_guests: 3, status: 'arrived', booking_date: '2026-12-28', branch_id: 'br', start_time: '13:00:00', end_time: '14:15:00', service_id: 'h', service_list: HOLD, employee_id: 'e' + id, ...o });
const all = (o = {}) => [bk(1, o), bk(2), bk(3)];

test('gửi đúng một lần: phần nào không chọn thì không gửi, nhân viên chỉ của khách được chạm', () => {
  const both = assignPayload(bk(1), { serviceIds: ['s', 't'], end: '14:30', employeeId: 'x' });
  assert.deepEqual([both.service_id, both.service_ids, both.start_time, both.end_time, both.employee_id, both.scope], ['s', ['s', 't'], '13:00', '14:30', 'x', 'booking']);
  const staff = assignPayload(bk(1), { employeeId: 'x' });
  assert.ok(!('service_ids' in staff) && staff.end_time === '14:15');
  assert.ok(!('employee_id' in assignPayload(bk(1), { serviceIds: ['s'], end: '14:00', employeeId: null })));
});
test('mèo chỉ chở khách đã đủ dịch vụ và nhân viên', () => {
  assert.deepEqual(placedIds([bk(1, { service_list: REAL }), bk(2), bk(3, { service_list: REAL, employee_id: null })]), [1]);
});
test('câu thông báo', () => {
  assert.deepEqual([assignText({ placed: true, guest: 'Chị Hoa', employee: 'Ngọc' }), assignText({ placed: true, guest: 'Chị Hoa' }), assignText({ placed: false, guest: 'Chị Hoa', employee: undefined })],
    ['Đã xếp Ngọc cho Chị Hoa', 'Đã xếp lịch Chị Hoa', 'Đã chọn dịch vụ cho Chị Hoa']);
});
const NOW = '13:30', wait = { status: 'confirmed' }, done = { service_list: REAL };
const go = (before, after) => groupMoves(homeSections({ bookings: before, now: NOW }), homeSections({ bookings: after, now: NOW }), before.map(b => b.id));
test('đóng Lịch nhóm: mèo chỉ chở khách đã đổi chỗ, đi tới "Lịch chưa sắp xếp" hoặc "Nhân viên"', () => {
  assert.deepEqual(go(all(wait).map(b => ({ ...b, ...wait })), [bk(1, done), bk(2), bk(3, wait)]), { moved: true, fly: [1, 2] });
  assert.deepEqual(go(all(), [bk(1), bk(2, done), bk(3)]), { moved: true, fly: [2] });
  assert.deepEqual(go(all(), all({ notes: 'x' })), { moved: false, fly: [] }, 'chỉ sửa ghi chú: không chuyển động');
  assert.deepEqual(go(all(done), [bk(1, { ...done, employee_id: 'e9' }), bk(2), bk(3)]), { moved: false, fly: [] }, 'đổi nhân viên, vẫn ở "Nhân viên"');
});
test('đóng Lịch nhóm: thanh toán, hủy, dời ngày, về lại chờ → trượt, không có mèo', () => {
  for (const to of [[bk(1, { ...done, status: 'completed' })], [bk(1, { status: 'cancelled' })], [], [bk(1, wait)]]) assert.deepEqual(go([bk(1, done)], to), { moved: true, fly: [] });
});
test('đóng Lịch nhóm lúc mạng lỗi: Home giữ nguyên danh sách, không hiện lỗi', async () => {
  const screen = { list: null, error: false };
  let ok = true;
  const full = async () => { if (!ok) throw new Error('mạng'); return ['Hoa']; };
  const loader = createDayLoader({ full, light: full, show: (v, list) => { screen.list = list; }, fail: () => { screen.list = []; screen.error = true; }, busy: () => {} });
  loader.open('hôm nay');
  await loader.load();
  ok = false;
  await latestWithin(() => loader.pull(), 1000);
  assert.deepEqual(screen, { list: ['Hoa'], error: false });
  const t = Date.now();
  await latestWithin(() => new Promise(() => {}), 30);
  assert.ok(Date.now() - t < 900, 'mạng chậm: không chờ mãi');
});
test('chạm một dòng còn đứng ở chỗ cũ: dùng bản mới nhất, không lưu lại giờ hay dịch vụ cũ', () => {
  const now = [bk(1, { ...done, start_time: '13:15:00', end_time: '14:15:00' }), bk(2)], old = bk(1);
  const row = newestRow(now, old);
  assert.deepEqual([assignPayload(row, { employeeId: 'x' }).start_time, assignPayload(row, { employeeId: 'x' }).service_id], ['13:15', 'h']);
  assert.equal(row.service_list, REAL);
  assert.deepEqual([stillUnassigned(old), stillUnassigned(row), stillUnassigned(bk(1, wait))], [true, false, false], 'đã chọn dịch vụ: không hỏi lại');
  assert.deepEqual([stillWaiting(bk(1, wait)), stillWaiting(bk(1, { status: 'pending' })), stillWaiting(row)], [true, true, false], 'đã tới: ô nét đứt không check-in nữa');
  assert.deepEqual([newestRow([bk(2)], old), stillWaiting(null), stillUnassigned(null)], [null, false, false], 'vừa dời ngày hoặc hủy: không làm gì');
});
test('đóng nhóm này rồi mở nhóm khác ngay: không dùng bản giữ của nhóm trước', () => {
  assert.deepEqual([sameGroup(all(), bk(2)), sameGroup(all(), bk(7, { group_booking_id: 'g2' })), sameGroup([], bk(1)), sameGroup([bk(1, { group_booking_id: null })], bk(1, { group_booking_id: null }))], [true, false, false, false]);
});
test('Lịch nhóm đang mở: Home giữ các khách như lúc mở, khách khác vẫn mới', () => {
  const now = [bk(1, done), bk(9, { notes: 'mới' })];
  assert.deepEqual(holdGroup(now, [bk(1), bk(2)]).map(b => [b.id, b.service_list === HOLD, b.notes]), [[1, true, undefined], [9, true, 'mới'], [2, true, undefined]]);
  assert.equal(holdGroup(now, null), now);
});
test('"Lịch chưa sắp xếp" không mở Chỉnh lịch; mèo bay từ ô sao, chỉ sau khi đã lưu và màn chọn đã đóng', () => {
  const src = fs.readFileSync(new URL('../Bookings.jsx', import.meta.url), 'utf8');
  const body = src.split('const handleHomeAssign = ')[1].split('\n  });')[0];
  assert.ok(!/openDetail|setDetailModal/.test(body));
  const at = ['updateBooking(', 'await sheetGone()', 'landed: placed'].map(x => body.indexOf(x));
  assert.ok(at[0] > 0 && at[0] < at[1] && at[1] < at[2], at.join());
  assert.match(fs.readFileSync(new URL('./checkInFlight.js', import.meta.url), 'utf8'), /'ph-prow'\)\?\.querySelector\('\.ph-star'\)/);
});

// Chạy đúng đoạn handleHomeAssign trong Bookings.jsx với đồ giả: elsewhere = bản Home vừa nhận từ máy khác lúc khay cuối đang mở
async function assignWhile(start, elsewhere, picks = {}) {
  const src = fs.readFileSync(new URL('../Bookings.jsx', import.meta.url), 'utf8');
  const body = src.split('const handleHomeAssign = ')[1].split('\n  });')[0] + '\n  })';
  const asked = [], saved = [], toasts = [], ref = { current: [start, bk(2)] };
  const last = checkInSteps({ booking: start }).at(-1), pick = { service: ['s'], staff: 'x', ...picks };
  const deps = {
    run: (_key, fn) => fn(), bookingsRef: ref, newestRow, stillUnassigned, checkInSteps, assignPayload, placedIds, assignText,
    pendingCheckIns: { has: () => false, start() {}, finish() {} }, setFrozen() {}, refreshBookingsOnly() {}, sheetGone: async () => {},
    askCheckIn: async kind => { asked.push(kind); if (kind === last) ref.current = [{ ...start, ...elsewhere }, bk(2)]; return pick[kind]; },
    calculateEndTime: () => '14:00', summarize: () => ({ minutes: 60 }), serviceLookup() {}, services: [], staffAvailability: () => [],
    employees: [{ id: 'x', name: 'Ngọc' }], employeeSchedules: [], phoneToast: t => toasts.push(t), describeError: e => e.message,
    runWithPrompts: (send, payload) => send(payload), within: (_ms, fn) => fn(), aliveRef: { current: true }, conflictSheet() {},
    updateBooking: async (id, p) => { saved.push([id, p.service_ids?.[0], p.employee_id, p.start_time]); return { id, service_list: p.service_ids ? REAL : start.service_list }; }
  };
  await new Function(...Object.keys(deps), `return ${body}`)(...Object.values(deps))(start, 'Chị Hoa');
  return { asked, saved, toasts };
}
const CHANGED = ['Lịch của Chị Hoa vừa được đổi. Xem lại trên Home nhé'];
test('máy khác đã chọn dịch vụ hoặc nhân viên lúc đang chọn: không lưu đè, có báo', async () => {
  for (const elsewhere of [{ ...done, employee_id: 'e2', employee_picked: true }, done, { employee_id: 'e2', employee_picked: true }]) {
    assert.deepEqual(await assignWhile(bk(1), elsewhere), { asked: ['service', 'staff'], saved: [], toasts: CHANGED });
  }
});
test('khách đã thanh toán, đã hủy hay về lại chờ lúc đang chọn: không lưu đè, có báo', async () => {
  for (const status of ['completed', 'cancelled', 'confirmed']) assert.deepEqual(await assignWhile(bk(1), { status }), { asked: ['service', 'staff'], saved: [], toasts: CHANGED });
});
test('chọn bình thường vẫn lưu; chỉ đổi giờ ở máy khác thì lưu theo giờ mới', async () => {
  assert.deepEqual(await assignWhile(bk(1), {}), { asked: ['service', 'staff'], saved: [[1, 's', 'x', '13:00']], toasts: [] });
  assert.deepEqual((await assignWhile(bk(1), { start_time: '14:00:00' })).saved, [[1, 's', 'x', '14:00']]);
  assert.deepEqual((await assignWhile(bk(1), {}, { staff: null })).saved, [[1, 's', undefined, '13:00']], 'đóng khay nhân viên: vẫn lưu dịch vụ');
  assert.deepEqual(await assignWhile(bk(1, { ...done, employee_id: null }), {}), { asked: ['staff'], saved: [[1, undefined, 'x', '13:00']], toasts: [] }, 'chỉ thiếu nhân viên');
});
