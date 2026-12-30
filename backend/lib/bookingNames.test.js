const test = require('node:test');
const assert = require('node:assert/strict');
const { findByName, nameMismatch, bothNames, otherFits } = require('./bookingNames');
const { aiChoices } = require('./aiBookingChange');
const { fakeDb } = require('./testing/fakeDb');

const bk = (id, own, saved, o = {}) => ({ id, temporary_name: own, customers: saved ? { name: saved } : null, group_booking_id: null, start_time: '15:00:00', ...o });
const search = (name, rows) => { const f = findByName(rows, name); return [f.rows.map(b => b.id), f.exact]; };
const A = bk('A', 'Lan', 'Chị Mai'), B = bk('B', 'Mai Anh', null, { start_time: '16:00:00', employees: { name: 'Nhung' } });

test('"Mai": A hiện "Lan" của khách Chị Mai, B hiện "Mai Anh" → ra cả hai, chưa chắc, phải hỏi', () => {
  assert.deepEqual(search('Mai', [A, B]), [['A', 'B'], false]);
  assert.equal(bothNames(A), 'Lan (khách Chị Mai)');
  assert.equal(bothNames(B), 'Mai Anh');
  for (const booking of [A, B]) {
    assert.deepEqual(otherFits({ booking, rows: [A, B], hint: 'Mai', text: 'Hủy lịch Mai' }).map(b => b.name), ['Lan (khách Chị Mai)', 'Mai Anh']);
  }
});

test('trong nhóm: hỏi "Hoa" thì ra Hoa, không ra Lan và Bé Na chỉ gắn khách Hoa; đối chiếu cũng từ chối Lan', () => {
  const g = { group_booking_id: 'g' };
  const rows = [bk('h', null, 'Chị Hoa', g), bk('l', 'Lan', 'Chị Hoa', g), bk('n', 'Bé Na', 'Chị Hoa', g)];
  assert.deepEqual(search('Hoa', rows), [['h'], true]);
  assert.match(nameMismatch('Hoa', rows[1], 'hủy', { group: rows }).error, /"Lan", không phải "Hoa"/);
  assert.equal(nameMismatch('Hoa', rows[0], 'hủy', { group: rows }), null);
  assert.equal(otherFits({ booking: rows[0], rows, hint: 'Hoa', text: 'hủy Hoa' }), null, 'cùng một nhóm: không phải hai lịch');
});

test('tên hồ sơ mà chỉ có một lịch: ra lịch đó, chắc chắn; hai lịch của một khách mang hai tên: hỏi', () => {
  const r = bk('r', 'Bạn chị Hai', 'Chị Huỳnh'), p = bk('p', null, 'Chị Huỳnh', { start_time: '17:30:00' });
  assert.deepEqual(search('Chị Huỳnh', [r, B]), [['r'], true]);
  assert.equal(nameMismatch('Chị Huỳnh', r, 'sửa'), null);
  assert.equal(otherFits({ booking: r, rows: [r, B], hint: 'Chị Huỳnh', text: 'dời chị Huỳnh' }), null);
  assert.deepEqual(search('Huỳnh', [r, p]), [['r', 'p'], false]);
  assert.equal(otherFits({ booking: p, rows: [r, p], hint: 'Huỳnh', text: 'hủy Huỳnh' }).length, 2);
  assert.deepEqual(search('Bạn chị Hai', [r, p]), [['r'], true]);
  assert.deepEqual(search('Trang', [r, p]), [[], false]);
});

test('lệnh đã chỉ rõ giờ hoặc nhân viên của đúng lịch → không hỏi; giờ mới, tên trùng tên nhân viên thì không tính là chỉ rõ', () => {
  const ask = (booking, text, o = {}) => !!otherFits({ booking, rows: [A, B], hint: 'Mai', text, ...o });
  assert.equal(ask(A, 'hủy Mai lúc 3h'), false);
  assert.equal(ask(B, 'hủy Mai lúc 3h'), true, 'model chọn nhầm lịch kia');
  assert.equal(ask(B, 'hủy Mai của Nhung'), false);
  assert.equal(ask(A, 'dời Mai sang 3h', { newTime: '15:00' }), true);
  const own = { ...A, employees: { name: 'Mai' } };
  assert.equal(!!otherFits({ booking: own, rows: [own, B], hint: 'Mai', text: 'hủy lịch Mai' }), true);
  assert.equal(ask(A, 'hủy Mai 4050'), true);
});

