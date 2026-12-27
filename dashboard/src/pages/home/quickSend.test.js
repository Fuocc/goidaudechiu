import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canRetry, createBookingSender, isSameBooking, newBookingProblem } from './quickSend.js';

const T0 = Date.parse('2026-12-26T07:00:00Z');
const ask = { branch_id: 'b1', booking_date: '2026-12-26', start_time: '14:05', num_guests: 2, temporary_name: 'Lan', customer_id: null, notes: '', service_id: 's1', employee_id: 'e2' };
const row = (id, x = {}) => ({ id, branch_id: 'b1', booking_date: '2026-12-26', start_time: '14:05:00', num_guests: 2, temporary_name: 'Lan', customer_id: null, notes: null, service_id: 's1', employee_id: 'e1', status: 'confirmed', group_booking_id: 'g1', created_at: '2026-12-26T07:00:03Z', ...x });
const group = [row('n1'), row('n2', { employee_id: 'e2' })];
const lost = () => Promise.reject(new TypeError('Failed to fetch'));
const never = () => new Promise(() => {});
const box = () => { const m = new Map(); return { get: k => m.get(k) ?? null, set: (k, x) => { if (x) m.set(k, structuredClone(x)); else m.delete(k); }, size: () => m.size }; };
const make = (looks, memo = box()) => {
  let n = 0;
  return createBookingSender({ look: async () => { const r = looks[Math.min(n++, looks.length - 1)]; if (r instanceof Error) throw r; return r; }, memo, clock: () => T0, limit: 30, lookLimit: 30 });
};
const no = { fail: new Error('mất mạng') };

