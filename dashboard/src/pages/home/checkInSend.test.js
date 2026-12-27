import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkInProblem, createProblems, createSender, needsReload } from './checkInSend.js';

const never = () => new Promise(() => {});
const booking = { id: 'a', status: 'confirmed' };
const row = (id, status) => ({ id, status });
// look: danh sách kết quả của từng lần xem lại
const setup = ({ send, look = [] }) => {
  const log = [];
  const sender = createSender({
    look: async () => { log.push('look'); const r = look.shift(); if (r instanceof Error) throw r; return r ?? []; },
    limit: 20, lookLimit: 20
  });
  const go = (guests = [booking]) => sender(booking, guests, async signal => { log.push('send'); return send(signal); });
  return { go, log };
};

test('có trả lời thì trả nguyên kết quả, không xem lại', async () => {
  const answer = { bookings: [row('a', 'arrived')], undo: { sig: 'x' } };
  const { go, log } = setup({ send: async () => answer });
  assert.equal(await go(), answer);
  assert.deepEqual(log, ['send']);
});

test('máy chủ từ chối (có mã lỗi) thì báo ngay, không xem lại', async () => {
  const no = Object.assign(new Error('Trùng lịch'), { status: 409 });
  const { go, log } = setup({ send: async () => { throw no; } });
  await assert.rejects(go(), e => e === no);
  assert.deepEqual(log, ['send']);
});

test('hết giờ mà đã lưu: coi như thành công, đủ các khách của nhóm, không gửi lại', async () => {
  const rows = [row('a', 'arrived'), row('b', 'arrived'), row('z', 'confirmed')];
  const { go, log } = setup({ send: never, look: [rows] });
  assert.deepEqual(await go([booking, row('b', 'confirmed')]), { bookings: rows.slice(0, 2), checked_in: 2 });
  assert.deepEqual(log, ['send', 'look']);
});

test('hết giờ và chưa lưu: báo lỗi chậm, yêu cầu cũ bị hủy', async () => {
  let aborted = false;
  const { go } = setup({ send: signal => { signal.addEventListener('abort', () => { aborted = true; }); return never(); }, look: [[row('a', 'confirmed')]] });
  await assert.rejects(go(), e => e.slow === true && !e.unsure);
  assert.equal(aborted, true);
});

test('đứt mạng giữa chừng (không có mã lỗi) cũng xem lại trước khi báo', async () => {
  const { go } = setup({ send: async () => { throw new TypeError('Failed to fetch'); }, look: [[row('a', 'arrived')]] });
  assert.equal((await go()).checked_in, 1);
});

test('không xem lại được: báo chưa rõ', async () => {
  const { go } = setup({ send: never, look: [new Error('mất mạng')] });
  await assert.rejects(go(), e => e.unsure === true);
});

test('bấm lại sau lần chưa xong: xem trước, đã lưu thì không gửi lần hai', async () => {
  const { go, log } = setup({ send: never, look: [[row('a', 'confirmed')], [row('a', 'arrived')]] });
  await assert.rejects(go());
  assert.equal((await go()).checked_in, 1);
  assert.deepEqual(log, ['send', 'look', 'look']);
});

test('bấm lại sau lần chưa xong: chưa lưu thì mới gửi; không xem được thì không gửi mò', async () => {
  let n = 0;
  const { go, log } = setup({ send: () => (n++ ? { bookings: [], checked_in: 1 } : never()), look: [[row('a', 'confirmed')], new Error('mất mạng'), [row('a', 'confirmed')]] });
  await assert.rejects(go());
  await assert.rejects(go(), e => e.unsure === true);
  assert.equal(n, 1);
  assert.equal((await go()).checked_in, 1);
  assert.deepEqual(log, ['send', 'look', 'look', 'look', 'send']);
});

