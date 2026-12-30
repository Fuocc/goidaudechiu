// Thứ tự nhân viên kéo tay trên Home, chỉ cho hôm nay (chủ 30/12) — docs/booking-rules.md › "Order set by hand on Home"
const test = require('node:test');
const assert = require('node:assert/strict');
const { saveDayOrder, loadDayOrder } = require('./staffOrder');
const { placeBookings } = require('./bookingEngine');
const { reassignEmployee } = require('./bookingChange');
const { fakeDb } = require('./testing/fakeDb');
const { requiredRoleFor } = require('../middleware/security');

const DAY = '2026-12-30', KEY = 'staff_order_br1';
const NOW = new Date('2026-12-30T06:00:00Z');
const bk = (id, employee_id, o = {}) => ({ id, employee_id, branch_id: 'br1', booking_date: DAY, status: 'confirmed', start_time: '10:00', end_time: '11:00', bed_id: null, ...o });

// fakeDb + bảng settings ghi được: khóa trùng báo 23505, lệnh sửa so được value->>rev như PostgREST
function db({ bookings = [], value, tour, race } = {}) {
  const base = fakeDb({ date: DAY, bookings, beds: 9 });
  const table = new Map([...(value ? [[KEY, value]] : []), ...(tour ? [['tour_order_br1', tour]] : [])]);
  let before = race;
  const step = () => { const f = before; before = null; f?.(table); };
  const from = (name) => {
    if (name !== 'settings') return base.from(name);
    const read = (key) => ({ maybeSingle: async () => ({ data: table.has(key) ? { value: table.get(key) } : null, error: null }) });
    return {
      select: () => ({ eq: (_k, key) => read(key), in: async () => ({ data: [], error: null }) }),
      insert: async ({ key, value: v }) => { step(); if (table.has(key)) return { error: { code: '23505' } }; table.set(key, v); return { error: null }; },
      update: ({ value: v }) => ({ eq: (_k, key) => ({ eq: (path, rev) => ({ select: async () => {
        assert.equal(path, 'value->>rev'); step();
        if (table.get(key)?.rev !== rev) return { data: [], error: null };
        table.set(key, v); return { data: [{ key }], error: null };
      } }) }) })
    };
  };
  return { ...base, from, saved: () => table.get(KEY) };
}
const save = (d, order, o = {}) => saveDayOrder(d, { branchId: 'br1', date: DAY, order, now: NOW, ...o });
const place = async (d, start, n = 1) => {
  const items = Array.from({ length: n }, (_, ref) => ({ ref, start, end: `${+start.slice(0, 2) + 1}${start.slice(2)}`, autoEmployee: true }));
  const r = await placeBookings(d, { source: 'staff', branchId: 'br1', date: DAY, items,
    build: a => ({ inserts: a.map(({ ref, employee_id, bed_id }) => ({ employee_id, bed_id, branch_id: 'br1', booking_date: DAY, start_time: items[ref].start, end_time: items[ref].end })) }) });
  return r.assignments.map(a => a.employee_id);
};

