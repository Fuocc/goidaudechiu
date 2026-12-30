const test = require('node:test');
const assert = require('node:assert/strict');
const { toBookingChange, guestChoice, matchContact } = require('./aiBookingChange');

// Lịch đang lưu trong DB (giờ dạng HH:MM:SS như Postgres trả về)
const booking = (o = {}) => ({
  id: 'bk1', service_id: 's1', branch_id: 'br1', employee_id: 'e1', bed_id: 'bed1',
  booking_date: '2026-11-09', start_time: '15:00:00', end_time: '16:00:00',
  notes: 'Ghi chú cũ', status: 'confirmed', ...o
});

test('chỉ lấy field được phép từ tham số của model; field khác (giường, giá, giờ kết thúc, trạng thái…) bị bỏ', () => {
  const { change } = toBookingChange({
    booking_id: 'bk1', booking_date: '2026-11-10', start_time: '16:00', service_id: 's2', branch_id: 'br2',
    employee_id: 'e2', notes: 'Ghi chú mới',
    bed_id: 'bed9', total_price: 1, end_time: '23:00', status: 'cancelled', num_guests: 5,
    customer_id: 'c9', internal_note: 'x', temporary_name: 'y', confirm_token: 't', customer_name_hint: 'Mia'
  }, booking());
  assert.deepEqual(Object.keys(change).sort(), ['booking_date', 'branch_id', 'employee_id', 'notes', 'service_id', 'start_time']);
  assert.equal(change.booking_date, '2026-11-10');
  assert.equal(change.start_time, '16:00');
  assert.equal(change.service_id, 's2');
  assert.equal(change.branch_id, 'br2');
  assert.equal(change.employee_id, 'e2');
  assert.equal(change.notes, 'Ghi chú mới');
});

test('scope: không gửi hoặc giá trị lạ → group (cả nhóm); booking giữ nguyên', () => {
  assert.equal(toBookingChange({ booking_id: 'bk1' }, booking()).scope, 'group');
  assert.equal(toBookingChange({ booking_id: 'bk1', scope: 'all' }, booking()).scope, 'group');
  assert.equal(toBookingChange({ booking_id: 'bk1', scope: 'group' }, booking()).scope, 'group');
  assert.equal(toBookingChange({ booking_id: 'bk1', scope: 'booking' }, booking()).scope, 'booking');
});

test('không đổi dịch vụ → gửi end_time giữ đúng thời lượng đang đặt (lịch NV đã kéo dài không bị rút ngắn)', () => {
  // Lịch 60 phút đã được kéo dài thành 15:00–16:30
  const stretched = booking({ end_time: '16:30:00' });
  assert.equal(toBookingChange({ start_time: '17:00' }, stretched).change.end_time, '18:30', 'dời giờ');
  assert.equal(toBookingChange({ notes: 'Mới' }, stretched).change.end_time, '16:30', 'chỉ sửa ghi chú');
  assert.equal(toBookingChange({ booking_date: '2026-11-10' }, stretched).change.end_time, '16:30', 'chỉ đổi ngày');
});

test('đổi dịch vụ → không gửi end_time (module tính theo thời lượng dịch vụ mới)', () => {
  assert.equal(toBookingChange({ service_id: 's2', start_time: '17:00' }, booking({ end_time: '16:30:00' })).change.end_time, undefined);
});

// Khách trong nhóm, kèm tên NV / dịch vụ như khi đọc từ DB
const guest = (id, o = {}) => ({
  id, temporary_name: 'Miss Mia', status: 'confirmed', start_time: '15:00:00', end_time: '16:00:00',
  employees: { name: `NV ${id}` }, services: { name: 'Ý dễ chịu' }, ...o
});

test('chỉ 1 khách mà tên trùng khách khác trong nhóm (chưa xác nhận) → trả danh sách khách: NV / giờ / dịch vụ', () => {
  const a = guest('a');
  const b = guest('b', { temporary_name: 'miss  mia ', start_time: '15:30:00', services: { name: 'Combo 17' } });
  const guests = guestChoice({ booking: a, group: [b], scope: 'booking' });
  assert.deepEqual(guests, [
    { booking_id: 'a', name: 'Miss Mia', therapist: 'NV a', start_time: '15:00', service: 'Ý dễ chịu' },
    { booking_id: 'b', name: 'miss  mia ', therapist: 'NV b', start_time: '15:30', service: 'Combo 17' }
  ]);
});

