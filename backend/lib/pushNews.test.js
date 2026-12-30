// Thông báo đẩy lên điện thoại (chủ 30/12) — docs/booking-rules.md › "Phone notifications". Không gửi push thật: send là hàm giả
const test = require('node:test');
const assert = require('node:assert/strict');
const { createPushNews, QUIET_MS } = require('./pushNews');
const { changeBooking, changeStatus, restoreBookings } = require('./bookingChange');
const express = require('express');
const { rememberDevice, currentDevice, deviceOf } = require('./requestDevice');
const { fakeDb } = require('./testing/fakeDb');

const START = Date.parse('2026-12-30T13:00:00+07:00');
const NAMES = {
  branches: { cn1: 'CN 1 - Lê Văn Huân', cn2: 'CN 2 - Hoàng Hoa Thám' }, employees: { trang: 'Trang', chi: 'Chi', ti: 'Tí' },
  customers: { c1: 'Anh Minh' }, services: { gc: 'Giữ chỗ', ydc: 'Ý dễ chịu', yvn: 'Ý vỗ nhẹ' }
};
let made = 0;
const bk = (id, o = {}) => ({ id, status: 'confirmed', booking_date: '2026-12-30', start_time: '17:10:00', end_time: '18:10:00', branch_id: 'cn1', employee_id: 'trang',
  customer_id: null, temporary_name: 'Lan Anh', service_id: 'ydc', group_booking_id: null, created_at: `2026-12-30T01:00:${String(++made % 60).padStart(2, '0')}`, ...o });

