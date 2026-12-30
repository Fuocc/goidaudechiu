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
test('500 ngày bất kỳ: hai bên luôn ra cùng thứ tự', () => {
  let seed = 7;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };
  for (let i = 0; i < 500; i++) {
    const bookings = Array.from({ length: rnd(12) }, () => bk(['A', 'B', 'C', 'D', 'E', null][rnd(6)], {
      status: ['pending', 'confirmed', 'arrived', 'completed', 'cancelled'][rnd(5)],
      ...(rnd(3) ? {} : { internal_note: HOLD, hold_expires_at: new Date(NOW + (rnd(3) - 1) * 1000).toISOString() })
    }));
    both({ bookings, tourOrder: staff.map(e => e.id).filter(() => rnd(3)).sort(() => rnd(3) - 1) });
  }
});