test('không cần hỏi khách nào: cả nhóm, đã xác nhận, lịch lẻ, tên riêng, hoặc khách trùng tên đã hủy', () => {
  const a = guest('a');
  assert.equal(guestChoice({ booking: a, group: [guest('b')], scope: 'group' }), null, 'cả nhóm');
  assert.equal(guestChoice({ booking: a, group: [guest('b')], scope: 'booking', guestConfirmed: true }), null, 'đã xác nhận');
  assert.equal(guestChoice({ booking: a, group: [], scope: 'booking' }), null, 'lịch lẻ');
  assert.equal(guestChoice({ booking: guest('a', { temporary_name: 'Lan' }), group: [guest('b')], scope: 'booking' }), null, 'tên riêng');
  assert.equal(guestChoice({ booking: a, group: [guest('b', { status: 'cancelled' })], scope: 'booking' }), null, 'khách kia đã hủy');
});

test('tên lấy từ khách đặt khi lịch không có tên riêng; NV trống → "Chưa xếp NV"', () => {
  const a = guest('a', { temporary_name: null, customers: { name: 'Mia' } });
  const b = guest('b', { temporary_name: null, customers: { name: 'Mia' }, employees: null });
  const guests = guestChoice({ booking: a, group: [b], scope: 'booking' });
  assert.equal(guests[1].name, 'Mia');
  assert.equal(guests[1].therapist, 'Chưa xếp NV');
});

// Lời người dùng không hề nói giờ → model tự đặt giờ (VD đọc "4050" thành 18:50) → bỏ start_time, lịch giữ giờ cũ
test('lời người dùng không nói giờ → bỏ start_time model gửi (VD SĐT "4050" bị đọc thành 18:50)', () => {
  const { change } = toBookingChange({ start_time: '18:50', service_id: 's2' }, booking(), { userTexts: ['Chị Linh - 4050 - 2yvv'] });
  assert.equal(change.start_time, undefined);
  assert.equal(change.service_id, 's2');
});

test('lời người dùng có nói giờ (giờ cụ thể, giờ tương đối, "bây giờ") → giữ start_time', () => {
  for (const said of ['dời 18h50', 'đổi sang 6g', 'lùi 30p', 'bây giờ', 'chiều nay 5h', '18:50 nhé', 'dời sang 7h30 tối']) {
    const { change } = toBookingChange({ start_time: '18:50' }, booking(), { userTexts: [said] });
    assert.equal(change.start_time, '18:50', said);
  }
});

test('giờ nói ở lượt trước (VD AI hỏi khách nào rồi người dùng chọn) → giữ start_time', () => {
  const { change } = toBookingChange({ start_time: '18:50', guest_confirmed: true }, booking(), { userTexts: ['khách 1', 'dời Mia sang 18h50'] });
  assert.equal(change.start_time, '18:50');
});

// 28/10: "Vẫn lưu" gửi lại cũng lọc như mọi lệnh (token cấp trên tham số đã lọc → gửi lại phải lọc giống vậy mới khớp)
test('gửi lại kèm confirm_token: lượt trước có nói giờ → giữ start_time; không lượt nào nói giờ → bỏ', () => {
  const kept = toBookingChange({ start_time: '16:00', confirm_token: 't' }, booking(), { userTexts: ['vẫn lưu', 'dời sang 16h'] });
  assert.equal(kept.change.start_time, '16:00');
  const dropped = toBookingChange({ start_time: '18:50', confirm_token: 't' }, booking(), { userTexts: ['vẫn lưu', 'Chị Linh - 4050 - 2yvv'] });
  assert.equal(dropped.change.start_time, undefined);
});

test('bỏ start_time → báo lại giờ model gửi để AI nói lý do; không bỏ → không báo', () => {
  assert.equal(toBookingChange({ start_time: '18:50' }, booking(), { userTexts: ['Chị Linh - 4050'] }).ignoredStartTime, '18:50');
  assert.equal(toBookingChange({ start_time: '18:50' }, booking(), { userTexts: ['dời 18h50'] }).ignoredStartTime, undefined);
  assert.equal(toBookingChange({ service_id: 's2' }, booking(), { userTexts: ['đổi yvv'] }).ignoredStartTime, undefined);
});