test('đối chiếu tên: tên khác hẳn thì từ chối; lịch không có tên riêng thì không chặn, như trước', () => {
  assert.match(nameMismatch('Chị Trang', A, 'hủy').error, /"Lan", không phải "Chị Trang".*trước khi hủy/);
  assert.equal(nameMismatch('Chị Trang', bk('p', null, 'Chị Huỳnh'), 'sửa'), null);
  assert.equal(nameMismatch(undefined, A, 'sửa'), null);
});

// Chạy đúng executeTool của Chat
const DATE = '2027-03-01';
async function chat(db, tool, params, body = {}) {
  process.env.UNDO_SIGNING_SECRET ||= 'test';
  process.env.GEMINI_API_KEY ||= 'test';
  const paths = ['../supabaseClient', '../routes/bookingCommandsV2'].map(p => require.resolve(p));
  const old = paths.map(p => require.cache[p]);
  try {
    paths.forEach(p => delete require.cache[p]);
    require.cache[paths[0]] = { id: paths[0], filename: paths[0], loaded: true, exports: db };
    const req = { auth: { id: 'u1' }, app: { get: () => () => { } }, body };
    return await require('../routes/bookingCommandsV2').executeTool(tool, params, { supabase: db, req, branch_id: 'br1', todayDateStr: DATE });
  } finally { paths.forEach((p, i) => { if (old[i]) require.cache[p] = old[i]; else delete require.cache[p]; }); }
}
const day = () => {
  const row = (id, o) => ({ id, branch_id: 'br1', booking_date: DATE, status: 'confirmed', service_id: 's1', employee_id: null, employee_picked: false, bed_id: null,
    num_guests: 1, group_booking_id: null, notes: null, internal_note: null, total_price: 300000, ...o });
  return fakeDb({ date: DATE, customers: [{ id: 'c1', name: 'Chị Mai' }], bookings: [
    row('A', { customer_id: 'c1', temporary_name: 'Lan', start_time: '15:00', end_time: '16:00' }),
    row('B', { customer_id: null, temporary_name: 'Mai Anh', start_time: '16:00', end_time: '17:00' })] });
};

test('Chat: "Hủy lịch Mai" không hủy gì mà hỏi, nút nêu cả hai tên; bấm nút hoặc trả lời rồi thì hủy đúng lịch', async () => {
  let db = day();
  const found = await chat(db, 'search_bookings', { name: 'Mai' });
  assert.deepEqual([found.found, found.exact, found.bookings.map(b => b.display_name)], [2, false, ['Lan (khách Chị Mai)', 'Mai Anh']]);
  const body = { command: 'Hủy lịch Mai' };
  for (const id of ['A', 'B']) {
    for (const tool of ['delete_booking', 'update_booking', 'check_in_booking']) {
      const r = await chat(db, tool, { booking_id: id, customer_name_hint: 'Mai', notes: 'x', booking_confirmed: true }, body); // model tự nhận là đã hỏi: chưa có câu hỏi nào
      assert.equal(r.needs_booking_choice, true, `${tool} ${id}`);
      assert.equal(aiChoices(r)[0].label.startsWith('Lan (khách Chị Mai) · '), true);
      assert.deepEqual(aiChoices(r).map(c => c.reply_to_booking_ids), [['A'], ['B']]);
    }
  }
  assert.deepEqual(db.all().map(b => [b.status, b.notes]), [['confirmed', null], ['confirmed', null]]);
  assert.equal((await chat(db, 'delete_booking', { booking_id: 'A', customer_name_hint: 'Mai' }, { command: 'Lịch của Lan', reply_to_booking_ids: ['A'] })).success, true);
  assert.deepEqual(db.all().map(b => b.status), ['cancelled', 'confirmed']);
  db = day();
  const history = [{ role: 'user', text: 'Hủy lịch Mai' }, { role: 'model', text: 'Lịch nào?' }];
  assert.equal((await chat(db, 'delete_booking', { booking_id: 'B', customer_name_hint: 'Mai', booking_confirmed: true }, { command: 'cái sau', conversation_history: history })).success, true);
  assert.deepEqual(db.all().map(b => b.status), ['confirmed', 'cancelled']);
});

test('Chat: khôi phục cũng hỏi khi hai lịch đã hủy cùng khớp; chỉ một lịch khớp thì làm luôn', async () => {
  let db = day(); db.all().forEach(b => { b.status = 'cancelled'; });
  assert.equal((await chat(db, 'restore_booking', { booking_id: 'A', customer_name_hint: 'Mai' }, { command: 'khôi phục lịch Mai' })).needs_booking_choice, true);
  db = day(); db.row('B').temporary_name = 'Trang';
  assert.equal((await chat(db, 'delete_booking', { booking_id: 'A', customer_name_hint: 'Mai' }, { command: 'Hủy lịch Mai' })).success, true);
  assert.equal(db.row('A').status, 'cancelled');
});
