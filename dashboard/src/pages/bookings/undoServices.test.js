// "Hoàn tác" thêm / đổi dịch vụ: phải trả lại cả dịch vụ, không chỉ giờ kết thúc (tester 29/12, Lịch nhóm, khách đầu tiên)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { placementOnto, undoPayload } from './autoSave.js';
import { savedPayload } from './contactSave.js';
import { initialServiceIds, sameList } from './serviceList.js';
import { createSeenBase } from './seenBase.js';

const list = (...ids) => ids.map(service_id => ({ service_id }));
const hoa = { id: 'b1', status: 'confirmed', group_booking_id: 'g', branch_id: 'br', booking_date: '2026-12-29', start_time: '20:00:00', end_time: '21:00:00',
  service_id: 's1', service_list: list('s1'), employee_id: 'e1', notes: 'cũ', customer_id: 'c1', customers: { id: 'c1', name: 'Hoa' }, temporary_name: null };
const more = { service_id: 's1', service_list: list('s1', 's2'), end_time: '21:30:00' };

test('màn đang mở còn giữ dịch vụ cũ (chưa tải lại được) → vẫn gửi trả danh sách cũ', () => {
  const p = undoPayload(hoa, { ...hoa, ...more }, hoa, { scope: 'booking' });
  assert.deepEqual([p.service_ids, p.end_time], [['s1'], '21:00']);
});
test('lần lưu không đổi dịch vụ → không gửi danh sách dịch vụ', () => {
  assert.equal('service_ids' in undoPayload(hoa, { ...hoa, employee_id: 'e2' }, hoa), false);
});
test('nhận phần đặt lịch vừa lưu: giờ, dịch vụ, nhân viên theo máy chủ; ghi chú và khách trên màn giữ nguyên', () => {
  const now = placementOnto({ ...hoa, notes: 'đang sửa' }, { ...hoa, ...more, employee_id: 'e2', employees: { name: 'Vy' }, notes: 'khác', customers: { name: 'X' }, oldBooking: hoa, undo: {} });
  assert.deepEqual([now.end_time, initialServiceIds(now), now.employee_id, now.employees.name], ['21:30:00', ['s1', 's2'], 'e2', 'Vy']);
  assert.deepEqual([now.notes, now.customers, 'oldBooking' in now, 'undo' in now], ['đang sửa', hoa.customers, false, false]);
  assert.equal(placementOnto(hoa, { id: 'b1' }), hoa, 'máy chủ không trả lịch: giữ nguyên');
});

// Chạy đúng các hàm trong Bookings.jsx với đồ giả
const src = fs.readFileSync(new URL('../Bookings.jsx', import.meta.url), 'utf8');
const bodyOf = (name, end) => src.split(`const ${name} = `)[1].split(end)[0] + end.replace(/;\s*$/, '');
async function saveGuest(name, args, saved, openId, { list0 = [hoa, { ...hoa, id: 'b2' }], groupView = true } = {}) {
  const open = { ...hoa, id: openId };
  let view = groupView; // như handleOpenDetail thật: chỉ còn là nhóm khi danh sách có từ hai khách
  const bookingsRef = { current: list0 }, latestDetailRef = { current: open }, opened = [], undone = [];
  const deps = {
    run: (_key, fn) => fn(), sameList, initialServiceIds, savedPayload, placementOnto, serviceLookup() {}, services: [], calculateEndTime: () => '21:30', summarize: () => ({ minutes: 90 }),
    seenBase: createSeenBase(), runWithPrompts: (send, p) => send(p), updateBooking: async () => saved, loadBookings: async () => {}, // tải lại không được: danh sách không đổi
    placementToast: () => 'đã lưu', phoneToast() {}, undoToast: (_t, undo) => undone.push(undo), undoAutoSave() {}, describeError: e => e.message, needsReload: () => false, reloadNewest() {},
    savedChange: (before, after) => ({ before, after }), employees: [], bookingsRef, latestDetailRef, detailGroupModeRef: { current: groupView }, setDetailGroupMode: v => { view = v; },
    showBookings: rows => { bookingsRef.current = rows; }, handleOpenDetail: (b, o) => { latestDetailRef.current = b; view = o.groupMode && bookingsRef.current.length > 1; opened.push([b.id, initialServiceIds(b), b.employee_id, o.groupMode]); }
  };
  const make = new Function(...Object.keys(deps), `const takeSaved = ${bodyOf('takeSaved', '\n  };')}; return ${bodyOf(name, '\n  });')}`);
  assert.equal(await make(...Object.values(deps))(...args, {}), true);
  return { opened, view, undone: undone.length, rows: bookingsRef.current.map(b => [b.id, initialServiceIds(b), b.employee_id]) };
}
test('Lịch nhóm: lưu cho khách đang là lịch mở → màn nhận ngay bản vừa lưu, kể cả khi tải lại không được', async () => {
  const svc = await saveGuest('handleGuestServices', [hoa, ['s1', 's2']], { ...hoa, ...more }, 'b1');
  assert.deepEqual(svc, { opened: [['b1', ['s1', 's2'], 'e1', true]], view: true, undone: 1, rows: [['b1', ['s1', 's2'], 'e1'], ['b2', ['s1'], 'e1']] });
  const staff = await saveGuest('handleGuestStaff', [hoa, 'e2'], { ...hoa, employee_id: 'e2' }, 'b1');
  assert.deepEqual(staff.opened, [['b1', ['s1'], 'e2', true]]);
});
test('Lịch nhóm: lưu cho khách khác → màn không nhảy sang khách đó, danh sách vẫn nhận bản mới', async () => {
  const r = await saveGuest('handleGuestServices', [{ ...hoa, id: 'b2' }, ['s1', 's2']], { ...hoa, ...more, id: 'b2' }, 'b1');
  assert.deepEqual([r.opened, r.rows], [[], [['b1', ['s1'], 'e1'], ['b2', ['s1', 's2'], 'e1']]]);
});
test('vừa dời sang ngày khác → rời danh sách đang xem, không nằm lại dưới ngày cũ', async () => {
  const r = await saveGuest('handleGuestStaff', [hoa, 'e2'], { ...hoa, employee_id: 'e2', booking_date: '2026-12-30' }, 'b1');
  assert.deepEqual(r.rows.map(x => x[0]), ['b2']);
});
test('Lịch nhóm: lần tải lại trước không được (danh sách trống) → lưu tiếp vẫn ở màn nhóm; đang xem một khách thì vẫn một khách', async () => {
  const after = async opts => (await saveGuest('handleGuestServices', [hoa, ['s1', 's2']], { ...hoa, ...more }, 'b1', { list0: [], ...opts })).view;
  assert.deepEqual([await after(), await after({ groupView: false })], [true, false]);
});
