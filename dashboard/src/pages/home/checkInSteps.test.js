import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkInGuests, checkInSteps, opensGroup, seenDates, waitingGuests } from './checkInSteps.js';

// Check-in từ Home (#52, docs/booking-rules.md › "Check-in from Home"): bước nào đã có thì bỏ qua.
// Nhân viên: luôn hỏi, trừ khi nhân viên / admin đã chọn (employee_picked, owner 23/12)
const REAL = [{ service_id: 'y1', name: 'Ý dễ chịu' }];
const HOLD = [{ service_id: 'gc', name: 'Giữ chỗ' }];
const bk = (o = {}) => ({ id: 'b1', service_list: REAL, employee_id: 'e1', employee_picked: true, ...o });

test('đủ dịch vụ thật + nhân viên do staff chọn → không bước nào, một chạm là check-in', () => {
  assert.deepEqual(checkInSteps({ booking: bk() }), []);
});

test('nhân viên do app tự xếp, hoặc lịch cũ chưa có ghi nhận → vẫn hỏi nhân viên', () => {
  assert.deepEqual(checkInSteps({ booking: bk({ employee_picked: false }) }), ['staff']);
  assert.deepEqual(checkInSteps({ booking: bk({ employee_picked: undefined }) }), ['staff']);
  assert.deepEqual(checkInSteps({ booking: bk({ service_list: HOLD, employee_picked: false }) }), ['service', 'staff']);
});

test('chỉ "Giữ chỗ", staff đã chọn nhân viên → chỉ hỏi dịch vụ, giữ nhân viên', () => {
  assert.deepEqual(checkInSteps({ booking: bk({ service_list: HOLD }) }), ['service']);
});

test('dịch vụ thật, chưa có nhân viên → chỉ hỏi nhân viên', () => {
  assert.deepEqual(checkInSteps({ booking: bk({ employee_id: null }) }), ['staff']);
});

test('"Giữ chỗ" + chưa có nhân viên → hỏi dịch vụ rồi nhân viên', () => {
  assert.deepEqual(checkInSteps({ booking: bk({ service_list: HOLD, employee_id: null }) }), ['service', 'staff']);
});

test('lịch chưa có danh sách dịch vụ: đọc dịch vụ chính (services)', () => {
  const old = bk({ service_list: undefined, services: { name: 'Giữ chỗ' } });
  assert.deepEqual(checkInSteps({ booking: old }), ['service']);
});

// Chủ chốt 26/12: "Just open up the group view"
test('nhóm còn từ 2 khách đang chờ → mở thẳng Lịch nhóm; còn 1 khách chờ, hoặc lịch lẻ → check-in như thường', () => {
  const g = (id, o = {}) => ({ id, status: 'confirmed', booking_date: '2026-12-26', branch_id: 'x', ...o });
  assert.equal(opensGroup(g('a'), [g('a'), g('b', { status: 'pending' })]), true);
  assert.equal(opensGroup(g('a'), [g('a'), g('b'), g('c', { status: 'arrived' })]), true);
  assert.equal(opensGroup(g('a'), [g('a'), g('b', { status: 'arrived' }), g('c', { status: 'cancelled' })]), false);
  assert.equal(opensGroup(g('a'), [g('a'), g('b', { booking_date: '2026-12-27' })]), false, 'khách kia hẹn ngày khác');
  assert.equal(opensGroup(g('a'), []), false);
});

// Khung giờ khi check-in (để tìm NV rảnh + ghi trong khay "Vẫn lưu?"): bắt đầu = giờ VN làm tròn 5 phút như backend
import { checkInWindow } from './checkInSteps.js';
const at = (iso) => new Date(iso);

test('khung check-in theo giờ VN, làm tròn mốc 5 phút gần nhất (4:01 → 4:00, 4:03 → 4:05)', () => {
  assert.deepEqual(checkInWindow(at('2026-12-02T09:01:00Z'), 60), { start: '16:00', end: '17:00' });
  assert.deepEqual(checkInWindow(at('2026-12-02T09:03:00Z'), 75), { start: '16:05', end: '17:20' });
});

test('khung check-in không phụ thuộc múi giờ của điện thoại; không vượt 23:55', () => {
  assert.equal(checkInWindow(at('2026-12-02T16:58:00Z'), 30).start, '23:55');
});

// Dòng trong "Lịch chưa sắp xếp" mở thẳng màn chọn còn thiếu; thiếu cả hai thì chọn dịch vụ xong hỏi luôn nhân viên (owner 23/12)

test('Lịch chưa sắp xếp: thiếu dịch vụ + nhân viên → hỏi dịch vụ rồi nhân viên; thiếu một thứ → chỉ hỏi thứ đó', () => {
  assert.deepEqual(checkInSteps({ booking: bk({ service_list: HOLD, employee_id: null }) }), ['service', 'staff']);
  assert.deepEqual(checkInSteps({ booking: bk({ service_list: HOLD }) }), ['service']);
  assert.deepEqual(checkInSteps({ booking: bk({ service_list: HOLD, employee_picked: false }) }), ['service', 'staff']);
  assert.deepEqual(checkInSteps({ booking: bk({ employee_id: null }) }), ['staff']);
});

test('Cả nhóm = khách còn đang chờ, cùng ngày và cùng chi nhánh với khách được chạm', () => {
  const g = (id, o = {}) => ({ id, status: 'confirmed', booking_date: '2026-12-25', branch_id: 'x', ...o });
  const all = [g('a'), g('b', { status: 'pending' }), g('c', { status: 'arrived' }), g('d', { status: 'completed' }), g('e', { status: 'cancelled' }),
    g('f', { booking_date: '2026-12-26' }), g('h', { branch_id: 'y' }), g('i', { branch_id: undefined, branches: { id: 'x' } })];
  assert.deepEqual(checkInGuests(all[0], all).map(b => b.id), ['a', 'b', 'i']);
  assert.deepEqual(checkInGuests(all[0], []).map(b => b.id), ['a'], 'lịch lẻ → chỉ khách này');
});

test('gửi kèm ngày của từng khách đúng như đang thấy trên màn, để máy chủ biết lịch vừa bị dời ngày', () => {
  assert.deepEqual(seenDates([{ id: 'a', booking_date: '2027-03-01' }, { id: 'b', booking_date: '2027-03-01' }]), { a: '2027-03-01', b: '2027-03-01' });
});

test('"Cả nhóm đã tới" khi khách đang mở đã được máy khác check-in: gửi theo một khách còn chờ', () => {
  const g = (id, status) => ({ id, status, booking_date: '2026-12-26', branch_id: 'x' });
  const all = [g('a', 'arrived'), g('b', 'confirmed'), g('c', 'pending')];
  assert.deepEqual(waitingGuests(all[0], all).map(b => b.id), ['b', 'c']);
});