for (const status of [500, 502, 503, 504]) {
  test(`lỗi ${status}: chưa chắc là không lưu → xem lại; lần sau cũng xem trước khi gửi`, async () => {
    const down = Object.assign(new Error('Bad gateway'), { status });
    let n = 0;
    const { go, log } = setup({ send: async () => { n++; throw down; }, look: [[row('a', 'confirmed')], [row('a', 'arrived')]] });
    await assert.rejects(go(), e => e === down);
    assert.equal((await go()).checked_in, 1);
    assert.equal(n, 1);
    assert.deepEqual(log, ['send', 'look', 'look']);
  });
}

for (const [what, rows] of [['đã xong', [row('a', 'completed')]], ['đã hủy', [row('a', 'cancelled')]], ['đã dời đi hoặc bị xóa', []]]) {
  test(`xem lại thấy lịch ${what}: báo đã thay đổi, không gửi lại`, async () => {
    const { go, log } = setup({ send: never, look: [[row('a', 'confirmed')], rows] });
    await assert.rejects(go(), e => e.slow);
    await assert.rejects(go(), e => e.changed === true);
    assert.deepEqual(log, ['send', 'look', 'look']);
  });
}

test('nhóm: một khách khác đã đổi thì không gửi lại; tải lại rồi bấm thì gửi theo dữ liệu mới', async () => {
  const friend = row('b', 'confirmed'), now = [row('a', 'confirmed'), row('b', 'cancelled')];
  let n = 0;
  const { go } = setup({ send: () => (n++ ? { bookings: [], checked_in: 1 } : never()), look: [now, now, now] });
  await assert.rejects(go([booking, friend]), e => e.changed === true);
  await assert.rejects(go([booking, friend]), e => e.changed === true);
  assert.equal(n, 1);
  assert.equal((await go([booking])).checked_in, 1);
});

test('nhóm chưa rõ kết cục: chạm khách khác trong nhóm cũng xem trước khi gửi', async () => {
  const friend = row('b', 'confirmed');
  const log = [];
  const sender = createSender({ look: async () => { log.push('look'); return log.length > 2 ? [row('a', 'arrived'), row('b', 'arrived')] : [booking, friend]; }, limit: 20, lookLimit: 20 });
  await assert.rejects(sender(booking, [booking, friend], () => { log.push('send'); return never(); }));
  assert.equal((await sender(friend, [friend], () => { log.push('send lại'); })).checked_in, 1);
  assert.deepEqual(log, ['send', 'look', 'look']);
});

test('lời báo khi máy chủ lỗi: luôn là tiếng Việt của app, không hiện "Service Unavailable" hay "Request failed"', () => {
  const answer = (status, message) => Object.assign(new Error(message), { status });
  for (const err of [answer(503, 'Service Unavailable'), answer(502, 'Request failed'), answer(500, 'duplicate key value'), answer(500, 'Lỗi máy chủ'), answer(404, 'Request failed'), answer(429, 'Too many requests')])
    assert.equal(checkInProblem(err, 'Mai'), 'Chưa check-in được Mai, vui lòng thử lại', err.message);
  assert.equal(checkInProblem(answer(400, 'Nhân viên này đã nghỉ.'), 'Mai'), 'Nhân viên này đã nghỉ.');
});

test('báo lỗi check-in: lỗi mới của khách đó thay lỗi cũ, check-in được thì gỡ, khách khác không đụng tới', () => {
  const log = [];
  let n = 0;
  const t = createProblems({ show: text => { log.push(`+${text}`); return ++n; }, dismiss: id => log.push(`-${id}`) });
  t.show('a', 'lỗi 1');
  t.show('b', 'lỗi của b');
  t.show('a', 'lỗi 2');
  t.clear(['a', 'c']);
  t.clear(['a']);
  assert.deepEqual(log, ['+lỗi 1', '+lỗi của b', '-1', '+lỗi 2', '-3']);
});

