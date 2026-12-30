const test = require('node:test');
const assert = require('node:assert/strict');
const { findByName, nameMismatch, bothNames, otherFits, nameInCommand } = require('./bookingNames');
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
  assert.equal(ask(A, 'dời Mai sang 3h', { newTimes: ['15:00'] }), true);
  const own = { ...A, employees: { name: 'Mai' } };
  assert.equal(!!otherFits({ booking: own, rows: [own, B], hint: 'Mai', text: 'hủy lịch Mai' }), true);
  assert.equal(ask(A, 'hủy Mai 4050'), true);
});

test('đối chiếu tên: tên khác hẳn thì từ chối; lịch không có tên riêng thì không chặn, như trước', () => {
  assert.match(nameMismatch('Chị Trang', A, 'hủy').error, /"Lan", không phải "Chị Trang".*trước khi hủy/);
  assert.equal(nameMismatch('Chị Trang', bk('p', null, 'Chị Huỳnh'), 'sửa'), null);
  assert.equal(nameMismatch(undefined, A, 'sửa'), null);
});

test('số không phải giờ của lịch, nhân viên mới, hay tên khách trùng tên nhân viên: không tính là chỉ rõ → hỏi', () => {
  const at = (start, staff) => ({ ...A, start_time: start, employees: { name: staff } });
  const ask = (booking, text, o = {}) => !!otherFits({ booking, rows: [booking, B], hint: 'Mai', text, ...o });
  for (const [start, text] of [['16:30', 'Mai làm tới 4h30'], ['13:00', 'Mai trễ 1 giờ'], ['14:00', 'đổi Mai gói 2 giờ'], ['15:00', 'hủy Mai 3h rưỡi'], ['15:00', 'dời Mai sang 3h'], ['15:00', 'Mai đến lúc 3h']]) {
    assert.equal(ask(at(start, 'Vy'), text), true, text);
  }
  assert.equal(ask(at('15:30', 'Vy'), 'hủy Mai 3h rưỡi'), false);
  assert.equal(ask(at('15:30', 'Vy'), 'hủy Mai 15:30'), false);
  assert.equal(ask(at('15:00', 'Vy'), 'chuyển Mai qua Vy', { newStaff: true }), true);
  assert.equal(ask(at('15:00', 'Mai'), 'hủy lịch ngày mai của chị Mai'), true);
});

test('"mai" là ngày mai, hay khách tên Mai gọi: không phải nhân viên Mai; 3h và 3h rưỡi là hai lịch khác nhau', () => {
  const one = bk('1', 'Lan', null, { employees: { name: 'Mai' } }), two = bk('2', 'Lan', null, { start_time: '15:30:00', employees: { name: 'Vy' } });
  const ask = (booking, text, hint = 'Lan') => !!otherFits({ booking, rows: [one, two], hint, text });
  assert.equal(ask(one, 'Hủy lịch Lan ngày mai'), true);
  assert.equal(ask(one, 'Hủy lịch Lan mai'), true);
  assert.equal(ask(one, 'Khách Mai gọi, hủy lịch Lan'), true);
  assert.equal(ask(one, 'Hủy lịch Lan của Mai'), false);
  assert.equal(ask(one, 'Hủy lịch Lan của nhân viên Mai'), false);
  assert.equal(ask(one, 'Hủy lịch Lan 3h rưỡi'), true);
  assert.equal(ask(two, 'Hủy lịch Lan 3h rưỡi'), false);
  assert.equal(ask(one, 'Hủy lịch Lan 3h'), false);
});

test('model quên gửi tên: lấy tên khách có đủ trong câu lệnh', () => {
  const lan = bk('l', null, 'Chị Lan'), trang = bk('t', 'Trang', null), rows = [lan, trang, A, B];
  const name = (booking, text, except) => nameInCommand({ booking, rows, text, except });
  assert.equal(name(lan, 'hủy lịch chị Trang'), 'trang');
  assert.equal(name(lan, 'hủy Lan và Trang'), 'lan');
  assert.equal(name(trang, 'hủy Lan và Trang'), 'trang');
  assert.equal(name(lan, 'hủy lịch Mai Anh'), 'mai anh');
  assert.equal(name(lan, 'hủy lịch 3h ngày mai'), '');
  assert.equal(name(lan, 'đổi tên thành Trang', 'Chị Trang'), '');
});