// Hồ sơ khách tìm được theo tên (như khi đọc từ DB)
const customers = [
  { id: 'c1', name: 'Chị Linh', phone: '0901234050' },
  { id: 'c2', name: 'Chị Linh', phone: '0987771111' },
  { id: 'c3', name: 'Linh Đan', phone: '0912344050' },
  { id: 'c4', name: 'Mai', phone: '0905554050' }
];

test('Contact: tên + số trong SĐT khớp đúng 1 hồ sơ → gắn hồ sơ đó', () => {
  assert.deepEqual(matchContact({ name: 'Chị Linh', phoneHint: '4050', customers }), { customerId: 'c1' });
});

test('Contact: tên + số khớp từ 2 hồ sơ → hỏi lại, kèm tên + SĐT từng hồ sơ', () => {
  const twins = [...customers, { id: 'c5', name: 'chị  linh', phone: '0938884050' }];
  assert.deepEqual(matchContact({ name: 'Chị Linh', phoneHint: '4050', customers: twins }), {
    candidates: [
      { customer_id: 'c1', name: 'Chị Linh', phone: '0901234050' },
      { customer_id: 'c5', name: 'chị  linh', phone: '0938884050' }
    ]
  });
});

test('Contact: tên + số không khớp hồ sơ nào → tên riêng (temporary name)', () => {
  assert.deepEqual(matchContact({ name: 'Chị Linh', phoneHint: '9999', customers }), { temporaryName: 'Chị Linh' });
});

test('Contact: chỉ có tên, đúng 1 hồ sơ cùng tên → gắn hồ sơ đó', () => {
  assert.deepEqual(matchContact({ name: 'Anh Mai', customers }), { customerId: 'c4' });
});

test('Contact: chỉ có tên, từ 2 hồ sơ cùng tên (hoặc không có) → tên riêng', () => {
  assert.deepEqual(matchContact({ name: 'Chị Linh', customers }), { temporaryName: 'Chị Linh' }, '2 hồ sơ "Linh"');
  assert.deepEqual(matchContact({ name: 'Chị Hoa', customers }), { temporaryName: 'Chị Hoa' }, 'không có');
});

test('Contact đã khớp hồ sơ → gắn customer_id, bỏ tên riêng; ghi chú không đổi', () => {
  const { change } = toBookingChange({ customer_name: 'Chị Linh', phone_hint: '4050' }, booking({ temporary_name: 'Khách Lạ' }), { contact: { customerId: 'c1' } });
  assert.equal(change.customer_id, 'c1');
  assert.equal(change.temporary_name, null);
  assert.equal(change.notes, undefined);
});

test('Contact không khớp hồ sơ → tên riêng của lịch, vẫn gắn khách cũ (chủ 30/12); ghi chú không đổi', () => {
  const { change } = toBookingChange({ customer_name: 'Chị Linh' }, booking({ customer_id: 'c9' }), { contact: { temporaryName: 'Chị Linh' } });
  assert.equal('customer_id' in change, false);
  assert.equal(change.temporary_name, 'Chị Linh');
  assert.equal(change.notes, undefined);
});

test('số SĐT / tên dịch vụ / tên người không bị coi là giờ → vẫn bỏ start_time', () => {
  for (const said of ['Linh 4050 gội đầu', 'Linh 4050 hot stone', 'chị Linh 4050: đổi yvv', 'Chị Trâm 2 phòng', 'Linh 4050 snow']) {
    const { change } = toBookingChange({ start_time: '18:50' }, booking(), { userTexts: [said] });
    assert.equal(change.start_time, undefined, said);
  }
});

test('giờ tương đối không có số ("thêm nửa tiếng") → giữ start_time', () => {
  const { change } = toBookingChange({ start_time: '18:50' }, booking(), { userTexts: ['thêm nửa tiếng'] });
  assert.equal(change.start_time, '18:50');
});

test('tool gọi ngoài chat (không có lời người dùng) → giữ start_time', () => {
  assert.equal(toBookingChange({ start_time: '18:50' }, booking()).change.start_time, '18:50');
});

