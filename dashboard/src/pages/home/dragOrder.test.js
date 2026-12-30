// Kéo đổi thứ tự người rảnh trên Home, chỉ cho hôm nay (chủ 30/12)
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createOrderSaver, dayOrderOf, draftOrder, queueAfterDrop } from './staffOrder.js';
import { homeSections } from './homeSections.js';

const employees = ['A', 'B', 'C', 'D'].map(id => ({ id, name: id }));
const schedules = employees.map(e => ({ employee_id: e.id, start_time: '09:00:00', end_time: '21:00:00', is_day_off: false }));
const bk = (id, employee_id, start = '17:00', o = {}) => ({ id, employee_id, status: 'confirmed', start_time: `${start}:00`, end_time: `${+start.slice(0, 2) + 1}${start.slice(2)}:00`, temporary_name: id, service_list: [{ service_id: 's', name: 'Ý dễ chịu' }], ...o });
const home = (bookings, dayOrder) => homeSections({ bookings, employees, schedules, now: '12:00', dayOrder });
const free = (...a) => home(...a).free.map(f => f.employee.id).join('');
// Thả dòng ở chỗ from xuống chỗ to, như màn làm
const drop = (bookings, from, to, order = null) => {
  const s = home(bookings, order), ids = s.free.map(f => f.employee.id);
  ids.splice(to, 0, ids.splice(from, 1)[0]);
  const next = draftOrder(queueAfterDrop({ ids, to, held: s.held }), bookings);
  assert.equal(free(bookings, next), ids.join(''), 'thả xong thì danh sách đứng đúng như vừa thả');
  return next;
};

test('kéo người nhiều lịch lên đầu: đứng đầu tới khi có lịch mới, rồi về chỗ thường', () => {
  const day = [bk('x', 'D'), bk('y', 'D', '19:00')];
  assert.equal(free(day), 'ABCD');
  const order = drop(day, 3, 0);
  assert.deepEqual(order, { queue: ['D'], had: ['x|D', 'y|D'] });
  assert.equal(free([...day, bk('new', 'D', '14:00')], order), 'ABCD');
  assert.equal(free([...day, bk('new', 'D', '14:00', { status: 'cancelled' })], order), 'DABC'); // hủy lịch đó thì lại được chỗ
  assert.equal(free([day[0]], order), 'DABC'); // lịch cũ bị hủy không làm mất chỗ
});
test('chuyển lịch giữa hai người đang giữ chỗ: người nhận hết chỗ', () => {
  const day = [bk('x', 'A')], order = drop(day, 3, 1); // B A C D
  assert.deepEqual([order.queue, free([bk('x', 'B')], order)], [['B', 'A'], 'ACDB']);
});
test('thả ở chỗ thứ ba: giữ cả hai người đứng trên; ai có lịch rồi thì người sau lên', () => {
  const order = drop([], 3, 2);
  assert.deepEqual(order.queue, ['A', 'B', 'D']);
  assert.equal(free([bk('n1', 'A')], order), 'BDCA');
  assert.equal(free([bk('n1', 'A'), bk('n2', 'B')], order), 'DCAB');
});
test('kéo xuống: những người vừa lên trên cũng giữ chỗ', () => {
  assert.deepEqual(drop([], 0, 2).queue, ['B', 'C', 'A']);
  assert.deepEqual(drop([], 0, 3).queue, ['B', 'C', 'D', 'A']);
});
test('kéo lần nữa giữ các chỗ đã kéo trước, kể cả của người đang làm', () => {
  const first = drop([], 3, 1); // A D B C
  assert.deepEqual(drop([], 2, 0, first).queue, ['B', 'A', 'D']);
  const working = [bk('w', 'D', '11:30', { status: 'arrived' })];
  const kept = { queue: ['A', 'D'], had: ['w|D'] };
  assert.deepEqual(home(working, kept).held, ['A', 'D']);
  assert.deepEqual(queueAfterDrop({ ids: ['C', 'A', 'B'], to: 0, held: ['A', 'D'] }), ['C', 'D', 'A']);
});
test('dữ liệu lạ hoặc ngày khác: như chưa ai kéo', () => {
  const value = { rev: 'r', days: { '2026-12-30': { queue: ['A'], had: [] }, x: { queue: 'A' } } };
  assert.deepEqual([dayOrderOf(value, '2026-12-30'), dayOrderOf(value, '2026-12-31'), dayOrderOf(value, 'x'), dayOrderOf(undefined, 'x'), dayOrderOf([], 'x')], [{ queue: ['A'], had: [] }, null, null, null, null]);
});