test('model chọn lịch không khớp tên mà có lịch khác khớp → hỏi; không lịch nào khớp thì như trước', () => {
  const huynh = bk('h', null, 'Chị Huỳnh'), trang = bk('t', null, 'Chị Trang'), mai = bk('m', 'Mai', null);
  const names = (booking, rows, hint) => otherFits({ booking, rows, hint, text: `hủy ${hint}` })?.map(b => b.name) || null;
  assert.deepEqual(names(huynh, [huynh, trang], 'Trang'), ['Chị Trang']);
  assert.deepEqual(names(mai, [mai, B], 'Mai Anh'), ['Mai Anh']);
  assert.deepEqual(names(B, [mai, B], 'Mai'), ['Mai']);
  assert.equal(names(huynh, [huynh, trang], 'Trang Anh Thư'), null);
  assert.equal(names(trang, [huynh, trang], 'Trang'), null);
});

// Chạy đúng executeTool của Chat
const DATE = '2027-03-01';
let user = 0; // mỗi test một người dùng: câu hỏi đang chờ của test trước không lẫn sang
async function chat(db, tool, params, body = {}, req = { auth: { id: `u${user}` }, app: { get: () => () => { } }, body }) {
  process.env.UNDO_SIGNING_SECRET ||= 'test';
  process.env.GEMINI_API_KEY ||= 'test';
  const paths = ['../supabaseClient', '../routes/bookingCommandsV2'].map(p => require.resolve(p));
  const old = paths.map(p => require.cache[p]);
  try {
    paths.forEach(p => delete require.cache[p]);
    require.cache[paths[0]] = { id: paths[0], filename: paths[0], loaded: true, exports: db };
    return await require('../routes/bookingCommandsV2').executeTool(tool, params, { supabase: db, req, branch_id: 'br1', todayDateStr: DATE });
  } finally { paths.forEach((p, i) => { if (old[i]) require.cache[p] = old[i]; else delete require.cache[p]; }); }
}
const day = () => {
  user++;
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
      const r = await chat(db, tool, { booking_id: id, customer_name_hint: 'Mai', notes: 'x' }, body);
      assert.equal(r.needs_booking_choice, true, `${tool} ${id}`);
      assert.equal(aiChoices(r)[0].label.startsWith('Lan (khách Chị Mai) · '), true);
      assert.deepEqual(aiChoices(r).map(c => c.reply_to_booking_ids), [['A'], ['B']]);
    }
  }
  assert.deepEqual(db.all().map(b => [b.status, b.notes]), [['confirmed', null], ['confirmed', null]]);
  assert.equal((await chat(db, 'delete_booking', { booking_id: 'A', customer_name_hint: 'Mai' }, { command: 'Lịch của Lan', reply_to_booking_ids: ['A'] })).success, true);
  assert.deepEqual(db.all().map(b => b.status), ['cancelled', 'confirmed']);
});

test('Chat: câu trả lời chỉ dùng cho đúng câu hỏi server đã hỏi, ở lượt sau, một lần', async () => {
  const history = [{ role: 'user', text: 'chào' }, { role: 'model', text: 'Chào bạn' }];
  const go = (db, id, o = {}, tool = 'delete_booking', b = {}) => chat(db, tool, { booking_id: id, customer_name_hint: 'Mai', ...o }, { command: 'cái sau', conversation_history: history, ...b });
  const yes = { booking_confirmed: true };
  let db = day();
  assert.equal((await go(db, 'B', yes)).needs_booking_choice, true, 'có tin cũ của Chat nhưng chưa hỏi câu này');
  assert.equal((await go(db, 'B', yes, 'update_booking')).needs_booking_choice, true, 'câu hỏi của việc khác');
  assert.equal((await go(db, 'B', yes)).success, true);
  assert.deepEqual(db.all().map(b => b.status), ['confirmed', 'cancelled']);
  db = day(); user--; // vẫn người đó, lịch y như cũ
  assert.equal((await go(db, 'B', yes)).needs_booking_choice, true, 'câu trả lời cũ đã dùng rồi');
  // cùng một lượt: model tự xác nhận ngay sau khi server hỏi
  const body = { command: 'hủy lịch Mai' }, req = { auth: { id: 'khác' }, app: { get: () => () => { } }, body };
  assert.equal((await chat(db, 'delete_booking', { booking_id: 'A', customer_name_hint: 'Mai' }, body, req)).needs_booking_choice, true);
  assert.equal((await chat(db, 'delete_booking', { booking_id: 'A', customer_name_hint: 'Mai', ...yes }, body, req)).needs_booking_choice, true);
  // token bịa
  assert.equal((await go(db, 'A', { confirm_token: 'x.y' }, 'update_booking')).needs_booking_choice, true);
  assert.equal((await go(db, 'A', { confirm_token: 'x.y' })).needs_booking_choice, true);
  assert.deepEqual(db.all().map(b => b.status), ['confirmed', 'confirmed']);
});