// Một máy chủ thu nhỏ: bảng lịch, đồng hồ, máy đăng ký nhận tin. do(...) sửa lịch rồi báo như broadcastSSE
function world({ rows = [], subs = [{ id: 1, endpoint: 'a' }], fail, shift = {}, active = true, broken, blockedAccounts } = {}) {
  const w = { now: START, rows: new Map(rows.map(b => [b.id, b])), sent: [], timers: new Map(), gone: [], n: 0 };
  const nest = (b) => ({ ...b, customers: name('customers', b.customer_id), employees: name('employees', b.employee_id), branches: name('branches', b.branch_id),
    booking_services: (b.list || [b.service_id]).map((service_id, position) => ({ position, service_id, services: name('services', service_id) })) });
  const name = (t, id) => (NAMES[t][id] ? { name: NAMES[t][id] } : null);
  const table = (t) => (t === 'bookings' ? [...w.rows.values()].map(nest) : t === 'push_subscriptions' ? subs
    : t === 'employee_schedules' ? Object.keys(NAMES.employees).map(employee_id => ({ employee_id, date: '2026-12-30', start_time: '09:00:00', end_time: '21:00:00', is_day_off: false, ...shift }))
      : Object.entries(NAMES[t]).map(([id, name]) => ({ id, name, is_active: active })));
  const query = (t, rows) => ({
    in: (c, ids) => query(t, rows.filter(r => ids.includes(r[c]))), eq: (c, v) => query(t, rows.filter(r => r[c] === v)), neq: (c, v) => query(t, rows.filter(r => r[c] !== v)),
    then: (ok) => ok(t === broken ? { error: new Error('hỏng') } : { data: rows })
  });
  const supabase = { from: (t) => ({
    select: () => query(t, table(t)),
    delete: () => ({ eq: async (_c, id) => { w.gone.push(id); return {}; } })
  }) };
  w.news = createPushNews({ supabase, blockedAccounts, clock: () => w.now, setTimer: (f, ms) => { w.timers.set(++w.n, { f, at: w.now + ms }); return w.n; }, clearTimer: id => w.timers.delete(id),
    send: async (sub, payload, options) => { if (fail) throw Object.assign(new Error('x'), { statusCode: fail }); w.sent.push({ to: sub.endpoint, ...JSON.parse(payload), options }); } });
  w.wait = async (ms = QUIET_MS) => {
    const end = w.now + ms;
    for (;;) {
      const next = [...w.timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break;
      w.timers.delete(next[0]); w.now = Math.max(w.now, next[1].at);
      await next[1].f();
    }
    w.now = end;
  };
  w.add = (...list) => list.forEach(b => { w.rows.set(b.id, b); w.news.note(b, undefined, w.device); });
  w.set = (id, o) => { const before = w.rows.get(id); w.rows.set(id, { ...before, ...o }); w.news.note(w.rows.get(id), before, w.device); };
  w.remove = (id) => { const before = w.rows.get(id); w.rows.delete(id); w.news.note({ id }, before, w.device); };
  w.said = () => w.sent.splice(0).map(m => [m.title, m.body]);
  return w;
}
const one = async (rows, act, ms) => { const w = world({ rows }); act(w); await w.wait(ms); return w.said(); };

test('lịch mới: khách và giờ ở tiêu đề', async () => {
  assert.deepEqual(await one([], w => w.add(bk('a', { service_id: 'gc' }))), [['Lan Anh · 5:10 PM hôm nay', 'Chưa chọn dịch vụ · Trang · CN 1']]);
  assert.deepEqual(await one([], w => w.add(bk('a', { list: ['yvn', 'ydc'], employee_id: null, temporary_name: null, customer_id: 'c1', booking_date: '2026-12-31', start_time: '10:00:00' }))),
    [['Anh Minh · 10:00 AM ngày mai', 'Ý vỗ nhẹ, Ý dễ chịu · Chưa có nhân viên · CN 1']]);
  assert.deepEqual((await one([], w => w.add(bk('a', { temporary_name: '', booking_date: '2027-01-02', start_time: '12:05:00' }))))[0][0], 'Khách lạ · 12:05 PM ngày 02/01');
});
test('nhóm: một thông báo', async () => {
  const g = { group_booking_id: 'g', temporary_name: null, customer_id: 'c1', branch_id: 'cn2', booking_date: '2026-12-31', start_time: '10:00:00' };
  assert.deepEqual(await one([], w => w.add(bk('a', { ...g, employee_id: 'chi' }), bk('b', { ...g, employee_id: 'ti', service_id: 'gc' }))), [['Anh Minh · 10:00 AM ngày mai', '2 khách · Ý dễ chịu · Chi, Tí · CN 2']]);
});
test('đã hủy: nói nhân viên rảnh lại; quá giờ hẹn thì không ghi giờ; đã xóa cũng là hủy', async () => {
  const text = ['Đã hủy: Lan Anh · 5:10 PM hôm nay', 'Ý dễ chịu · CN 1 · Trang rảnh lại lúc 5:10 PM'];
  assert.deepEqual(await one([bk('a')], w => w.set('a', { status: 'cancelled' })), [text]);
  assert.deepEqual(await one([bk('a')], w => w.remove('a')), [text]);
  assert.deepEqual(await one([bk('a', { start_time: '12:50:00', end_time: '13:50:00', service_id: 'gc' })], w => w.set('a', { status: 'cancelled' })), [['Đã hủy: Lan Anh · 12:50 PM hôm nay', 'CN 1 · Trang rảnh lại']]);
  assert.equal((await one([bk('a', { employee_id: null })], w => w.set('a', { status: 'cancelled' })))[0][1], 'Ý dễ chịu · CN 1');
});
test('"rảnh lại" chỉ ghi khi đúng: không lịch nào khác trùng giờ, đang trong ca, một nhân viên', async () => {
  const YES = 'Ý dễ chịu · CN 1 · Trang rảnh lại lúc 5:10 PM', NO = 'Ý dễ chịu · Trang · CN 1';
  const body = async (others = [], o = {}, booking = {}) => { const w = world({ rows: [bk('a', booking), ...others], ...o }); w.set('a', { status: 'cancelled' }); await w.wait(); return w.said()[0][1]; };
  const other = (start_time, end_time, o) => [bk('x', { start_time, end_time, ...o })];
  assert.equal(await body(other('18:09:00', '19:00:00')), NO);
  assert.equal(await body(other('16:30:00', '17:11:00', { status: 'arrived', branch_id: 'cn2' })), NO); // chi nhánh khác cũng tính
  assert.equal(await body([...other('16:10:00', '17:10:00'), bk('y', { start_time: '18:10:00', end_time: '19:00:00' })]), YES); // sát giờ, không trùng
  assert.equal(await body(other('17:10:00', '18:10:00', { employee_id: 'chi' })), YES);
  assert.equal(await body(other('17:10:00', '18:10:00', { booking_date: '2026-12-31' })), YES);
  assert.equal(await body(other('17:10:00', '18:10:00', { status: 'cancelled' })), YES);
  const hold = (hold_expires_at) => other('17:10:00', '18:10:00', { status: 'pending', internal_note: '[GIỮ CHỖ TẠM THỜI] x', hold_expires_at });
  assert.deepEqual([await body(hold('2026-12-30T13:05:00+07:00')), await body(hold('2026-12-30T12:59:00+07:00'))], [NO, YES]);
  for (const shift of [{ end_time: '18:00:00' }, { start_time: '17:30:00' }, { is_day_off: true }, { start_time: null, end_time: null }, { date: '2026-12-29' }]) assert.equal(await body([], { shift }), NO, JSON.stringify(shift));
  assert.equal(await body([], { active: false }), NO);
  assert.equal(await body(other('12:30:00', '14:00:00'), {}, { start_time: '12:50:00', end_time: '13:50:00' }), NO); // đã quá giờ hẹn cũng vậy
  const log = console.error; console.error = () => {};
  try { assert.equal(await body([], { broken: 'employee_schedules' }), NO); } finally { console.error = log; } // không đọc được ca: vẫn báo hủy
});
test('"rảnh lại" với nhóm: một khách hủy thì xét nhân viên của khách đó; hai khách cùng một nhân viên thì xét cả hai', async () => {
  const g = { group_booking_id: 'g' };
  let w = world({ rows: [bk('a', { ...g, employee_id: 'chi' }), bk('b', { ...g, employee_id: 'ti' })] });
  w.set('b', { status: 'cancelled' }); await w.wait();
  assert.equal(w.said()[0][1], 'Ý dễ chịu · CN 1 · Tí rảnh lại lúc 5:10 PM');
  w = world({ rows: [bk('a', g), bk('b', { ...g, end_time: '19:00:00' }), bk('x', { start_time: '18:30:00', end_time: '19:30:00' })] });
  w.set('a', { status: 'cancelled' }); w.set('b', { status: 'cancelled' }); await w.wait();
  assert.equal(w.said()[0][1], '2 khách · Ý dễ chịu · Trang · CN 1');
});
test('đã dời: giờ, ngày, chi nhánh', async () => {
  const move = async (o) => (await one([bk('a')], w => w.set('a', o)))[0];
  assert.deepEqual(await move({ start_time: '18:00:00', end_time: '19:00:00' }), ['Lan Anh đổi sang 6:00 PM hôm nay', 'Trước là 5:10 PM · Trang · CN 1']);
  assert.deepEqual(await move({ booking_date: '2026-12-31' }), ['Lan Anh đổi sang 5:10 PM ngày mai', 'Trước là 5:10 PM hôm nay · Trang · CN 1']);
  assert.deepEqual(await move({ branch_id: 'cn2', employee_id: 'chi' }), ['Lan Anh đổi sang CN 2, 5:10 PM hôm nay', 'Chi · Trước là CN 1']);
  assert.deepEqual(await move({ branch_id: 'cn2', employee_id: 'chi', start_time: '18:00:00' }), ['Lan Anh đổi sang CN 2, 6:00 PM hôm nay', 'Chi · Trước là 5:10 PM, CN 1']);
});
test('dời kèm đổi nhân viên: nhân viên mới đứng trước "Trước là", không bị đọc thành người cũ', async () => {
  const body = async (from, to) => (await one([bk('a', from)], w => w.set('a', to)))[0][1];
  assert.equal(await body({}, { branch_id: 'cn2', employee_id: 'ti' }), 'Tí · Trước là CN 1');
  assert.equal(await body({}, { branch_id: 'cn2' }), 'Trước là CN 1 · Trang'); // cùng người: như bản đã duyệt
  assert.equal(await body({}, { start_time: '18:00:00', employee_id: 'ti' }), 'Tí · CN 1 · Trước là 5:10 PM');
  assert.equal(await body({}, { start_time: '18:00:00', employee_id: null }), 'Chưa có nhân viên · CN 1 · Trước là 5:10 PM');
  assert.equal(await body({ employee_id: null }, { start_time: '18:00:00' }), 'Trước là 5:10 PM · Chưa có nhân viên · CN 1');
  const g = { group_booking_id: 'g' };
  assert.deepEqual((await one([bk('a', { ...g, employee_id: 'chi' }), bk('b', g)], w => { w.set('a', { branch_id: 'cn2' }); w.set('b', { branch_id: 'cn2', employee_id: 'ti' }); })).map(m => m[1]), ['2 khách · Chi, Tí · Trước là CN 1']);
});
test('tên quá dài: cắt theo ký tự, không để lại nửa emoji hay chữ mất dấu', async () => {
  const title = async (temporary_name) => (await one([], w => w.add(bk('a', { temporary_name }))))[0][0].split(' · ')[0];
  assert.equal(await title('a'.repeat(60)), 'a'.repeat(60));
  assert.equal(await title('a'.repeat(61)), `${'a'.repeat(59)}…`);
  assert.equal(await title(`${'a'.repeat(58)}🌸bbb`), `${'a'.repeat(58)}…`); // cắt cũ để lại nửa bông hoa
  assert.equal(await title(`${'a'.repeat(57)}🌸bbb`), `${'a'.repeat(57)}🌸…`);
  assert.equal(await title(`${'a'.repeat(55)}👩‍👧‍👦bbb`), `${'a'.repeat(55)}…`); // emoji ghép nhiều người
  assert.equal(await title(`${'a'.repeat(58)}${'ế'.normalize('NFD')}bbb`), `${'a'.repeat(58)}…`);
});
test('không báo: đổi người, dịch vụ, ghi chú; check-in và hoàn tác check-in; thanh toán, hủy lịch đã thanh toán; giữ chỗ', async () => {
  const quiet = async (from, to) => assert.deepEqual(await one([bk('a', from)], w => w.set('a', to)), [], JSON.stringify(to));
  await quiet({}, { employee_id: 'chi', service_id: 'yvn', end_time: '19:00:00', notes: 'x', temporary_name: 'Hoa' });
  await quiet({}, { status: 'arrived', start_time: '13:00:00' });
  await quiet({ status: 'arrived', start_time: '13:00:00' }, { status: 'confirmed', start_time: '17:10:00' });
  await quiet({ status: 'arrived' }, { status: 'completed' });
  await quiet({ status: 'completed' }, { status: 'cancelled' });
  assert.deepEqual(await one([], w => w.add(bk('h', { status: 'pending', internal_note: '[GIỮ CHỖ TẠM THỜI] x' }))), []);
});
test('lịch đã qua giờ xong thì không báo gì, kể cả khách không tới hủy sau', async () => {
  const past = { start_time: '10:00:00', end_time: '11:00:00' };
  assert.deepEqual(await one([bk('a', past)], w => w.set('a', { status: 'cancelled' })), []);
  assert.deepEqual(await one([bk('a')], w => w.set('a', past)), []);
  assert.deepEqual(await one([], w => w.add(bk('a', { booking_date: '2026-12-29' }))), []);
  assert.equal((await one([bk('a', past)], w => w.set('a', { start_time: '17:10:00', end_time: '18:10:00' }))).length, 1);
});
test('đổi liền nhau hoặc hoàn tác kịp: chỉ nói kết quả cuối, về như cũ thì không gửi', async () => {
  const w = world({ rows: [bk('a')] });
  w.set('a', { start_time: '17:30:00' }); await w.wait(5000);
  assert.deepEqual(w.said(), []);
  w.set('a', { start_time: '18:00:00' }); await w.wait(7999);
  assert.deepEqual(w.said(), []);
  await w.wait(1);
  assert.deepEqual(w.said(), [['Lan Anh đổi sang 6:00 PM hôm nay', 'Trước là 5:10 PM · Trang · CN 1']]);
  w.set('a', { status: 'cancelled' }); await w.wait(4000); w.set('a', { status: 'confirmed' }); await w.wait();
  assert.deepEqual(w.said(), []);
  w.set('a', { start_time: '17:10:00' }); await w.wait(1000); w.set('a', { status: 'cancelled' }); await w.wait(); // dời rồi hủy: nói giờ mọi người đang biết
  assert.equal(w.said()[0][0], 'Đã hủy: Lan Anh · 6:00 PM hôm nay');
  w.set('a', { status: 'confirmed' }); await w.wait(); // khôi phục sau khi đã báo hủy
  assert.equal(w.said()[0][0], 'Lan Anh · 5:10 PM hôm nay');
});
test('lịch mới bị xóa hoặc hủy ngay: không báo; sửa ngay: báo một lần, bản cuối', async () => {
  assert.deepEqual(await one([], w => { w.add(bk('a')); w.remove('a'); }), []);
  assert.deepEqual(await one([], w => { w.add(bk('a')); w.set('a', { status: 'cancelled' }); }), []);
  assert.deepEqual((await one([], w => { w.add(bk('a')); w.set('a', { start_time: '18:00:00' }); })).map(m => m[0]), ['Lan Anh · 6:00 PM hôm nay']);
});
test('đổi mãi không ngừng: chậm nhất 30 giây cũng gửi', async () => {
  const w = world({ rows: [bk('a')] });
  for (let i = 0; i < 6; i++) { w.set('a', { start_time: `18:0${i}:00` }); await w.wait(5000); }
  assert.deepEqual(w.said().map(m => m[0]), ['Lan Anh đổi sang 6:05 PM hôm nay']);
});
test('nhóm: cả nhóm một thông báo, một khách thì ghi khách đó; tag giữ tin của nhóm', async () => {
  const g = { group_booking_id: 'g', temporary_name: null, customer_id: 'c1' };
  const rows = () => [bk('a', { ...g, employee_id: 'chi' }), bk('b', { ...g, employee_id: 'ti' })];
  let w = world({ rows: rows() });
  w.set('a', { start_time: '18:00:00' }); w.set('b', { start_time: '18:00:00' }); await w.wait();
  assert.deepEqual([w.sent[0].tag, ...w.said()], ['booking-g', ['Anh Minh đổi sang 6:00 PM hôm nay', 'Trước là 5:10 PM · 2 khách · Chi, Tí · CN 1']]);
  w.set('b', { status: 'cancelled' }); await w.wait();
  assert.deepEqual([w.sent[0].tag, w.said()[0][0]], ['booking-b', 'Đã hủy: Khách của Anh Minh · 6:00 PM hôm nay']);
  w = world({ rows: rows() });
  w.set('a', { status: 'cancelled' }); w.set('b', { status: 'cancelled' }); await w.wait();
  assert.deepEqual([w.sent[0].tag, ...w.said()], ['booking-g', ['Đã hủy: Anh Minh · 5:10 PM hôm nay', '2 khách · Ý dễ chịu · Chi, Tí · CN 1']]);
  w = world({ rows: rows() });
  w.set('a', { status: 'cancelled' }); w.set('b', { start_time: '18:00:00' }); await w.wait();
  assert.deepEqual(w.sent.map(m => m.tag).sort().length, new Set(w.sent.map(m => m.tag)).size);
  assert.equal(w.said().length, 2);
});
test('nhóm hai khách, khách đầu được đổi tên: thông báo mang tên khách đặt như trên màn (30/12)', async () => {
  const g = { group_booking_id: 'g', customer_id: 'c1' };
  const w = world({ rows: [bk('a', { ...g, temporary_name: 'Bạn Minh' }), bk('b', { ...g, temporary_name: null })] });
  w.set('a', { status: 'cancelled' }); w.set('b', { status: 'cancelled' }); await w.wait();
  assert.deepEqual(w.said().map(m => m[0]), ['Đã hủy: Anh Minh · 5:10 PM hôm nay']);
});
test('hủy cả nhóm mà khách khác giờ, ngày hoặc chi nhánh: mỗi khách một thông báo, không cái nào che cái nào', async () => {
  const g = { group_booking_id: 'g', temporary_name: null, customer_id: 'c1' };
  for (const [o, title] of [[{ start_time: '18:10:00', end_time: '19:10:00' }, '6:10 PM hôm nay'], [{ booking_date: '2026-12-31' }, '5:10 PM ngày mai'], [{ branch_id: 'cn2' }, '5:10 PM hôm nay']]) {
    const w = world({ rows: [bk('a', { ...g, employee_id: 'chi' }), bk('b', { ...g, employee_id: 'ti', ...o })] });
    w.set('a', { status: 'cancelled' }); w.set('b', { status: 'cancelled' }); await w.wait();
    assert.deepEqual(w.sent.map(m => m.tag), ['booking-a', 'booking-b']);
    assert.equal(new Set(w.sent.map(m => m.options.topic)).size, 2);
    assert.deepEqual(w.said().map(m => m[0]), ['Đã hủy: Anh Minh · 5:10 PM hôm nay', `Đã hủy: Khách của Anh Minh · ${title}`]);
  }
});
test('chi nhánh đã tắt: không gửi; dời chi nhánh thì chỉ bỏ máy tắt cả hai', async () => {
  const subs = [{ id: 1, endpoint: 'all' }, { id: 2, endpoint: 'no1', muted_branch_ids: ['cn1'] }, { id: 3, endpoint: 'no2', muted_branch_ids: ['cn2'] }, { id: 4, endpoint: 'none', muted_branch_ids: ['cn1', 'cn2'] }, { id: 5, endpoint: 'all' }];
  const to = async (act) => { const w = world({ rows: [bk('a')], subs }); act(w); await w.wait(); return w.sent.map(m => m.to); };
  assert.deepEqual(await to(w => w.set('a', { start_time: '18:00:00' })), ['all', 'no2']);
  assert.deepEqual(await to(w => w.set('a', { branch_id: 'cn2' })), ['all', 'no1', 'no2']);
});
test('gói tin: địa chỉ mở lịch, tag, hết hạn khi lịch xong; máy đã gỡ thì xóa, lỗi khác thì giữ', async () => {
  const id = '0b9f2c1e-1111-4222-8333-444455556666';
  const w = world(); w.add(bk(id)); await w.wait();
  const [m] = w.sent;
  assert.deepEqual([m.url, m.tag, m.options.topic], [`/?booking=${id}`, `booking-${id}`, id.replace(/-/g, '')]);
  assert.equal(m.options.TTL, (5 * 60 + 10) * 60 - 8);
  const log = console.error; console.error = () => {};
  try {
    for (const [code, gone] of [[410, [1]], [404, [1]], [500, []]]) { const x = world({ fail: code }); x.add(bk('a')); await x.wait(); assert.deepEqual(x.gone, gone); }
  } finally { console.error = log; }
});

// Các đường đổi lịch thật phải đưa kèm lịch trước khi đổi; check-in, đổi trạng thái khác không làm sai loại tin
test('dời, hủy, hoàn tác của máy chủ đều báo kèm lịch cũ', async () => {
  const row = { id: 'b1', status: 'confirmed', branch_id: 'br1', booking_date: '2026-12-30', start_time: '17:10', end_time: '18:10', employee_id: 'e1', bed_id: 'g1', service_id: 's1', booking_services: [], total_price: 1, group_booking_id: 'g', created_at: '1' };
  const db = fakeDb({ date: '2026-12-30', bookings: [row, { ...row, id: 'b2', employee_id: 'e2', bed_id: 'g2', created_at: '2' }], beds: 5 });
  const heard = []; const broadcast = (event, data, before) => heard.push([event, data.id, data.start_time, data.status, before?.start_time, before?.status]);
  const moved = await changeBooking(db, { source: 'staff', bookingId: 'b1', scope: 'group', change: { start_time: '18:00', end_time: '19:00' }, broadcast });
  assert.equal(moved.ok, true);
  assert.deepEqual(heard.splice(0).map(h => [h[1], h[2], h[4]]), [['b1', '18:00', '17:10'], ['b2', '18:00', '17:10']]);
  assert.equal((await changeStatus(db, { source: 'staff', bookingId: 'b1', scope: 'group', status: 'cancelled', broadcast })).ok, true);
  assert.deepEqual(heard.splice(0).map(h => [h[1], h[3], h[5]]), [['b1', 'cancelled', 'confirmed'], ['b2', 'cancelled', 'confirmed']]);
  await restoreBookings(db, { rows: [{ current: { ...db.row('b1') }, snapshot: { ...row } }], broadcast });
  assert.deepEqual(heard.map(h => [h[1], h[3], h[5]]), [['b1', 'confirmed', 'cancelled']]);
});

// Ai nhận (chủ 30/12: "Skip that phone"): theo máy, không theo tài khoản vì nhân viên dùng chung một tài khoản
const PHONES = [{ id: 1, endpoint: 'https://push/mai', user_id: 'u1' }, { id: 2, endpoint: 'https://push/vy', user_id: 'u1' }];
const MAI = deviceOf(PHONES[0].endpoint), VY = deviceOf(PHONES[1].endpoint);
const heard = async (act) => {
  const w = world({ rows: [bk('a')], subs: PHONES });
  act(w, (device, ...a) => { w.device = device; w.set(...a); }); await w.wait();
  return w.sent.map(m => m.to.slice(13));
};
test('hai máy chung một tài khoản: máy vừa đổi không nhận, máy kia vẫn nhận', async () => {
  assert.deepEqual(await heard((w, by) => by(MAI, 'a', { status: 'cancelled' })), ['vy']);
  assert.deepEqual(await heard((w, by) => { by(MAI, 'a', { start_time: '17:30:00' }); by(MAI, 'a', { start_time: '18:00:00' }); }), ['vy']);
  assert.deepEqual(await heard((w) => { w.device = VY; w.add(bk('n')); }), ['mai']);
  assert.deepEqual(await heard((w) => { w.device = VY; w.remove('a'); }), ['mai']);
});
test('không có mã máy, hoặc mã lạ: máy nào cũng nhận', async () => {
  assert.deepEqual(await heard((w, by) => by(undefined, 'a', { status: 'cancelled' })), ['mai', 'vy']);
  assert.deepEqual(await heard((w, by) => by(deviceOf('https://push/cũ'), 'a', { status: 'cancelled' })), ['mai', 'vy']);
});
test('hai máy cùng đổi một lịch trong lúc chờ: cả hai đều nhận', async () => {
  assert.deepEqual(await heard((w, by) => { by(MAI, 'a', { start_time: '18:00:00' }); by(VY, 'a', { start_time: '19:00:00' }); }), ['mai', 'vy']);
  assert.deepEqual(await heard((w, by) => { by(MAI, 'a', { start_time: '18:00:00' }); by(VY, 'a', { service_id: 'yvn' }); }), ['mai', 'vy']);
  assert.deepEqual(await heard((w, by) => { w.add(bk('n')); by(MAI, 'n', { start_time: '18:00:00' }); }), ['mai', 'vy']); // khách đặt online rồi Mai dời
});
test('nhóm: tính theo từng tin; hoàn tác muộn là một lượt mới của máy bấm hoàn tác', async () => {
  const g = { group_booking_id: 'g' };
  let w = world({ rows: [bk('a', g), bk('b', { ...g, start_time: '18:00:00', end_time: '19:00:00' })], subs: PHONES });
  w.device = MAI; w.set('a', { status: 'cancelled' }); w.device = VY; w.set('b', { status: 'cancelled' }); await w.wait();
  assert.deepEqual(w.sent.splice(0).map(m => [m.tag, m.to]), [['booking-a', 'https://push/vy'], ['booking-b', 'https://push/mai']]);
  w.device = MAI; w.set('b', { status: 'confirmed' }); await w.wait();
  assert.deepEqual(w.sent.map(m => m.to), ['https://push/vy']);
  w = world({ rows: [bk('a', g), bk('b', g)], subs: PHONES }); // cả nhóm một lần bấm
  w.device = MAI; w.set('a', { status: 'cancelled' }); w.set('b', { status: 'cancelled' }); await w.wait();
  assert.deepEqual(w.sent.map(m => m.to), ['https://push/vy']);
});
test('mã máy đi theo request tới lúc lưu xong, hai máy gọi cùng lúc không lẫn; mã sai không chặn việc lưu', async () => {
  const app = express();
  app.use(express.json()); app.use('/api', rememberDevice);
  app.put('/api/x', async (req, res) => { await new Promise(go => setTimeout(go, req.body.ms)); await Promise.resolve(); res.json({ device: currentDevice() }); });
  const server = await new Promise((go) => { const s = app.listen(0, () => go(s)); });
  try {
    const call = async (device, ms) => {
      const res = await fetch(`http://127.0.0.1:${server.address().port}/api/x`, { method: 'PUT', headers: { 'content-type': 'application/json', ...(device !== undefined && { 'X-Dashboard-Source': device }) }, body: JSON.stringify({ ms }) });
      return [res.status, (await res.json()).device];
    };
    assert.deepEqual(await Promise.all([call(MAI, 30), call(VY, 5), call(undefined, 15), call('dashboard', 1), call('x'.repeat(3000), 1)]), [[200, MAI], [200, VY], [200, null], [200, null], [200, null]]);
    assert.equal(currentDevice(), null);
  } finally { server.close(); }
});
test('tài khoản không còn quyền thì bỏ qua; kiểm tra bị lỗi, hoặc chưa có cột user_id: vẫn gửi', async () => {
  const to = async (subs, blockedAccounts) => { const w = world({ rows: [bk('a')], subs, blockedAccounts }); w.set('a', { status: 'cancelled' }); await w.wait(); return w.sent.length; };
  const other = { id: 3, endpoint: 'https://push/khác', user_id: 'u2' };
  assert.equal(await to([...PHONES, other], async () => new Set(['u1'])), 1);
  assert.equal(await to(PHONES, async () => { throw new Error('x'); }), 2);
  assert.equal(await to(PHONES.map(({ user_id, ...s }) => s), async ids => new Set(ids.filter(Boolean))), 2);
});