test('người kéo lên đầu nhận lịch tiếp theo dù nhiều lịch hơn, rồi về chỗ thường', async () => {
  const d = db({ bookings: [bk('1', 'e4'), bk('2', 'e4', { start_time: '12:00', end_time: '13:00' })], tour: ['e1', 'e2', 'e4'] });
  assert.equal((await save(d, ['e4'])).ok, true);
  assert.deepEqual(d.saved().days[DAY], { queue: ['e4'], had: ['1|e4', '2|e4'] });
  assert.deepEqual([await place(d, '17:00'), await place(d, '17:00'), await place(d, '19:00')], [['e4'], ['e1'], ['e2']]);
});
test('lịch chuyển giữa hai người đang giữ chỗ: người nhận đã dùng chỗ, người giao vẫn còn', async () => {
  const mine = ['10:00', '12:00', '14:00', '19:00'].map((start_time, i) => bk(`a${i}`, 'e1', { start_time, end_time: `${+start_time.slice(0, 2) + 1}:00` }));
  const one = db({ bookings: [mine[0]], tour: ['e1', 'e2', 'e4'] });
  await save(one, ['e4', 'e1']);
  one.row('a0').employee_id = 'e4'; // chuyển tay
  assert.deepEqual([await place(one, '17:00'), await place(one, '19:00')], [['e1'], ['e2']]);

  const sick = db({ bookings: mine, tour: ['e1', 'e2', 'e4'] });
  await save(sick, ['e4', 'e1']);
  const { moved } = await reassignEmployee(sick, { source: 'ai', fromEmployeeId: 'e1', date: DAY });
  assert.deepEqual(moved.map(m => m.new_employee_id), ['e4', 'e2', 'e2', 'e4']); // lịch đầu theo thứ tự kéo tay, sau đó chia theo số lịch
});
test('mã chi nhánh hoặc nhân viên bịa: từ chối, không phải lỗi máy chủ; lỗi khác vẫn báo lỗi', async () => {
  const failing = (code) => ({ from: () => { const q = { select: () => q, eq: () => q, neq: () => q, in: async () => ({ error: { code } }), maybeSingle: async () => ({ error: { code } }), then: ok => ok({ error: { code } }) }; return q; } });
  assert.equal((await save(failing('22P02'), ['x'])).status, 400);
  await assert.rejects(() => save(failing('08006'), ['x']));
});
test('bận lúc đó thì người sau nhận, còn chỗ thì vẫn giữ cho lần tới', async () => {
  const d = db({ bookings: [bk('1', 'e4', { start_time: '17:00', end_time: '18:00' })], tour: ['e1', 'e2', 'e4'] });
  await save(d, ['e4', 'e2']);
  assert.deepEqual([await place(d, '17:30'), await place(d, '19:00')], [['e2'], ['e4']]);
});
test('nhóm: mỗi khách một người theo thứ tự kéo tay, rồi mới theo số lịch', async () => {
  const d = db({ tour: ['e1', 'e2', 'e4'] });
  await save(d, ['e4', 'e2']);
  assert.deepEqual(await place(d, '17:00', 3), ['e4', 'e2', 'e1']);
});
test('ngày khác không theo thứ tự này; ngày đã qua bị bỏ ở lần lưu sau', async () => {
  const d = db({ value: { rev: 'r0', days: { '2026-12-29': { queue: ['e1'], had: [] } } } });
  assert.equal(await loadDayOrder(d, 'br1', DAY), null);
  await save(d, ['e2'], { base: 'r0' });
  assert.deepEqual(Object.keys(d.saved().days), [DAY]);
  for (const date of ['2026-12-29', '2026-12-31', undefined]) assert.equal((await save(d, ['e1'], { date, base: d.saved().rev })).status, 400);
  assert.equal((await saveDayOrder(d, { branchId: 'br1', date: '2026-12-31', order: ['e1'], base: d.saved().rev, now: new Date('2026-12-30T17:30:00Z') })).ok, true); // 0:30 sáng 31/12 ở VN
});
test('hai máy: máy đang thấy bản cũ không đè được, kể cả khi lưu cùng lúc', async () => {
  const d = db();
  const first = await save(d, ['e1']);
  const late = await save(d, ['e2']);
  assert.deepEqual([late.status, late.code, late.value.rev], [409, 'ORDER_CHANGED', first.value.rev]);
  assert.equal((await save(d, ['e2'], { base: first.value.rev })).ok, true);

  const other = { rev: 'other', days: {} };
  for (const value of [undefined, { rev: 'r0', days: {} }]) {
    const same = db({ value, race: t => t.set(KEY, other) });
    const r = await save(same, ['e1'], { base: value?.rev ?? null });
    assert.deepEqual([r.code, r.value.rev, same.saved().rev], ['ORDER_CHANGED', 'other', 'other']);
  }
});
test('gửi lại đúng thứ tự vừa lưu mà chưa có trả lời: coi như đã lưu, không báo máy khác', async () => {
  const d = db();
  const first = await save(d, ['e1', 'e2']);
  const again = await save(d, ['e1', 'e2']);
  assert.deepEqual([again.ok, again.value.rev], [true, first.value.rev]);
});
test('người không còn ở chi nhánh thì bỏ qua; dữ liệu sai thì từ chối', async () => {
  const d = db();
  assert.deepEqual((await save(d, ['e3', 'e2'])).value.days[DAY].queue, ['e2']);
  for (const order of [undefined, [], 'e1', ['e1', 'e1'], [1], ['e3'], Array.from({ length: 101 }, (_, i) => `x${i}`)]) assert.equal((await save(db(), order)).status, 400, JSON.stringify(order)?.slice(0, 40));
  assert.equal((await save(db(), ['e1'], { branchId: null })).status, 400);
});
test('không đọc được thứ tự kéo tay: vẫn đặt được lịch', async () => {
  const d = db({ tour: ['e2', 'e1', 'e4'] });
  const from = (name) => {
    if (name !== 'settings') return d.from(name);
    const q = d.from(name);
    return { ...q, select: () => ({ ...q.select(), eq: (k, key) => (key === KEY ? { maybeSingle: async () => ({ data: null, error: new Error('hỏng') }) } : q.select().eq(k, key)) }) };
  };
  const log = console.error; console.error = () => {};
  try { assert.deepEqual(await place({ ...d, from }, '17:00'), ['e2']); } finally { console.error = log; }
});
test('nhân viên được đổi thứ tự hôm nay; cài đặt khác vẫn cần admin', () => {
  assert.deepEqual([requiredRoleFor('POST', '/settings/staff-order'), requiredRoleFor('POST', '/settings'), requiredRoleFor('GET', '/settings')], ['staff', 'admin', 'staff']);
});