test('Contact: tiền tố chỉ bỏ khi là chữ riêng ("Anhthư" không thành "thư"; "Cô Linh" khớp "Linh")', () => {
  assert.deepEqual(matchContact({ name: 'Anhthư', customers: [{ id: 'x', name: 'Thư', phone: '1' }] }), { temporaryName: 'Anhthư' });
  assert.deepEqual(matchContact({ name: 'Cô Mai', customers }), { customerId: 'c4' });
});

// Danh xưng: cùng danh xưng → cùng tên; khác danh xưng → khác người; 1 bên không có → chỉ khớp khi chỉ có đúng 1 người tên đó
const mais = [{ id: 'm1', name: 'Cô Mai', phone: '0901110001' }, { id: 'm2', name: 'Chị Mai', phone: '0902220002' }];

test('Contact: cùng danh xưng → khớp; khác danh xưng (Cô Mai ≠ Chị Mai) → khác người', () => {
  assert.deepEqual(matchContact({ name: 'Cô Mai', customers: mais }), { customerId: 'm1' });
  assert.deepEqual(matchContact({ name: 'Chị Mai', customers: mais }), { customerId: 'm2' });
  assert.deepEqual(matchContact({ name: 'Anh Mai', customers: mais }), { temporaryName: 'Anh Mai' });
  assert.deepEqual(matchContact({ name: 'Cô Mai', phoneHint: '2220', customers: mais }), { temporaryName: 'Cô Mai' }, 'số khớp Chị Mai nhưng khác danh xưng');
});

test('Contact: 1 bên không có danh xưng → chỉ khớp khi chỉ có đúng 1 người tên đó', () => {
  assert.deepEqual(matchContact({ name: 'Mai', customers: mais }), { temporaryName: 'Mai' }, '2 Mai → không đoán');
  assert.deepEqual(matchContact({ name: 'Mai', customers: [mais[0]] }), { customerId: 'm1' }, 'chỉ 1 Mai');
  const plain = [{ id: 'p1', name: 'Mai', phone: '0903330003' }];
  assert.deepEqual(matchContact({ name: 'Cô Mai', customers: plain }), { customerId: 'p1' }, 'chỉ 1 Mai (hồ sơ không danh xưng)');
  assert.deepEqual(matchContact({ name: 'Cô Mai', customers: [...plain, mais[1]] }), { temporaryName: 'Cô Mai' }, '2 Mai → không đoán');
});

// #42 — AI và nhiều dịch vụ: "thêm" nối thêm, "đổi sang" thay cả danh sách, tạo lịch lưu danh sách
const { toCreateServices } = require('./aiBookingChange');
const listed = (ids) => booking({ booking_services: ids.map((id, position) => ({ position, service_id: id, price: 1, duration_minutes: 30 })) });

test('thêm (add_service_ids) → nối vào cuối danh sách đang có của lịch', () => {
  const { change } = toBookingChange({ booking_id: 'bk1', add_service_ids: ['s3'] }, listed(['s1', 's2']));
  assert.deepEqual(change.service_ids, ['s1', 's2', 's3']);
});

test('thêm vào lịch cũ chưa có danh sách → dịch vụ đang có + dịch vụ mới', () => {
  const { change } = toBookingChange({ booking_id: 'bk1', add_service_ids: ['s3'] }, booking({ services: { id: 's1', name: 'A' } }));
  assert.deepEqual(change.service_ids, ['s1', 's3']);
});

test('đổi sang (service_ids) → thay hẳn danh sách, giữ đúng thứ tự', () => {
  const { change } = toBookingChange({ booking_id: 'bk1', service_ids: ['s4', 's5'] }, listed(['s1', 's2']));
  assert.deepEqual(change.service_ids, ['s4', 's5']);
});

test('đổi sang + thêm cùng lúc → danh sách mới rồi nối thêm', () => {
  const { change } = toBookingChange({ booking_id: 'bk1', service_ids: ['s4'], add_service_ids: ['s6'] }, listed(['s1']));
  assert.deepEqual(change.service_ids, ['s4', 's6']);
});

const aiMenu = [
  { id: 'a', name: 'Ý dễ chịu', duration_minutes: 60, price: 199000 },
  { id: 'b', name: 'Massage cổ vai gáy', duration_minutes: 45, price: 150000 }
];

test('AI tạo lịch service_id + extra_service_ids → lưu danh sách theo thứ tự, thời lượng + giá là tổng', () => {
  const r = toCreateServices({ service_id: 'a', extra_service_ids: ['b'] }, aiMenu);
  assert.deepEqual(r.rows.map(x => x.service_id), ['a', 'b']);
  assert.equal(r.duration, 105);
  assert.equal(r.price, 349000);
});