test('lời báo: thay đổi, chưa rõ, chậm; còn lại dùng lời của máy chủ', () => {
  assert.match(checkInProblem({ changed: true }, 'Mai'), /Mai vừa thay đổi/);
  assert.match(checkInProblem({ unsure: true }, 'Mai'), /chưa rõ Mai/);
  assert.match(checkInProblem({ slow: true }, 'Mai'), /Chưa check-in được Mai/);
  assert.equal(checkInProblem(new Error('Trùng lịch'), 'Mai'), 'Trùng lịch');
});

test('lịch trên máy đã cũ thì tải lại: vừa thay đổi, không còn chờ, không còn lịch; lỗi khác thì không', () => {
  const no = (status, code) => Object.assign(new Error('x'), { status, data: { code } });
  assert.equal(needsReload({ changed: true }), true);
  assert.equal(needsReload(no(409, 'BOOKING_CHANGED')), true);
  assert.equal(needsReload(no(409, 'NOT_WAITING')), true);
  assert.equal(needsReload(no(404)), true);
  for (const err of [no(409, 'BOOKING_CONFLICT'), no(400), no(500), { slow: true }, new Error('Failed to fetch')]) assert.equal(needsReload(err), false);
});

// Máy chủ check-in cả nhóm một lần hoặc không ai → có khách đã tới, có khách còn chờ nghĩa là máy khác đã check-in một người
const friend = row('b', 'confirmed');
for (const [who, mixed] of [['khách được chạm', [row('a', 'arrived'), friend]], ['khách kia', [row('a', 'confirmed'), row('b', 'arrived')]]]) {
  test(`nhóm: máy khác đã check-in ${who}, lệnh của mình không tới nơi → gửi lại một lần cho người còn chờ, không báo nhầm là đã xong`, async () => {
    const rest = { bookings: [row('x', 'arrived')], checked_in: 1, undo: { sig: 's' } };
    let n = 0;
    const { go, log } = setup({ send: async () => { if (n++ === 0) throw new TypeError('Failed to fetch'); return rest; }, look: [mixed] });
    assert.equal(await go([booking, friend]), rest);
    assert.deepEqual(log, ['send', 'look', 'send']);
  });
}

test('nhóm: gửi lại cho người còn chờ mà vẫn không có trả lời → chưa rõ; lần bấm sau xem trước rồi mới gửi', async () => {
  const mixed = [row('a', 'arrived'), friend];
  let n = 0;
  const { go, log } = setup({ send: async () => { if (n++ < 2) throw new TypeError('Failed to fetch'); return { bookings: [], checked_in: 1 }; }, look: [mixed, mixed] });
  await assert.rejects(go([booking, friend]), e => e.unsure === true);
  assert.equal((await go([booking, friend])).checked_in, 1);
  assert.deepEqual(log, ['send', 'look', 'send', 'look', 'send']);
});

test('nhóm: gửi lại mà máy chủ từ chối (trùng lịch) → đưa đúng lời từ chối để hỏi "Vẫn lưu?"', async () => {
  const clash = Object.assign(new Error('Trùng lịch'), { status: 409, data: { code: 'BOOKING_CONFLICT' } });
  let n = 0;
  const { go } = setup({ send: async () => { throw n++ ? clash : new TypeError('Failed to fetch'); }, look: [[row('a', 'arrived'), friend]] });
  await assert.rejects(go([booking, friend]), e => e === clash);
});

for (const [what, b] of [['đã hủy', [row('b', 'cancelled')]], ['đã dời đi', []], ['đã thanh toán', [row('b', 'completed')]]]) {
  test(`nhóm ba khách: một người đã tới, một người ${what}, một người còn chờ → vẫn gửi cho người còn chờ`, async () => {
    const rest = { bookings: [row('c', 'arrived')], checked_in: 1 };
    let n = 0;
    const { go } = setup({ send: async () => { if (n++ === 0) throw new TypeError('Failed to fetch'); return rest; }, look: [[row('a', 'arrived'), ...b, row('c', 'confirmed')]] });
    assert.equal(await go([booking, friend, row('c', 'confirmed')]), rest);
  });
}