test('Chat: trả lời một tin có nhiều lịch vẫn hỏi; lịch đã xong trong ngày không làm lệnh hủy phải hỏi', async () => {
  let db = day();
  const del = (id, name, reply) => chat(db, 'delete_booking', { booking_id: id, customer_name_hint: name }, { command: `hủy lịch ${name}`, reply_to_booking_ids: reply });
  assert.equal((await del('A', 'Mai', ['A', 'B'])).needs_booking_choice, true);
  assert.equal((await del('A', 'Lan', ['A', 'B'])).success, true);
  db = day(); db.row('B').status = 'completed';
  assert.equal((await del('A', 'Mai')).success, true);
  db = day();
  assert.equal((await del('A', 'Mai Anh')).needs_booking_choice, true); // A hiện "Lan"
  db.row('A').temporary_name = null;
  assert.equal((await del('A', 'Mai Anh')).needs_booking_choice, true);
  assert.deepEqual(db.all().map(b => b.status), ['confirmed', 'confirmed']);
});

test('Chat: khôi phục cũng hỏi khi hai lịch đã hủy cùng khớp; chỉ một lịch khớp thì làm luôn', async () => {
  let db = day(); db.all().forEach(b => { b.status = 'cancelled'; });
  assert.equal((await chat(db, 'restore_booking', { booking_id: 'A', customer_name_hint: 'Mai' }, { command: 'khôi phục lịch Mai' })).needs_booking_choice, true);
  db = day(); db.row('B').temporary_name = 'Trang';
  assert.equal((await chat(db, 'delete_booking', { booking_id: 'A', customer_name_hint: 'Mai' }, { command: 'Hủy lịch Mai' })).success, true);
  assert.equal(db.row('A').status, 'cancelled');
});

test('Chat: "Vẫn lưu" đúng việc vừa bị chặn thì không hỏi lịch nào lần nữa', async () => {
  const db = day();
  Object.assign(db.row('A'), { employee_id: 'e1' });
  db.all().push({ ...db.row('B'), id: 'C', temporary_name: 'Hoa', employee_id: 'e1', start_time: '17:00', end_time: '18:00' });
  const args = { booking_id: 'A', customer_name_hint: 'Mai', start_time: '17:00' };
  const asked = await chat(db, 'update_booking', args, { command: 'dời lịch Mai 3h sang 17h' });
  assert.equal(asked.blocked, true, JSON.stringify(asked));
  const saved = await chat(db, 'update_booking', { ...args, confirm_token: asked.confirm_token }, { command: 'vẫn lưu', conversation_history: [{ role: 'user', text: 'dời lịch Mai 3h sang 17h' }] });
  assert.equal(saved.success, true, JSON.stringify(saved));
  assert.equal(db.row('A').start_time.slice(0, 5), '17:00');
});

test('Chat: model không gửi tên mà câu lệnh nêu tên khách của lịch khác → hỏi; không nêu ai thì như trước', async () => {
  let db = day(); db.row('A').temporary_name = null;
  const ask = (id, command, tool = 'delete_booking') => chat(db, tool, { booking_id: id }, { command });
  for (const tool of ['delete_booking', 'update_booking', 'check_in_booking']) {
    const r = await ask('A', 'hủy lịch Mai Anh', tool);
    assert.deepEqual([r.needs_booking_choice, r.bookings.map(b => b.name)], [true, ['Mai Anh']], tool);
  }
  assert.deepEqual(db.all().map(b => b.status), ['confirmed', 'confirmed']);
  assert.equal((await ask('B', 'hủy lịch 4h chiều')).success, true);
  db = day();
  assert.equal((await ask('B', 'hủy lịch Mai Anh')).success, true);
});