test('AI tạo lịch nhiều dịch vụ → không ghi tên dịch vụ vào ghi chú', () => {
  assert.equal(toCreateServices({ service_id: 'a', extra_service_ids: ['b'] }, aiMenu).notes, null);
  assert.equal(toCreateServices({ service_id: 'a', extra_service_ids: ['b'], notes: 'Khách quen' }, aiMenu).notes, 'Khách quen');
});

test('AI tạo lịch với thời lượng tùy chỉnh → giờ theo thời lượng đó, 1 dịch vụ mang đúng thời lượng đó', () => {
  const r = toCreateServices({ service_id: 'a', duration_minutes: 90 }, aiMenu);
  assert.equal(r.duration, 90);
  assert.deepEqual(r.rows.map(x => x.duration_minutes), [90]);
});

test('AI tạo lịch với dịch vụ không có → lỗi, không tạo', () => {
  assert.ok(toCreateServices({ service_id: 'zzz' }, aiMenu).error);
});

// #42 (owner 1/12): đổi dịch vụ trên lịch nhóm → luôn hỏi khách nào, có lựa chọn "Cả nhóm"
const { serviceGuestChoice, aiChoices, closestServices } = require('./aiBookingChange');
const member = (id, name, o = {}) => ({ id, group_booking_id: 'g1', temporary_name: name, status: 'confirmed', start_time: '14:00:00', employees: { name: 'Hân' }, services: { name: 'Ý dễ chịu' }, ...o });

test('nhóm + thêm dịch vụ, chưa chọn khách → hỏi, liệt kê mọi khách chưa hủy', () => {
  const vy = member('b1', 'Chị Vy');
  const group = [member('b2', 'Chị Lan', { employees: { name: 'Trang' } }), member('b3', 'Anh Ba', { status: 'cancelled' })];
  const guests = serviceGuestChoice({ booking: vy, group, params: { add_service_ids: ['s3'] } });
  assert.deepEqual(guests.map(g => g.booking_id), ['b1', 'b2']);
  assert.equal(guests[1].therapist, 'Trang');
});

test('nhóm + đổi sang / đổi dịch vụ cũng hỏi; đã chọn (guest_confirmed) → không hỏi nữa', () => {
  const group = [member('b2', 'Chị Lan')];
  assert.ok(serviceGuestChoice({ booking: member('b1', 'Chị Vy'), group, params: { service_ids: ['s3'] } }));
  assert.ok(serviceGuestChoice({ booking: member('b1', 'Chị Vy'), group, params: { service_id: 's3' } }));
  assert.equal(serviceGuestChoice({ booking: member('b1', 'Chị Vy'), group, params: { add_service_ids: ['s3'], guest_confirmed: true, scope: 'group' } }), null);
});

test('không đổi dịch vụ, hoặc lịch không thuộc nhóm → không hỏi', () => {
  const group = [member('b2', 'Chị Lan')];
  assert.equal(serviceGuestChoice({ booking: member('b1', 'Chị Vy'), group, params: { start_time: '15:00' } }), null);
  assert.equal(serviceGuestChoice({ booking: member('b1', 'Chị Vy', { group_booking_id: null }), group: [], params: { add_service_ids: ['s3'] } }), null);
});

test('lựa chọn bấm được: mỗi khách (gắn đúng lịch) + "Cả nhóm" khi có group_option', () => {
  const choices = aiChoices({
    needs_guest_choice: true, group_option: true,
    guests: [{ booking_id: 'b1', name: 'Chị Vy', therapist: 'Hân', start_time: '14:00' }, { booking_id: 'b2', name: 'Chị Lan', therapist: 'Trang', start_time: '14:00' }]
  });
  assert.deepEqual(choices.map(c => c.label), ['Chị Vy · Hân · 14:00', 'Chị Lan · Trang · 14:00', 'Cả nhóm']);
  assert.deepEqual(choices[0].reply_to_booking_ids, ['b1']);
  assert.deepEqual(choices[2].reply_to_booking_ids, ['b1']);
  assert.match(choices[0].command, /Chị Vy/);
});