// Máy chủ giả: so rev như thật
const world = (rev = null) => {
  const w = { rev, posts: [], done: [], gate: null, n: 0 };
  w.post = async (job) => {
    w.posts.push(job.order.join(''));
    await w.gate;
    if (w.fail) throw new Error('mạng');
    if (w.refuse) throw Object.assign(new Error('x'), { status: 400 });
    if (job.base !== w.rev) throw Object.assign(new Error('x'), { data: { code: 'ORDER_CHANGED', value: { rev: w.rev } } });
    w.rev = `r${++w.n}`;
    return { value: { rev: w.rev } };
  };
  w.look = async () => { w.looks = (w.looks || 0) + 1; if (w.offline) throw new Error('mạng'); return w.stored; };
  w.save = createOrderSaver({ post: w.post, look: w.look, done: (out) => w.done.push(out.err ? out.err.data?.code || 'lỗi' : out.value.rev) });
  return w;
};
const job = (order, base = null, branch = 'br') => ({ branch, date: 'd', order: [...order], base });
const idle = () => new Promise(go => setTimeout(go, 5));

test('đang lưu mà kéo tiếp: chỉ gửi lần cuối, tính theo bản máy này vừa lưu', async () => {
  const w = world(); let open; w.gate = new Promise(go => { open = go; });
  w.save(job('A')); w.save(job('B')); w.save(job('C'));
  open(); await idle();
  assert.deepEqual([w.posts, w.done, w.rev], [['A', 'C'], ['r2'], 'r2']);
  w.save(job('D')); await idle(); // nhấc lên trước khi lần trước lưu xong, buông sau: vẫn là máy mình đổi
  assert.deepEqual(w.done, ['r2', 'r3']);
});
test('máy khác vừa đổi: không đè, lần kéo đang chờ cũng bỏ', async () => {
  const w = world('other');
  w.save(job('A', 'old')); w.save(job('B', 'old')); await idle();
  assert.deepEqual([w.posts, w.done, w.rev], [['A'], ['ORDER_CHANGED'], 'other']);
});
test('đã lưu nhưng mất câu trả lời: xem lại máy chủ, đúng thứ tự vừa gửi thì không báo lỗi', async () => {
  const stored = queue => ({ rev: 'r9', days: { d: { queue: [...queue], had: [] } } });
  const w = world(); w.fail = true; w.stored = stored('BA');
  w.save(job('BA')); await idle();
  assert.deepEqual(w.done, ['r9']);
  w.fail = false; w.rev = 'r9'; w.save(job('C')); await idle(); // lần kéo sau tính theo bản đó, không thành "máy khác đổi"
  assert.deepEqual(w.done, ['r9', 'r1']);

  const lost = world(); lost.fail = true; lost.stored = stored('AB'); // máy chủ giữ thứ tự khác: đúng là chưa lưu
  lost.save(job('BA')); await idle();
  lost.offline = true; lost.save(job('BA')); await idle(); // không xem lại được
  lost.fail = false; lost.refuse = true; lost.save(job('BA')); await idle(); // máy chủ từ chối rõ: khỏi xem
  assert.deepEqual([lost.done, lost.looks], [['lỗi', 'lỗi', 'lỗi'], 2]);
});
test('kéo lại đúng thứ tự cũ mà mất mạng: máy chủ chỉ còn bản cũ → vẫn báo lỗi', async () => {
  // Em đứng đầu, vừa nhận lịch nên hết chỗ; kéo Em lên đầu lần nữa thì queue giống hệt, chỉ rev và had là khác
  const kept = rev => ({ rev, days: { d: { queue: ['E'], had: [] } } });
  const w = world('r1'); w.fail = true; w.stored = kept('r1');
  w.save(job('E', 'r1')); await idle();
  assert.deepEqual(w.done, ['lỗi']);
  w.stored = kept('r2'); w.save(job('E', 'r1')); await idle(); // cùng thứ tự nhưng là bản mới: đã lưu
  assert.deepEqual(w.done, ['lỗi', 'r2']);
  // Bản mang ra so là bản máy này vừa lưu (r2), không phải bản lúc nhấc lên (r1)
  w.save(job('E', 'r1')); await idle();
  assert.deepEqual(w.done, ['lỗi', 'r2', 'lỗi']);
});
test('mất mạng: báo lỗi, kéo lại được', async () => {
  const w = world(); w.fail = true;
  w.save(job('A')); await idle();
  w.fail = false;
  w.save(job('A')); await idle();
  assert.deepEqual(w.done, ['lỗi', 'r1']);
});