test('có trả lời: một lần gửi, không xem lại', async () => {
  let looked = 0;
  const send = createBookingSender({ look: async () => { looked++; return []; }, memo: box(), clock: () => T0 });
  assert.deepEqual(await send(ask, async () => group, []), { saved: group });
  assert.equal(looked, 0);
});
test('máy chủ đã lưu mà mất trả lời: tìm thấy đúng lịch đó, không báo lỗi', async () => {
  assert.deepEqual(await make([group])(ask, lost, []), { saved: group, found: true });
  assert.deepEqual(await make([group])(ask, never, []), { saved: group, found: true }, 'không bao giờ có trả lời thì cũng dừng');
});
test('chưa lưu: báo chậm, bấm lại thì xem trước rồi mới gửi', async () => {
  const send = make([[], [], []]);
  await assert.rejects(send(ask, lost, []), e => e.slow === true && !e.unsure);
  let posts = 0;
  assert.deepEqual(await send(ask, async () => { posts++; return group; }, []), { saved: group });
  assert.equal(posts, 1);
});
test('không xem lại được: chưa rõ; bấm lại thấy đã lưu thì không gửi lần hai', async () => {
  const send = make([no.fail, group]);
  await assert.rejects(send(ask, lost, []), e => e.unsure === true);
  let posts = 0;
  assert.deepEqual(await send(ask, async () => { posts++; return []; }, []), { saved: group, found: true });
  assert.equal(posts, 0);
});
test('bấm lại mà vẫn không xem được: vẫn không gửi mò', async () => {
  const send = make([no.fail]);
  await assert.rejects(send(ask, lost, []), e => e.unsure);
  let posts = 0;
  await assert.rejects(send(ask, async () => { posts++; return group; }, []), e => e.unsure);
  assert.equal(posts, 0);
});
test('sửa chữ sau lần chưa rõ, mà lần trước đã lưu: trả lịch cũ và nói là khác', async () => {
  const send = make([no.fail, group]);
  await assert.rejects(send(ask, lost, []), e => e.unsure);
  assert.deepEqual(await send({ ...ask, temporary_name: 'Lan Anh' }, async () => assert.fail('không được gửi'), []), { saved: group, found: true, edited: true });
});
test('trang tải lại giữa chừng: vẫn nhớ lần trước chưa rõ', async () => {
  const memo = box();
  await assert.rejects(make([no.fail], memo)(ask, lost, []), e => e.unsure);
  assert.deepEqual(await make([group], memo)(ask, async () => assert.fail('không được gửi'), []), { saved: group, found: true });
  assert.equal(memo.size(), 0, 'rõ rồi thì quên');
});
test('khay khác là lịch khác: không dính tới lần chưa rõ, quay lại nháp cũ thì vẫn nhớ', async () => {
  const send = make([no.fail, group]);
  await assert.rejects(send(ask, lost, [], 'a'), e => e.unsure);
  assert.deepEqual(await send(ask, async () => ['mới'], [], 'b'), { saved: ['mới'] });
  assert.deepEqual(await send(ask, async () => assert.fail('không được gửi'), [], 'a'), { saved: group, found: true });
});
test('hai khách giống hệt nhau liên tiếp: lịch máy này vừa lưu không bị nhận là lịch thứ hai', async () => {
  const first = row('k1', { group_booking_id: null, num_guests: 1 }), one = { ...ask, num_guests: 1, employee_id: '' };
  const send = make([[first], [first], [first, { ...first, id: 'k2' }]]);
  assert.deepEqual(await send(one, async () => first, [], 'a'), { saved: first });
  await assert.rejects(send(one, lost, [], 'b'), e => e.slow === true, 'lần hai chưa tới máy chủ');
  let posts = 0;
  assert.deepEqual(await send(one, async () => { posts++; throw new TypeError('Failed to fetch'); }, [], 'b'), { saved: [{ ...first, id: 'k2' }], found: true });
  assert.equal(posts, 1);
});
test('lịch tìm thấy khi xem lại cũng tính là của máy này: khách thứ hai không nhận lại nó', async () => {
  const send = make([group]);
  assert.equal((await send(ask, lost, [], 'a')).found, true);
  await assert.rejects(send(ask, lost, [], 'b'), e => e.slow === true);
});
test('máy chủ từ chối (trùng lịch, sai dữ liệu): ném đúng lỗi đó, không xem lại; lỗi 5xx thì xem lại', async () => {
  const err = (status) => Object.assign(new Error('x'), { status });
  const send = createBookingSender({ look: async () => assert.fail('không cần xem'), memo: box(), clock: () => T0 });
  await assert.rejects(send(ask, () => Promise.reject(err(409)), []), e => e.status === 409);
  assert.deepEqual(await make([group])(ask, () => Promise.reject(err(502)), []), { saved: group, found: true });
  await assert.rejects(make([[]])(ask, () => Promise.reject(err(500)), []), e => e.status === 500);
});
test('lịch giống hệt có từ trước (hai khách lạ cùng giờ) không bị nhận nhầm', async () => {
  await assert.rejects(make([group])(ask, lost, ['n1', 'n2']), e => e.slow, 'đã thấy trên màn trước khi gửi');
  await assert.rejects(make([group.map(b => ({ ...b, created_at: '2026-12-26T06:50:00Z' }))])(ask, lost, []), e => e.slow, 'lưu từ 10 phút trước');
});
test('nhận đúng lịch vừa gửi: ngày, giờ, chi nhánh, tên, số khách, ghi chú, nhân viên, dịch vụ', () => {
  assert.equal(isSameBooking(ask, group), true);
  for (const x of [{ start_time: '14:10:00' }, { branch_id: 'b2' }, { temporary_name: 'Mia' }, { num_guests: 3 }, { notes: 'x' }, { booking_date: '2026-12-27' }]) assert.equal(isSameBooking(ask, group.map(b => ({ ...b, ...x }))), false, JSON.stringify(x));
  assert.equal(isSameBooking(ask, [group[0]]), false, 'thiếu khách');
  assert.equal(isSameBooking({ ...ask, temporary_name: undefined, customer_name: 'Khách lạ' }, group.map(b => ({ ...b, temporary_name: 'Khách lạ' }))), true, 'không tra được hồ sơ Khách lạ');
  assert.equal(isSameBooking({ ...ask, employee_id: 'e9' }, group), false);
  assert.equal(isSameBooking({ ...ask, temporary_name: undefined, customer_id: 'c1' }, group.map(b => ({ ...b, temporary_name: null, customer_id: 'c1' }))), true);
});
test('lời báo luôn là tiếng Việt, không bao giờ "Failed to fetch"; lúc nào thì có "Thử lại"', () => {
  const e = (x, m = 'Failed to fetch') => Object.assign(new Error(m), x);
  assert.equal(newBookingProblem(e({ unsure: true }), 'Chị Hoa'), 'Mạng chậm, chưa rõ lịch của Chị Hoa đã lưu chưa');
  for (const x of [{}, { slow: true }, { status: 502 }]) { assert.equal(newBookingProblem(e(x), 'Chị Hoa'), 'Chưa lưu được lịch của Chị Hoa'); assert.equal(canRetry(e(x)), true); }
  assert.equal(newBookingProblem(e({ status: 404 }, 'Service not found')), 'Chưa lưu được lịch của khách lạ');
  assert.equal(newBookingProblem(e({ status: 400 }, 'Nhân viên này đã nghỉ.'), 'A'), 'Nhân viên này đã nghỉ.');
  assert.equal(canRetry(e({ status: 400 })), false);
});