test('lựa chọn dịch vụ: mỗi gợi ý là 1 nút; kết quả khác → không có lựa chọn', () => {
  assert.deepEqual(aiChoices({ needs_service_choice: true, suggestions: [{ id: 'y1', name: 'Ý vội vàng' }] }).map(c => c.label), ['Ý vội vàng']);
  assert.deepEqual(aiChoices({ success: true }), []);
  assert.deepEqual(aiChoices(null), []);
});

const spaMenu = [
  { id: 'y1', name: 'Ý vội vàng', category: 'Gội Đầu', shortcodes: ['yvv'] },
  { id: 'y2', name: 'Ý dễ chịu', category: 'Gội Đầu', shortcodes: ['ydc'] },
  { id: 'm1', name: 'Massage cổ vai gáy', category: 'Massage', shortcodes: ['mcv'] },
  { id: 'gc', name: 'Giữ chỗ', category: null, shortcodes: [] }
];

test('gợi ý dịch vụ: "gội" → các dịch vụ nhóm Gội Đầu, không có Giữ chỗ', () => {
  assert.deepEqual(closestServices('gội', spaMenu).map(s => s.id), ['y1', 'y2']);
});

test('gợi ý dịch vụ: khớp mã hoặc một phần tên; không dấu vẫn khớp', () => {
  assert.deepEqual(closestServices('yvv', spaMenu).map(s => s.id), ['y1']);
  assert.deepEqual(closestServices('massage', spaMenu).map(s => s.id), ['m1']);
  assert.deepEqual(closestServices('goi', spaMenu).map(s => s.id), ['y1', 'y2']);
});

// --- Khôi phục lịch đã hủy qua AI (#62) ---
const { asksToRestore } = require('./aiBookingChange');

test('lời nhờ khôi phục lịch đã hủy → true, có dấu hay không dấu', () => {
  for (const command of ['Khôi phục nhóm chị Mia', 'khoi phuc lich vua huy', 'hủy nhầm rồi, lấy lại lịch chị Vy giúp em', 'huỷ nhầm chị Vy',
    'Hoàn tác', 'bỏ hủy nhóm chị Mia', 'restore chị Mia', 'Phục hồi lịch chị Mia vừa hủy', 'mở lại lịch chị Mia', 'lấy lại booking chị Mia']) {
    assert.equal(asksToRestore({ command }), true, command);
  }
});

test('lệnh đặt / hủy bình thường → false, kể cả dịch vụ "Ý phục hồi" và khách tên Khôi Phúc, Huy', () => {
  for (const command of ['Chị Mia 3h 2ng ydc', 'Chị Vy 5h Ý phục hồi', 'combo phục hồi cho anh Nam 18h', 'Hủy lịch chị Mia', 'tạo lịch mới 4h', '', undefined,
    'Đặt lịch anh Khôi Phúc 5h ydc', 'Bố Huy 3h 2ng', 'anh Huy Nhâm 4h', 'anh khoi phuc 5h ydc', 'chị Vy hủy nhầm hôm qua, đặt lịch mới 5h']) {
    assert.equal(asksToRestore({ command }), false, String(command));
  }
  assert.equal(asksToRestore(undefined), false);
});

test('trả lời câu AI hỏi lại khi đang khôi phục → vẫn là khôi phục; khôi phục xong hoặc đặt lịch khác → không', () => {
  const after = (reply, command) => asksToRestore({ command, conversation_history: [
    { role: 'user', text: 'khôi phục nhóm chị Mia' }, { role: 'model', text: reply }
  ] });
  assert.equal(after('Có 2 nhóm chị Mia, anh/chị muốn khôi phục nhóm nào?', 'nhóm 3h chiều'), true);
  assert.equal(after('Đã khôi phục nhóm chị Mia. Anh/chị cần gì thêm không?', 'chị Lan 5h ydc'), false);
  assert.equal(after('Em không tìm thấy lịch đã hủy. Anh/chị có muốn tạo lịch mới không?', 'tạo lịch mới 5h cho chị Mia'), false);
});

