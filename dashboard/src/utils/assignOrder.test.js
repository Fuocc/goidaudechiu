// Home và máy chủ phải xếp nhân viên giống nhau (chủ 30/12): chạy cả hai bản của luật trên cùng một ngày
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { sortByAssignOrder } from './assignOrder.js';

const server = createRequire(import.meta.url)('../../../backend/lib/tourOrder.js').sortByAssignOrder;
const NOW = Date.parse('2026-12-30T06:00:00Z');
const staff = ['A', 'B', 'C', 'D', 'E'].map(id => ({ id }));
const HOLD = '[GIỮ CHỖ TẠM THỜI] ...';
const both = (o) => {
  const ours = sortByAssignOrder(staff, { now: NOW, ...o }).map(e => e.id).join('');
  assert.equal(ours, server(staff, { now: NOW, ...o }).map(e => e.id).join(''), JSON.stringify(o));
  return ours;
};
const bk = (employee_id, o = {}) => ({ employee_id, status: 'confirmed', ...o });

test('ít lịch trước, bằng nhau theo tour, ngoài tour đứng sau', () => {
  assert.equal(both({}), 'ABCDE');
  assert.equal(both({ tourOrder: ['C', 'gone', 'A'] }), 'CABDE');
  assert.equal(both({ tourOrder: ['C', 'A'], bookings: [bk('C'), bk('C', { status: 'completed' }), bk('A', { status: 'arrived' }), bk('B', { status: 'cancelled' }), bk(null)] }), 'BDEAC');
});
test('giữ chỗ online: còn hạn thì tính, hết hạn thì không, ghi hạn kiểu nào cũng vậy', () => {
  const hold = (o) => both({ bookings: [bk('A', { status: 'pending', internal_note: HOLD, ...o })] });
  const iso = (ms) => new Date(NOW + ms).toISOString();
  assert.equal(hold({ hold_expires_at: iso(1000) }), 'BCDEA');
  assert.equal(hold({ hold_expires_at: iso(0) }), 'ABCDE');
  assert.equal(hold({ internal_note: `${HOLD} EXPIRES:${NOW + 1000}` }), 'BCDEA');
  assert.equal(hold({ internal_note: `${HOLD} EXPIRES:${NOW - 1000}` }), 'ABCDE');
  assert.equal(hold({ created_at: iso(-9 * 60000) }), 'BCDEA');
  assert.equal(hold({ created_at: iso(-11 * 60000) }), 'ABCDE');
  assert.equal(hold({}), 'ABCDE');
});
test('thứ tự kéo tay đứng trước số lịch và tour; đã có lịch mới thì thôi', () => {
  const bookings = [bk('C', { id: '1' }), bk('C', { id: '2' }), bk('B', { id: '3' })], tourOrder = ['E', 'A'];
  const dayOrder = { queue: ['C', 'B', 'gone'], had: ['1|C', '2|C', '3|B'] };
  assert.equal(both({ bookings, tourOrder, dayOrder }), 'CBEAD');
  assert.equal(both({ bookings: [...bookings, bk('C', { id: '4' })], tourOrder, dayOrder }), 'BEADC');
  assert.equal(both({ bookings: [...bookings, bk('C', { id: '4', status: 'cancelled' })], tourOrder, dayOrder }), 'CBEAD');
  // lịch 1 chuyển từ C sang B: B đã dùng chỗ, C vẫn còn
  assert.equal(both({ bookings: [bk('B', { id: '1' }), ...bookings.slice(1)], tourOrder, dayOrder }), 'CEADB');
});
test('500 ngày bất kỳ: hai bên luôn ra cùng thứ tự', () => {
  let seed = 7;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };
  for (let i = 0; i < 500; i++) {
    const bookings = Array.from({ length: rnd(12) }, (_, id) => bk(['A', 'B', 'C', 'D', 'E', null][rnd(6)], {
      id, status: ['pending', 'confirmed', 'arrived', 'completed', 'cancelled'][rnd(5)],
      ...(rnd(3) ? {} : { internal_note: HOLD, hold_expires_at: new Date(NOW + (rnd(3) - 1) * 1000).toISOString() })
    }));
    const some = () => staff.map(e => e.id).filter(() => rnd(3)).sort(() => rnd(3) - 1);
    both({ bookings, tourOrder: some(), dayOrder: rnd(2) ? { queue: some(), had: bookings.filter(() => rnd(2)).map(b => `${b.id}|${rnd(4) ? b.employee_id : 'A'}`) } : null });
  }
});