test('các cách nhờ khôi phục khác (#62): "lịch mới hủy", "hủy lộn", "đặt lại lịch", "lấy lại… vừa hủy" → true', () => {
  for (const command of ['khôi phục lịch mới hủy của chị Mia', 'khoi phuc lich moi huy cua chi Mia', 'hủy lộn lịch chị Mia rồi', 'hủy lầm lịch chị Mia',
    'xóa nhầm lịch chị Mia', 'đặt lại lịch chị Mia 5h', 'dat lai lich chi Mia 5h', 'hủy nhầm rồi, đặt lịch lại cho chị Mia 5h',
    'lỡ hủy chị Mia, lấy lại giúp em', 'lo huy chi Mia, lay lai giup em', 'tạo lại lịch vừa hủy', 'tao lai lich vua huy',
    'khoi phuc chi Mia', 'huy nham roi']) {
    assert.equal(asksToRestore({ command }), true, command);
  }
});

test('đặt lịch mới, hoặc khách tên Huy, Khôi Phúc, Đạt (#62) → không phải khôi phục', () => {
  for (const command of ['lịch mới anh Huy 5h', 'lich moi Huy 5h ydc', 'hủy nhầm rồi, lịch mới Huy 5h', 'đặt lịch mới, hủy lịch cũ chị Mia',
    'hủy lịch mới của chị Mia', 'hủy nhầm hôm qua, đặt lịch 5h', 'đặt lại chị Mia 5h', 'anh khoi phuc 5h ydc', 'anh huy nham 4h',
    'anh Dat lai 5h', 'anh Dat lich lai 5h', 'anh Huy lay lai 5h', 'dat lich moi chi Mia 5h']) {
    assert.equal(asksToRestore({ command }), false, command);
  }
});

test('AI hỏi khôi phục lịch nào (#62): khách mới + giờ → lịch mới; nhóm, giờ hoặc khách đã nhắc → vẫn là khôi phục', () => {
  const after = (user, model) => (command) => asksToRestore({ command, conversation_history: [{ role: 'user', text: user }, { role: 'model', text: model }] });
  const mia = after('khôi phục nhóm chị Mia', 'Có 2 nhóm đã hủy: chị Mia 3h (NV chị Hoa), chị Vy 5h. Anh/chị muốn khôi phục nhóm nào?');
  for (const c of ['chị Lan 3h 2ng ydc', 'anh Huy 4h ydc', 'anh Đạt 4h ydc', 'anh Khôi Phúc 4h ydc']) assert.equal(mia(c), false, c);
  for (const c of ['nhóm 3h chiều', '3h', 'chị Mia 3h', 'chị Vy 5h', 'chi Hoa 3h', 'chị lấy 3h']) assert.equal(mia(c), true, c);
  const huy = after('khôi phục lịch anh Huy', 'Anh Huy có 2 lịch đã hủy, khôi phục lịch nào?');
  assert.equal(huy('anh Huy 4h'), true);
});

test('khôi phục "chỉ khách này" mà nhóm có khách đã hủy trùng tên → hỏi giữa các khách đã hủy', () => {
  const a = guest('a', { status: 'cancelled' });
  const b = guest('b', { status: 'cancelled' });
  const on = guest('c');
  assert.deepEqual(guestChoice({ booking: a, group: [b, on], scope: 'booking', cancelled: true }).map(g => g.booking_id), ['a', 'b']);
  assert.equal(guestChoice({ booking: a, group: [on], scope: 'booking', cancelled: true }), null, 'khách kia không bị hủy');
});

test('ngày của các lịch Chat đã thấy trong một lệnh: lần tìm đầu tiên được giữ, tool tự đổi lịch thì theo ngày mới', () => {
  const { daysSeen } = require('./aiBookingChange');
  const row = (id, booking_date) => ({ id, booking_date });
  let seen = daysSeen({}, 'search_bookings', { bookings: [row('a', 'D1')], group_siblings: [row('b', 'D1'), { id: 'c' }] });
  assert.deepEqual(seen, { a: 'D1', b: 'D1' });
  assert.deepEqual(daysSeen(seen, 'search_bookings', { bookings: [row('a', 'D2')] }), seen, 'tìm lại sau khi bị báo "vừa thay đổi" không làm quên ngày cũ');
  assert.deepEqual(daysSeen(seen, 'update_booking', { booking: row('a', 'D2') }), { a: 'D2', b: 'D1' });
  assert.deepEqual(daysSeen(seen, 'update_booking', { error: 'x' }), seen);
  assert.deepEqual(daysSeen(seen, 'check_in_booking', undefined), seen);
});
