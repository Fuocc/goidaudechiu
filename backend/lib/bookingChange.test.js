const test = require('node:test');
const assert = require('node:assert/strict');
const { planChange, planStatusChange, staffChange } = require('./bookingChange');

// Lịch đang lưu trong DB (giờ dạng HH:MM:SS như Postgres trả về)
const booking = (o = {}) => ({
  id: 'bk1', service_id: 's1', branch_id: 'br1', employee_id: 'e1', bed_id: 'bed1',
  customer_id: 'c1', temporary_name: null, booking_date: '2026-11-09',
  start_time: '15:00:00', end_time: '16:00:00', total_price: 300000,
  notes: 'Ghi chú cũ', internal_note: null, status: 'confirmed', ...o
});
const service = (o = {}) => ({ id: 's1', duration_minutes: 60, price: 300000, ...o });
const only = (plan) => { assert.equal(plan.targets.length, 1); return plan.targets[0]; };

test('không gửi end_time → giờ kết thúc = giờ bắt đầu + thời lượng dịch vụ (dịch vụ không có thời lượng = 60 phút)', () => {
  const t = only(planChange({ booking: booking(), service: service({ duration_minutes: 90 }), change: { start_time: '15:00' } }));
  assert.equal(t.set.end_time, '16:30');

  const noLength = only(planChange({ booking: booking(), service: service({ duration_minutes: null }), change: { start_time: '17:15' } }));
  assert.equal(noLength.set.end_time, '18:15');
});

test('dashboard gửi end_time (kéo dài / rút ngắn trên lịch) → dùng đúng giờ đó, không tính lại theo dịch vụ', () => {
  const t = only(planChange({ booking: booking(), service: service({ duration_minutes: 60 }), change: { start_time: '15:00', end_time: '17:30' } }));
  assert.equal(t.set.end_time, '17:30');
});

// Dashboard luôn gửi lại NV / chi nhánh / dịch vụ / giờ hiện tại kèm thay đổi
const sameSlot = { service_id: 's1', branch_id: 'br1', employee_id: 'e1', start_time: '15:00', end_time: '16:00' };

test('chỉ sửa ghi chú → không đổi vị trí (không kiểm tra trùng), field không gửi giữ giá trị cũ', () => {
  const t = only(planChange({ booking: booking({ internal_note: 'Nội bộ', temporary_name: 'Chị Mia' }), service: service(), change: { ...sameSlot, notes: 'Dị ứng tinh dầu' } }));
  assert.equal(t.placementChanged, false);
  assert.equal(t.set.notes, 'Dị ứng tinh dầu');
  assert.equal(t.set.internal_note, 'Nội bộ');
  assert.equal(t.set.temporary_name, 'Chị Mia');
  assert.equal(t.set.customer_id, 'c1');
  assert.equal(t.set.booking_date, '2026-11-09');
  assert.equal(t.set.employee_id, 'e1');
});

test('chỉ gửi ghi chú, không kèm ô đặt lịch → giữ nguyên giờ, kể cả giờ kết thúc đã kéo dài', () => {
  const long = booking({ start_time: '20:00:00', end_time: '21:45:00' });
  const t = only(planChange({ booking: long, service: service(), change: { notes: 'Dị ứng' } }));
  assert.equal(t.placementChanged, false);
  assert.equal(t.set.start_time, '20:00:00');
  assert.equal(t.set.end_time, '21:45:00');
  assert.equal(t.set.employee_id, 'e1');
  assert.equal(t.set.notes, 'Dị ứng');
});

test('Cả nhóm + chỉ gửi ghi chú → không khách nào bị đổi giờ', () => {
  const me = booking({ group_booking_id: 'G', start_time: '20:00:00', end_time: '21:00:00' });
  const other = booking({ id: 'bk2', group_booking_id: 'G', start_time: '20:30:00', end_time: '22:00:00' });
  const plan = planChange({ booking: me, service: service(), scope: 'group', group: [other], change: { notes: 'mới' } });
  assert.deepEqual(plan.targets.map(t => t.placementChanged), [false, false]);
  assert.deepEqual(plan.targets[1].set, { notes: 'mới' });
});

test('PUT /bookings/:id: chỉ ghi chú / khách đặt thì không cần ô đặt lịch; có ô nào thì phải đủ như cũ', () => {
  const note = staffChange({ notes: 'x', scope: 'group' });
  assert.equal(note.error, undefined);
  assert.equal(note.change.notes, 'x');
  assert.equal(note.change.employee_id, undefined); // không gửi NV ≠ bỏ NV
  assert.equal(note.change.start_time, undefined);
  assert.equal(staffChange({ customer_id: null, temporary_name: 'Lan' }).change.customer_id, null);
  assert.match(staffChange({}).error, /required/); // không có gì để lưu
  assert.match(staffChange({ start_time: '15:00' }).error, /required/);
  assert.equal('employee_id' in staffChange({ service_id: 's1', branch_id: 'br1', start_time: '15:00' }).change, false); // không gửi nhân viên → giữ người đang xếp
  assert.match(staffChange({ service_ids: 's1' }).error, /array/);
  const full = staffChange({ ...sameSlot, employee_id: '', employee_picked: true, notes: 'x' });
  assert.equal(full.change.employee_id, null);
  assert.equal(full.change.employee_picked, true);
  assert.equal(full.change.service_id, 's1');
  assert.equal('service_ids' in full.change, false);
});

test('đổi giờ / NV / chi nhánh / ngày / giờ kết thúc → đổi vị trí (phải qua booking engine)', () => {
  const changed = (c) => only(planChange({ booking: booking(), service: service(), change: { ...sameSlot, ...c } })).placementChanged;
  assert.equal(changed({ start_time: '15:30', end_time: '16:30' }), true, 'đổi giờ');
  assert.equal(changed({ employee_id: 'e2' }), true, 'đổi NV');
  assert.equal(changed({ employee_id: null }), true, 'bỏ NV (Chưa xếp NV)');
  assert.equal(changed({ branch_id: 'br2' }), true, 'đổi chi nhánh');
  assert.equal(changed({ booking_date: '2026-11-10' }), true, 'đổi ngày');
  assert.equal(changed({ end_time: '16:30' }), true, 'kéo dài');
  // Đổi sang dịch vụ dài hơn, không gửi end_time → giờ kết thúc tính lại, dài ra
  assert.equal(changed({ end_time: undefined, service_id: 's2' }), false, 'cùng thời lượng 60 phút → không đổi');
  const longer = only(planChange({ booking: booking(), service: service({ id: 's2', duration_minutes: 90 }), change: { ...sameSlot, end_time: undefined, service_id: 's2' } }));
  assert.equal(longer.placementChanged, true, 'dịch vụ dài hơn');
});

test('giờ lưu HH:MM:SS, dashboard gửi HH:MM cùng giờ → không coi là đổi vị trí', () => {
  const t = only(planChange({ booking: booking({ start_time: '09:30:00', end_time: '10:30:00' }), service: service(), change: { ...sameSlot, start_time: '09:30', end_time: '10:30' } }));
  assert.equal(t.placementChanged, false);
});

test('total_price = giá dịch vụ (dịch vụ không có giá = 0)', () => {
  const t = only(planChange({ booking: booking(), service: service({ id: 's2', price: 450000 }), change: { ...sameSlot, service_id: 's2' } }));
  assert.equal(t.set.total_price, 450000);
  const free = only(planChange({ booking: booking(), service: service({ price: null }), change: sameSlot }));
  assert.equal(free.set.total_price, 0);
});

test('field ngoài danh sách cho phép (giường, trạng thái, giá…) không được ghi', () => {
  const t = only(planChange({ booking: booking(), service: service(), change: { ...sameSlot, bed_id: 'bed9', status: 'completed', total_price: 1, num_guests: 5 } }));
  assert.equal('bed_id' in t.set, false);
  assert.equal('status' in t.set, false);
  assert.equal('num_guests' in t.set, false);
  assert.equal(t.set.total_price, 300000);
});

// --- Nhóm khách (#10): "Cả nhóm / Chỉ khách này" khi đổi ngày / giờ bắt đầu ---
// A (lịch đang sửa) 14:00–15:00, B 14:30–16:00 (90 phút), cùng nhóm g1
const groupA = (o = {}) => booking({ id: 'A', group_booking_id: 'g1', employee_id: 'eA', start_time: '14:00:00', end_time: '15:00:00', ...o });
const groupB = (o = {}) => booking({ id: 'B', group_booking_id: 'g1', employee_id: 'eB', bed_id: 'bed2', start_time: '14:30:00', end_time: '16:00:00', ...o });
const slotA = { service_id: 's1', branch_id: 'br1', employee_id: 'eA', start_time: '14:00', end_time: '15:00' };
const byId = (plan) => Object.fromEntries(plan.targets.map(t => [t.id, t]));

test('lịch thuộc nhóm đổi giờ bắt đầu hoặc ngày mà không gửi scope → hỏi (scopeRequired + số khách), không có kế hoạch ghi', () => {
  const time = planChange({ booking: groupA(), group: [groupB()], service: service(), change: { ...slotA, start_time: '16:00', end_time: '17:00' } });
  assert.equal(time.scopeRequired, true);
  assert.equal(time.groupSize, 2);
  assert.equal(time.targets, undefined);

  const date = planChange({ booking: groupA(), group: [groupB()], service: service(), change: { ...slotA, booking_date: '2026-11-10' } });
  assert.equal(date.scopeRequired, true);
});

test('lịch thuộc nhóm chỉ đổi NV / giờ kết thúc, không gửi scope → không hỏi, chỉ lịch này', () => {
  for (const c of [{ employee_id: 'e9' }, { end_time: '15:30' }]) {
    const plan = planChange({ booking: groupA(), group: [groupB()], service: service(), change: { ...slotA, ...c } });
    assert.equal(plan.scopeRequired, undefined, JSON.stringify(c));
    assert.equal(only(plan).id, 'A');
  }
});

test('Cả nhóm + đổi giờ: mọi khách cùng giờ bắt đầu mới, mỗi người giữ thời lượng của mình', () => {
  const plan = planChange({ booking: groupA(), group: [groupB()], service: service(), scope: 'group', change: { ...slotA, start_time: '16:00', end_time: '17:00' } });
  const t = byId(plan);
  assert.deepEqual(Object.keys(t).sort(), ['A', 'B']);
  assert.equal(t.A.set.start_time, '16:00');
  assert.equal(t.A.set.end_time, '17:00');
  assert.equal(t.B.set.start_time, '16:00');
  assert.equal(t.B.set.end_time, '17:30');
  assert.equal(t.B.placementChanged, true);
});

test('Cả nhóm + chỉ đổi ngày: mọi khách sang ngày mới, mỗi người giữ giờ bắt đầu của mình', () => {
  const t = byId(planChange({ booking: groupA(), group: [groupB()], service: service(), scope: 'group', change: { ...slotA, booking_date: '2026-11-10' } }));
  assert.equal(t.A.set.booking_date, '2026-11-10');
  assert.equal(t.B.set.booking_date, '2026-11-10');
  assert.equal(t.B.set.start_time.slice(0, 5), '14:30');
  assert.equal(t.B.set.end_time.slice(0, 5), '16:00');
});

test('khách đã hủy trong nhóm không bị dời và không tính vào số khách', () => {
  const cancelled = booking({ id: 'C', group_booking_id: 'g1', status: 'cancelled', start_time: '14:00:00', end_time: '15:00:00' });
  const ask = planChange({ booking: groupA(), group: [groupB(), cancelled], service: service(), change: { ...slotA, start_time: '16:00', end_time: '17:00' } });
  assert.equal(ask.groupSize, 2);

  const moved = byId(planChange({ booking: groupA(), group: [groupB(), cancelled], service: service(), scope: 'group', change: { ...slotA, start_time: '16:00', end_time: '17:00' } }));
  assert.deepEqual(Object.keys(moved).sort(), ['A', 'B']);

  // Nhóm chỉ còn 1 khách chưa hủy → như lịch lẻ, không hỏi
  const alone = planChange({ booking: groupA(), group: [cancelled], service: service(), change: { ...slotA, start_time: '16:00', end_time: '17:00' } });
  assert.equal(alone.scopeRequired, undefined);
});

test('kéo sang cột NV khác + đổi giờ, Cả nhóm → NV mới chỉ cho khách này, khách khác giữ NV của mình', () => {
  const t = byId(planChange({ booking: groupA(), group: [groupB()], service: service(), scope: 'group', change: { ...slotA, employee_id: 'e9', start_time: '16:00', end_time: '17:00' } }));
  assert.equal(t.A.set.employee_id, 'e9');
  assert.equal('employee_id' in t.B.set, false, 'không ghi đè NV của khách B');
});

test('Chỉ khách này → chỉ lịch này dời, khách khác giữ nguyên', () => {
  const plan = planChange({ booking: groupA(), group: [groupB()], service: service(), scope: 'booking', change: { ...slotA, start_time: '16:00', end_time: '17:00' } });
  assert.equal(only(plan).id, 'A');
  assert.equal(only(plan).set.start_time, '16:00');
});

test('Cả nhóm làm lịch của khách khác vượt qua nửa đêm → từ chối, không có kế hoạch ghi', () => {
  // A 60 phút dời sang 22:45 → A kết thúc 23:45, B (90 phút) sẽ kết thúc 00:15 hôm sau
  const plan = planChange({ booking: groupA(), group: [groupB()], service: service(), scope: 'group', change: { ...slotA, start_time: '22:45', end_time: '23:45' } });
  assert.ok(plan.refused, 'phải từ chối');
  assert.equal(plan.targets, undefined);
});


// --- Check-in (#14): một khách hoặc cả nhóm ---
const { planCheckIn } = require('./bookingChange');
// Dòng check-in đọc kèm thời lượng dịch vụ: A 60 phút, B 90 phút
const arriving = (o = {}) => ({ ...groupA(), services: { duration_minutes: 60 }, ...o });
const friend = (o = {}) => ({ ...groupB(), services: { duration_minutes: 90 }, ...o });
const checkInTargets = (plan) => Object.fromEntries(plan.targets.map(t => [t.id, t]));

test('check-in lịch thuộc nhóm mà không gửi scope → hỏi (scopeRequired + số khách), không có kế hoạch ghi', () => {
  const plan = planCheckIn({ booking: arriving(), group: [friend()], start: '17:05' });
  assert.equal(plan.scopeRequired, true);
  assert.equal(plan.groupSize, 2);
  assert.equal(plan.targets, undefined);
});

test('check-in Chỉ khách này → chỉ khách này bắt đầu từ "bây giờ", khách khác không có trong kế hoạch', () => {
  const plan = planCheckIn({ booking: arriving(), group: [friend()], scope: 'booking', start: '17:05' });
  assert.deepEqual(plan.targets, [{ id: 'A', start: '17:05', end: '18:05' }]);
});

test('check-in Cả nhóm → mọi khách chưa hủy bắt đầu từ "bây giờ", mỗi người giữ thời lượng dịch vụ của mình', () => {
  const cancelled = friend({ id: 'C', status: 'cancelled' });
  const t = checkInTargets(planCheckIn({ booking: arriving(), group: [friend(), cancelled], scope: 'group', start: '17:05' }));
  assert.deepEqual(Object.keys(t).sort(), ['A', 'B']);
  assert.deepEqual(t.A, { id: 'A', start: '17:05', end: '18:05' });
  assert.deepEqual(t.B, { id: 'B', start: '17:05', end: '18:35' });
});

test('check-in lịch lẻ, hoặc nhóm mà khách khác đã hủy hết → không hỏi, chỉ lịch này', () => {
  const solo = planCheckIn({ booking: arriving({ group_booking_id: null }), start: '17:05' });
  assert.deepEqual(solo.targets.map(t => t.id), ['A']);
  const alone = planCheckIn({ booking: arriving(), group: [friend({ status: 'cancelled' })], start: '17:05' });
  assert.deepEqual(alone.targets.map(t => t.id), ['A']);
});

test('check-in: dịch vụ không có thời lượng → 60 phút', () => {
  const plan = planCheckIn({ booking: arriving({ services: null }), start: '17:05' });
  assert.equal(plan.targets[0].end, '18:05');
});

// --- #52: check-in từ Home kèm dịch vụ / nhân viên vừa chọn, ghi cùng lần với giờ ---
const checkInCatalog = [
  { id: 'hold', name: 'Giữ chỗ', duration_minutes: 75, price: 0 },
  { id: 'sv1', name: 'Gội dưỡng sinh', duration_minutes: 60, price: 300000 },
  { id: 'sv2', name: 'Massage cổ vai', duration_minutes: 15, price: 150000 }
];
const holdOnly = (o = {}) => arriving({ service_id: 'hold', employee_id: null, services: { duration_minutes: 75 },
  booking_services: [{ position: 0, service_id: 'hold', price: 0, duration_minutes: 75 }], ...o });

test('#52 check-in kèm dịch vụ + nhân viên → khách này đổi danh sách, NV, giờ kết thúc theo tổng mới', () => {
  const plan = planCheckIn({ booking: holdOnly(), scope: 'booking', start: '17:05',
    serviceIds: ['sv1', 'sv2'], employeeId: 'e7', catalog: checkInCatalog });
  assert.equal(plan.targets.length, 1);
  const t = plan.targets[0];
  assert.equal(t.start, '17:05');
  assert.equal(t.end, '18:20', '60 + 15 phút');
  assert.equal(t.set.employee_id, 'e7');
  assert.equal(t.set.service_id, 'sv1', 'service_id = dịch vụ đầu tiên');
  assert.equal(t.set.total_price, 450000);
  assert.deepEqual(t.set.services.map(r => r.service_id), ['sv1', 'sv2'], '"Giữ chỗ" bị bỏ');
});

test('#52 chỉ chọn nhân viên → giữ danh sách + thời lượng cũ, không ghi lại dịch vụ', () => {
  const t = planCheckIn({ booking: arriving({ employee_id: null }), start: '17:05', employeeId: 'e7' }).targets[0];
  assert.equal(t.end, '18:05');
  assert.deepEqual(t.set, { employee_id: 'e7' });
});

test('#52 Cả nhóm + chọn dịch vụ / NV → chỉ áp cho khách được chạm; khách khác check-in như đang có', () => {
  const t = checkInTargets(planCheckIn({ booking: holdOnly(), group: [friend()], scope: 'group', start: '17:05',
    serviceIds: ['sv1'], employeeId: 'e7', catalog: checkInCatalog }));
  assert.equal(t.A.end, '18:05');
  assert.equal(t.A.set.employee_id, 'e7');
  assert.deepEqual(t.B, { id: 'B', start: '17:05', end: '18:35' }, 'khách B không bị đổi dịch vụ / NV');
});

test('#52 dịch vụ lạ / danh sách rỗng → từ chối, không có kế hoạch ghi', () => {
  for (const serviceIds of [['nope'], []]) {
    const plan = planCheckIn({ booking: holdOnly(), start: '17:05', serviceIds, catalog: checkInCatalog });
    assert.ok(plan.refused, JSON.stringify(serviceIds));
    assert.equal(plan.targets, undefined);
  }
});

// --- #12: các field áp cho cả nhóm khác (dịch vụ, chi nhánh, ghi chú, ghi chú nội bộ, khách đặt) ---
test('lịch thuộc nhóm đổi dịch vụ / chi nhánh / ghi chú / ghi chú nội bộ / khách đặt mà không gửi scope → hỏi', () => {
  const cases = [
    { service_id: 's2' }, { branch_id: 'br2' }, { notes: 'Mới' }, { internal_note: 'Nội bộ mới' },
    { customer_id: 'c2' }, { customer_id: null, temporary_name: 'Chị Lan' },
    { customer_update: { name: 'Mia Nguyễn', phone: '0900000000' } }
  ];
  for (const c of cases) {
    const plan = planChange({ booking: groupA(), group: [groupB()], service: service(), change: { ...slotA, ...c } });
    assert.equal(plan.scopeRequired, true, JSON.stringify(c));
    assert.equal(plan.groupSize, 2);
  }
});

test('dashboard gửi lại giá trị cũ (ghi chú trống "" thay cho null…) hoặc chỉ đổi NV → không hỏi', () => {
  const walkIn = groupA({ customer_id: null, temporary_name: 'Chị Mia', notes: null, internal_note: null });
  const resent = { ...slotA, notes: '', internal_note: '', customer_id: null, temporary_name: 'Chị Mia' };
  for (const c of [{}, { employee_id: 'e9' }]) {
    const plan = planChange({ booking: walkIn, group: [groupB()], service: service(), change: { ...resent, ...c } });
    assert.equal(plan.scopeRequired, undefined, JSON.stringify(c));
    assert.equal(only(plan).id, 'A');
  }
});

test('Cả nhóm + đổi ghi chú / ghi chú nội bộ → ghi đè đúng nội dung mới cho mọi khách chưa hủy, không đổi vị trí', () => {
  const cancelled = booking({ id: 'C', group_booking_id: 'g1', status: 'cancelled' });
  const t = byId(planChange({
    booking: groupA(), group: [groupB({ notes: 'Ghi chú riêng của B' }), cancelled], service: service(), scope: 'group',
    change: { ...slotA, notes: 'Cả nhóm dị ứng tinh dầu', internal_note: 'Khách quen' }
  }));
  assert.deepEqual(Object.keys(t).sort(), ['A', 'B']);
  for (const id of ['A', 'B']) {
    assert.equal(t[id].set.notes, 'Cả nhóm dị ứng tinh dầu', id);
    assert.equal(t[id].set.internal_note, 'Khách quen', id);
    assert.equal(t[id].placementChanged, false, id);
  }
  assert.equal('start_time' in t.B.set, false, 'không đụng giờ của B');
});

test('Chỉ khách này + đổi ghi chú → chỉ lịch này', () => {
  const plan = planChange({ booking: groupA(), group: [groupB()], service: service(), scope: 'booking', change: { ...slotA, notes: 'Chỉ A' } });
  assert.equal(only(plan).set.notes, 'Chỉ A');
});

test('Cả nhóm + đổi dịch vụ → mọi khách dịch vụ mới + giá mới, giờ kết thúc = giờ bắt đầu của từng người + thời lượng mới', () => {
  const s2 = service({ id: 's2', duration_minutes: 120, price: 500000 });
  const t = byId(planChange({ booking: groupA(), group: [groupB()], service: s2, scope: 'group', change: { ...slotA, service_id: 's2', end_time: '16:00' } }));
  assert.equal(t.B.set.service_id, 's2');
  assert.equal(t.B.set.total_price, 500000);
  assert.equal('start_time' in t.B.set, false, 'B giữ giờ bắt đầu 14:30');
  assert.equal(t.B.set.end_time, '16:30');
  assert.equal(t.B.placementChanged, true, 'dài hơn → qua booking engine');
});

test('Cả nhóm + đổi dịch vụ + giờ → cùng giờ bắt đầu mới, kết thúc theo thời lượng dịch vụ mới', () => {
  const s2 = service({ id: 's2', duration_minutes: 120, price: 500000 });
  const t = byId(planChange({ booking: groupA(), group: [groupB()], service: s2, scope: 'group', change: { ...slotA, service_id: 's2', start_time: '16:00', end_time: '18:00' } }));
  assert.equal(t.B.set.start_time, '16:00');
  assert.equal(t.B.set.end_time, '18:00');
});

test('Cả nhóm + đổi dịch vụ cùng thời lượng với lịch của khách khác → khách đó không đổi vị trí', () => {
  // B đang 14:30–16:00 (90 phút); dịch vụ mới 90 phút
  const s2 = service({ id: 's2', duration_minutes: 90 });
  const t = byId(planChange({ booking: groupA(), group: [groupB()], service: s2, scope: 'group', change: { ...slotA, service_id: 's2', end_time: '15:30' } }));
  assert.equal(t.B.set.service_id, 's2');
  assert.equal(t.B.placementChanged, false);
});

test('Cả nhóm + đổi chi nhánh → mọi khách sang chi nhánh mới, đều qua booking engine (xếp lại NV + giường)', () => {
  const t = byId(planChange({ booking: groupA(), group: [groupB()], service: service(), scope: 'group', change: { ...slotA, branch_id: 'br2' } }));
  assert.equal(t.A.set.branch_id, 'br2');
  assert.equal(t.B.set.branch_id, 'br2');
  assert.equal(t.B.placementChanged, true);
  assert.equal('employee_id' in t.B.set, false, 'NV của B do booking engine quyết định');
});

// Khách đặt (Contact) của nhóm: hồ sơ khách c1 "Miss Mia", mọi khách trong nhóm cùng customer_id c1
const mia = { id: 'c1', name: 'Miss Mia', phone: '0901111111', email: null, habits: null };
const miaUpdate = (o = {}) => ({ name: 'Miss Mia', phone: '0901111111', email: '', habits: '', ...o });

test('Cả nhóm + đổi khách đặt → mọi khách cùng khách đặt mới; sửa hồ sơ khách đặt 1 lần', () => {
  const linked = byId(planChange({ booking: groupA(), group: [groupB({ customer_id: null, temporary_name: 'Tên riêng của B' })], service: service(), scope: 'group', change: { ...slotA, customer_id: 'c2', temporary_name: null } }));
  assert.equal(linked.B.set.customer_id, 'c2');
  assert.equal(linked.B.set.temporary_name, null, 'B về lại khách đặt chung');

  const plan = planChange({ booking: groupA(), customer: mia, group: [groupB()], service: service(), scope: 'group', change: { ...slotA, customer_update: miaUpdate({ phone: '0902222222' }) } });
  assert.deepEqual(plan.customerUpdate, { id: 'c1', data: { phone: '0902222222', email: '', habits: null } });
  // docs/booking-rules.md › Contact (24/10): chỉ sửa SĐT → không gắn lại khách, hồ sơ chung đã đủ
  assert.equal('customer_id' in byId(plan).B.set, false);
});

test('Chỉ khách này + đổi tên → khách này có tên riêng, vẫn gắn khách đặt, hồ sơ giữ nguyên (chủ 30/12)', () => {
  const plan = planChange({ booking: groupA(), customer: mia, group: [groupB()], service: service(), scope: 'booking', change: { ...slotA, customer_update: miaUpdate({ name: 'Chị Lan' }) } });
  const t = only(plan);
  assert.equal(t.set.customer_id, 'c1');
  assert.equal(t.set.temporary_name, 'Chị Lan');
  assert.equal(plan.customerUpdate, null, 'không sửa hồ sơ Miss Mia');
});

test('Chỉ khách này + đổi SĐT / email / thói quen của khách đặt chung → từ chối (là thông tin của cả nhóm)', () => {
  for (const o of [{ phone: '0902222222' }, { email: 'mia@x.vn' }, { habits: 'Thích nhẹ tay' }, { name: 'Chị Lan', phone: '0902222222' }]) {
    const plan = planChange({ booking: groupA(), customer: mia, group: [groupB()], service: service(), scope: 'booking', change: { ...slotA, customer_update: miaUpdate(o) } });
    assert.ok(plan.refused, JSON.stringify(o));
  }
});

test('lịch lẻ + app bản cũ đổi tên hồ sơ → chỉ là tên riêng của lịch (chủ 30/12)', () => {
  const plan = planChange({ booking: booking(), customer: mia, service: service(), change: { ...sameSlot, customer_update: miaUpdate({ name: 'Mia Nguyễn' }) } });
  assert.equal(plan.customerUpdate, null);
  assert.equal(only(plan).set.customer_id, 'c1');
  assert.equal(only(plan).set.temporary_name, 'Mia Nguyễn');
});

test('Cả nhóm chỉ đổi ghi chú → ghi chú nội bộ của khách khác giữ nguyên; chỉ đổi ghi chú nội bộ → ghi chú của khách khác giữ nguyên', () => {
  const a = groupA({ notes: 'Ghi chú A', internal_note: 'Cảnh báo spam A' });
  const b = groupB({ notes: 'Ghi chú riêng B', internal_note: 'Nội bộ B' });
  const notesOnly = byId(planChange({ booking: a, group: [b], service: service(), scope: 'group', change: { ...slotA, notes: 'Mới cho cả nhóm' } }));
  assert.equal(notesOnly.B.set.notes, 'Mới cho cả nhóm');
  assert.equal('internal_note' in notesOnly.B.set, false, 'không chép ghi chú nội bộ của A sang B');

  const internalOnly = byId(planChange({ booking: a, group: [b], service: service(), scope: 'group', change: { ...slotA, notes: 'Ghi chú A', internal_note: null } }));
  assert.equal(internalOnly.B.set.internal_note, null);
  assert.equal('notes' in internalOnly.B.set, false, 'không chép ghi chú của A sang B');
});

test('Cả nhóm chỉ sửa SĐT / email / thói quen của khách đặt → sửa hồ sơ, khách có tên riêng giữ tên riêng', () => {
  const lan = groupB({ customer_id: null, temporary_name: 'Chị Lan' });
  const plan = planChange({ booking: groupA(), customer: mia, group: [lan], service: service(), scope: 'group', change: { ...slotA, customer_update: miaUpdate({ phone: '0902222222' }) } });
  assert.equal(plan.customerUpdate.data.phone, '0902222222');
  const b = byId(plan).B;
  assert.equal('customer_id' in b.set, false, 'Chị Lan không bị gắn lại vào khách đặt');
  assert.equal('temporary_name' in b.set, false);
});

test('Cả nhóm đổi tên khách đặt → mọi khách gắn lại khách đặt và mang tên mới, kể cả khách có tên riêng; hồ sơ giữ nguyên (chủ 30/12)', () => {
  const lan = groupB({ customer_id: null, temporary_name: 'Chị Lan' });
  const plan = planChange({ booking: groupA(), customer: mia, group: [lan], service: service(), scope: 'group', change: { ...slotA, customer_update: miaUpdate({ name: 'Mia Nguyễn' }) } });
  assert.equal(plan.customerUpdate, null);
  assert.equal(byId(plan).B.set.customer_id, 'c1');
  assert.equal(byId(plan).B.set.temporary_name, 'Mia Nguyễn');
  assert.equal(byId(plan).A.set.temporary_name, 'Mia Nguyễn');
});

// --- Trạng thái + hủy (#13): hủy = status cancelled, đổi trạng thái theo "Cả nhóm / Chỉ khách này" ---
const idsOf = (plan) => plan.targets.map(t => t.id).sort();

test('lịch lẻ đổi trạng thái → chỉ lịch này, không hỏi phạm vi', () => {
  const plan = planStatusChange({ booking: booking(), status: 'cancelled' });
  assert.deepEqual(idsOf(plan), ['bk1']);
  assert.deepEqual(plan.targets[0].set, { status: 'cancelled' });
});

test('lịch thuộc nhóm đổi trạng thái mà không gửi scope → hỏi (scopeRequired + số khách chưa hủy), không có kế hoạch ghi', () => {
  const cancelled = booking({ id: 'C', group_booking_id: 'g1', status: 'cancelled' });
  const plan = planStatusChange({ booking: groupA(), group: [groupB(), cancelled], status: 'cancelled' });
  assert.equal(plan.scopeRequired, true);
  assert.equal(plan.groupSize, 2);
  assert.equal(plan.targets, undefined);
});

test('Cả nhóm đổi trạng thái → mọi khách chưa hủy, khách đã hủy bỏ qua; Chỉ khách này → chỉ lịch này', () => {
  const cancelled = booking({ id: 'C', group_booking_id: 'g1', status: 'cancelled' });
  const group = planStatusChange({ booking: groupA(), group: [groupB(), cancelled], status: 'completed', scope: 'group' });
  assert.deepEqual(idsOf(group), ['A', 'B']);
  assert.ok(group.targets.every(t => t.set.status === 'completed'));

  const one = planStatusChange({ booking: groupA(), group: [groupB(), cancelled], status: 'completed', scope: 'booking' });
  assert.deepEqual(idsOf(one), ['A']);
});

test('hủy Cả nhóm bỏ qua khách đã đến / đã hoàn thành; nếu chỉ còn họ thì không hỏi phạm vi', () => {
  const arrived = booking({ id: 'C', group_booking_id: 'g1', status: 'arrived' });
  const done = booking({ id: 'D', group_booking_id: 'g1', status: 'completed' });
  const plan = planStatusChange({ booking: groupA(), group: [groupB(), arrived, done], status: 'cancelled', scope: 'group' });
  assert.deepEqual(idsOf(plan), ['A', 'B']);

  const ask = planStatusChange({ booking: groupA(), group: [groupB(), arrived, done], status: 'cancelled' });
  assert.equal(ask.groupSize, 2);

  const alone = planStatusChange({ booking: groupA(), group: [arrived, done, booking({ id: 'E', group_booking_id: 'g1', status: 'cancelled' })], status: 'cancelled' });
  assert.deepEqual(idsOf(alone), ['A'], 'không còn ai để hủy cùng → như lịch lẻ');
});

test('rời trạng thái đã hủy (khôi phục / bấm nhầm hủy) → phải xếp lại vị trí; hỏi phạm vi nếu khách khác cũng đã hủy, Cả nhóm = mọi khách đã hủy', () => {
  const cancelledA = groupA({ status: 'cancelled' });
  const cancelledB = groupB({ status: 'cancelled' });
  const stillOn = booking({ id: 'C', group_booking_id: 'g1', status: 'confirmed' });

  const ask = planStatusChange({ booking: cancelledA, group: [cancelledB, stillOn], status: 'confirmed' });
  assert.equal(ask.scopeRequired, true);
  assert.equal(ask.groupSize, 2);

  const all = planStatusChange({ booking: cancelledA, group: [cancelledB, stillOn], status: 'completed', scope: 'group' });
  assert.deepEqual(idsOf(all), ['A', 'B']);
  assert.ok(all.targets.every(t => t.placementChanged === true && t.set.status === 'completed'));

  const one = planStatusChange({ booking: cancelledA, group: [cancelledB], status: 'pending', scope: 'booking' });
  assert.deepEqual(idsOf(one), ['A']);
  assert.equal(one.targets[0].placementChanged, true);

  // Không rời trạng thái hủy → không đổi vị trí
  const cancel = planStatusChange({ booking: booking(), status: 'cancelled' });
  assert.equal(cancel.targets[0].placementChanged, false);
});

test('đổi sang đúng trạng thái đang có → từ chối, không có kế hoạch ghi', () => {
  const plan = planStatusChange({ booking: booking({ status: 'cancelled' }), status: 'cancelled' });
  assert.ok(plan.refused);
  assert.equal(plan.targets, undefined);
});

test('Cả nhóm bỏ qua khách đã ở đúng trạng thái đích (không ghi lại, không xoay tour lần nữa)', () => {
  const done = booking({ id: 'C', group_booking_id: 'g1', status: 'completed' });
  const plan = planStatusChange({ booking: groupA(), group: [groupB(), done], status: 'completed', scope: 'group' });
  assert.deepEqual(idsOf(plan), ['A', 'B']);

  const ask = planStatusChange({ booking: groupA(), group: [done], status: 'completed' });
  assert.equal(ask.scopeRequired, undefined, 'khách còn lại đã hoàn thành → không cần hỏi');
});

test('hủy Cả nhóm bắt đầu từ khách đã đến / đã xong → bỏ qua cả khách đó (báo trong skippedIds); không còn ai để hủy → từ chối', () => {
  const plan = planStatusChange({ booking: groupA({ status: 'arrived' }), group: [groupB()], status: 'cancelled', scope: 'group' });
  assert.deepEqual(idsOf(plan), ['B']);
  assert.deepEqual(plan.skippedIds, ['A']);

  const nothing = planStatusChange({ booking: booking({ status: 'completed' }), status: 'cancelled', scope: 'group' });
  assert.ok(nothing.refused, 'không còn ai để hủy');
  assert.equal(nothing.targets, undefined);

  // Chỉ khách này vẫn hủy được khách đã đến
  const one = planStatusChange({ booking: groupA({ status: 'arrived' }), group: [groupB()], status: 'cancelled', scope: 'booking' });
  assert.deepEqual(idsOf(one), ['A']);
});

// --- Hoàn tác (#16): khôi phục trạng thái trước thao tác của AI, đổi vị trí thì qua booking engine ---
const { planRestore } = require('./bookingChange');

test('hoàn tác lịch đã dời giờ + đổi NV → về đúng giờ + NV cũ qua booking engine, giữ giường cũ nếu trống, không hỏi giờ nhận khách', () => {
  const snapshot = booking();
  const current = booking({ start_time: '17:00:00', end_time: '18:00:00', employee_id: 'e2', bed_id: 'bed2' });
  const plan = planRestore([{ current, snapshot }]);
  assert.equal(only(plan).placementChanged, true);
  assert.deepEqual(only(plan).set, { employee_id: 'e1', bed_id: 'bed1', start_time: '15:00:00', end_time: '16:00:00' });
  assert.deepEqual(plan.batches, [{
    branchId: 'br1', date: '2026-11-09',
    items: [{ ref: 'bk1', start: '15:00:00', end: '16:00:00', employeeId: 'e1', bedId: 'bed1', name: null, skipStartLimit: true }]
  }]);
});

test('hoàn tác hủy (cancelled → confirmed) → lịch chiếm lại chỗ cũ, qua booking engine', () => {
  const plan = planRestore([{ current: booking({ status: 'cancelled' }), snapshot: booking() }]);
  assert.deepEqual(only(plan).set, { status: 'confirmed' });
  assert.equal(only(plan).placementChanged, true);
  assert.equal(plan.batches[0].items[0].employeeId, 'e1');
});

test('hoàn tác chỉ ghi chú / dịch vụ / về trạng thái hủy → ghi thẳng, không qua booking engine', () => {
  const notes = planRestore([{ current: booking({ notes: 'Mới', service_id: 's2', total_price: 1 }), snapshot: booking() }]);
  assert.deepEqual(only(notes).set, { service_id: 's1', total_price: 300000, notes: 'Ghi chú cũ' });
  assert.equal(only(notes).placementChanged, false);
  assert.deepEqual(notes.batches, []);

  // Về trạng thái hủy thì giải phóng chỗ, kể cả khi giờ cũng đổi
  const cancel = planRestore([{ current: booking({ start_time: '17:00:00' }), snapshot: booking({ status: 'cancelled' }) }]);
  assert.equal(only(cancel).placementChanged, false);
  assert.deepEqual(only(cancel).set, { start_time: '15:00:00', status: 'cancelled' });
});

test('hoàn tác nhóm ở nhiều chi nhánh / ngày → 1 lệnh booking engine cho mỗi (chi nhánh, ngày)', () => {
  const plan = planRestore([
    { current: booking({ id: 'A', start_time: '17:00:00' }), snapshot: booking({ id: 'A' }) },
    { current: booking({ id: 'B', booking_date: '2026-11-10' }), snapshot: booking({ id: 'B' }) },
    { current: booking({ id: 'C', branch_id: 'br2' }), snapshot: booking({ id: 'C', branch_id: 'br3' }) }
  ]);
  assert.deepEqual(plan.batches.map(b => [b.branchId, b.date, b.items.map(it => it.ref)]), [
    ['br1', '2026-11-09', ['A', 'B']],
    ['br3', '2026-11-09', ['C']]
  ]);
});

test('hoàn tác bỏ qua trạng thái lạ và field ngoài danh sách khôi phục', () => {
  const plan = planRestore([{ current: booking(), snapshot: booking({ status: 'deleted', bed_id: 'bed1', created_at: 'x', hold_expires_at: 'y' }) }]);
  assert.deepEqual(only(plan).set, {});
  assert.equal(only(plan).placementChanged, false);
});

// --- AI dồn lịch của 1 NV (#16) — docs/booking-rules.md › "Booking rules" (AI reassign) ---
const { planReassign } = require('./bookingChange');

test('dồn lịch: chỉ lịch chưa bắt đầu (pending / confirmed, kể cả giữ chỗ); NV nhận nếu rảnh, không thì tự xếp theo tour, trừ NV nghỉ; giữ giờ bắt đầu', () => {
  const plan = planReassign({
    bookings: [
      booking({ id: 'done', status: 'completed', start_time: '09:00:00', end_time: '10:00:00' }),
      booking({ id: 'now', status: 'arrived', start_time: '12:30:00', end_time: '14:00:00' }),
      booking({ id: 'next', status: 'confirmed' }),
      booking({ id: 'hold', status: 'pending', start_time: '16:30:00', end_time: '17:30:00', internal_note: 'GIỮ CHỖ TẠM THỜI' }),
      booking({ id: 'gone', status: 'cancelled' })
    ],
    fromEmployeeId: 'e1',
    toEmployeeId: 'e2'
  });
  assert.deepEqual(plan.map(p => p.ref), ['next', 'hold']);
  assert.deepEqual(plan[0], {
    ref: 'next', branchId: 'br1', date: '2026-11-09', start: '15:00:00', end: '16:00:00',
    employeeId: 'e2', autoEmployee: true, fallbackAuto: true, excludeEmployeeIds: ['e1'], bedId: 'bed1', skipStartLimit: true
  });

  const auto = planReassign({ bookings: [booking()], fromEmployeeId: 'e1' });
  assert.equal(auto[0].employeeId, null, 'không chỉ định người nhận → tự xếp');
});

test('hoàn tác: booking engine chỉ bỏ qua lịch đang được xếp lại hoặc về trạng thái hủy; khách không đổi vị trí vẫn giữ giường của mình', () => {
  const plan = planRestore([
    { current: booking({ id: 'A', start_time: '17:00:00', end_time: '18:00:00' }), snapshot: booking({ id: 'A' }) },
    { current: booking({ id: 'B', notes: 'Mới', bed_id: 'bed2' }), snapshot: booking({ id: 'B', bed_id: 'bed2' }) },
    { current: booking({ id: 'C', bed_id: 'bed3' }), snapshot: booking({ id: 'C', bed_id: 'bed3', status: 'cancelled' }) }
  ]);
  assert.deepEqual(plan.excludeIds, ['A', 'C']);
});

// --- #37: lịch nhiều dịch vụ — thời lượng = tổng danh sách (spec #36) ---
const { planCheckIn: planCheckIn37, writeSet } = require('./bookingChange');
// Lịch 15:00–16:15: Gội dưỡng sinh 60 phút + Massage cổ vai 15 phút
const twoServices = [
  { position: 0, service_id: 's1', price: 300000, duration_minutes: 60 },
  { position: 1, service_id: 's2', price: 150000, duration_minutes: 15 }
];
const multi = (o = {}) => booking({ end_time: '16:15:00', total_price: 450000, booking_services: twoServices, ...o });

test('#37 dời lịch 2 dịch vụ (không gửi end_time) → giữ tổng thời lượng 75 phút và tổng giá', () => {
  const t = only(planChange({ booking: multi(), service: service(), change: { start_time: '17:00' } }));
  assert.equal(t.set.end_time, '18:15');
  assert.equal(t.set.total_price, 450000);
});

test('#37 chỉ sửa ghi chú lịch 2 dịch vụ → không cắt ngắn lịch, không đổi vị trí', () => {
  const t = only(planChange({ booking: multi(), service: service(), change: { start_time: '15:00', notes: 'Mới' } }));
  assert.equal(t.set.end_time, '16:15');
  assert.equal(t.placementChanged, false);
});

test('#37 đổi sang 1 dịch vụ khác (kiểu cũ) → thời lượng và giá của dịch vụ mới', () => {
  const s3 = service({ id: 's3', duration_minutes: 90, price: 500000 });
  const t = only(planChange({ booking: multi(), service: s3, change: { start_time: '15:00', service_id: 's3' } }));
  assert.equal(t.set.end_time, '16:30');
  assert.equal(t.set.total_price, 500000);
});

test('#37 check-in lịch 2 dịch vụ → bắt đầu từ "bây giờ", giữ tổng 75 phút', () => {
  const plan = planCheckIn37({ booking: multi({ services: { duration_minutes: 60 } }), start: '17:05' });
  assert.deepEqual(plan.targets, [{ id: 'bk1', start: '17:05', end: '18:20' }]);
});

test('#37 hoàn tác: danh sách dịch vụ khác lúc trước → ghi lại đúng danh sách cũ, theo thứ tự', () => {
  const current = booking({ booking_services: [{ position: 0, service_id: 's1', price: 300000, duration_minutes: 60 }] });
  const plan = planRestore([{ current, snapshot: multi({ end_time: '16:00:00', total_price: 300000 }) }]);
  assert.deepEqual(only(plan).services, [
    { service_id: 's1', price: 300000, duration_minutes: 60 },
    { service_id: 's2', price: 150000, duration_minutes: 15 }
  ]);
  // Danh sách như cũ, hoặc snapshot cũ chưa có danh sách → không ghi lại
  assert.equal(only(planRestore([{ current: multi(), snapshot: multi() }])).services, undefined);
  assert.equal(only(planRestore([{ current: multi(), snapshot: booking() }])).services, undefined);
});

test('#37 writeSet: dịch vụ không đổi thì không gửi service_id (DB sẽ thay danh sách bằng 1 dịch vụ)', () => {
  assert.deepEqual(writeSet({ service_id: 's1' }, { service_id: 's1', notes: 'x' }), { notes: 'x' });
  assert.deepEqual(writeSet({ service_id: 's1' }, { service_id: 's3', notes: 'x' }), { service_id: 's3', notes: 'x' });
  assert.deepEqual(writeSet({ service_id: 's1' }, { notes: 'x' }), { notes: 'x' });
});

// --- #38: nhân viên đổi danh sách dịch vụ của 1 lịch (service_ids, có thứ tự) ---
// Thực đơn: s1 Gội 60' 300k, s2 Massage cổ vai 15' 150k, s3 Tẩy tế bào chết 30' 200k, hold "Giữ chỗ" 60' 0đ
const menu = [
  { id: 's1', name: 'Gội dưỡng sinh', duration_minutes: 60, price: 300000 },
  { id: 's2', name: 'Massage cổ vai', duration_minutes: 15, price: 150000 },
  { id: 's3', name: 'Tẩy tế bào chết', duration_minutes: 30, price: 200000 },
  { id: 'hold', name: 'Giữ chỗ', duration_minutes: 60, price: 0 }
];
const oneService = () => booking({ booking_services: [{ position: 0, service_id: 's1', price: 300000, duration_minutes: 60 }] });
const listPlan = (b, change, extra = {}) => planChange({ booking: b, service: service(), catalog: menu, change: { start_time: '15:00', ...change }, ...extra });

test('#38 thêm dịch vụ thứ 2 → danh sách theo thứ tự, giờ kết thúc = tổng thời lượng, giá = tổng, phải qua booking engine', () => {
  const t = only(listPlan(oneService(), { service_ids: ['s1', 's3'] }));
  assert.deepEqual(t.set.services, [
    { service_id: 's1', price: 300000, duration_minutes: 60 },
    { service_id: 's3', price: 200000, duration_minutes: 30 }
  ]);
  assert.equal(t.set.service_id, 's1');
  assert.equal(t.set.end_time, '16:30');
  assert.equal(t.set.total_price, 500000);
  assert.equal(t.placementChanged, true);
});

test('#38 đổi thứ tự → giữ đúng thứ tự staff chọn, dịch vụ đầu tiên là service_id', () => {
  const t = only(listPlan(multi(), { service_ids: ['s2', 's1'] }));
  assert.deepEqual(t.set.services.map(s => s.service_id), ['s2', 's1']);
  assert.equal(t.set.service_id, 's2');
  assert.equal(t.set.end_time, '16:15');
});

test('#38 dịch vụ đã có trên lịch giữ giá và thời lượng lúc chọn; dịch vụ mới lấy giá thực đơn', () => {
  // Lúc đặt, Gội 300k / 60'; nay thực đơn tăng lên 350k / 70'
  const newMenu = menu.map(s => (s.id === 's1' ? { ...s, price: 350000, duration_minutes: 70 } : s));
  const t = only(planChange({ booking: oneService(), service: service(), catalog: newMenu, change: { start_time: '15:00', service_ids: ['s1', 's2'] } }));
  assert.deepEqual(t.set.services, [
    { service_id: 's1', price: 300000, duration_minutes: 60 },
    { service_id: 's2', price: 150000, duration_minutes: 15 }
  ]);
  assert.equal(t.set.total_price, 450000);
});

test('#38 chọn dịch vụ thật → bỏ "Giữ chỗ"; chỉ có "Giữ chỗ" thì giữ nguyên', () => {
  const held = booking({ service_id: 'hold', total_price: 0, booking_services: [{ position: 0, service_id: 'hold', price: 0, duration_minutes: 60 }] });
  const t = only(listPlan(held, { service_ids: ['hold', 's3'] }));
  assert.deepEqual(t.set.services.map(s => s.service_id), ['s3']);
  assert.equal(t.set.service_id, 's3');
  assert.equal(t.set.end_time, '15:30');

  const kept = only(listPlan(held, { service_ids: ['hold'], notes: 'Mới' }));
  assert.equal(kept.set.services, undefined);
  assert.equal(kept.placementChanged, false);
});

test('#38 danh sách rỗng → từ chối, không lưu gì', () => {
  assert.deepEqual(listPlan(multi(), { service_ids: [] }), { refused: 'Lịch phải có ít nhất 1 dịch vụ' });
});

test('#38 danh sách như cũ (dashboard gửi lại khi chỉ sửa ghi chú) → không ghi lại danh sách, không đổi vị trí', () => {
  const t = only(listPlan(multi(), { service_ids: ['s1', 's2'], notes: 'Mới' }));
  assert.equal(t.set.services, undefined);
  assert.equal(t.set.end_time, '16:15');
  assert.equal(t.placementChanged, false);
});

test('#38 lịch thuộc nhóm: đổi danh sách mà không gửi phạm vi → hỏi "Cả nhóm / Chỉ khách này"', () => {
  const group = [booking({ id: 'bk2', group_booking_id: 'g1' })];
  const plan = listPlan(oneService(), { service_ids: ['s1', 's3'] }, { group });
  assert.deepEqual(plan, { scopeRequired: true, groupSize: 2 });
});

test('#38 lịch thuộc nhóm + "Chỉ khách này" → chỉ đổi khách này', () => {
  const group = [booking({ id: 'bk2', group_booking_id: 'g1' })];
  const t = only(listPlan(oneService(), { service_ids: ['s1', 's3'] }, { group, scope: 'booking' }));
  assert.equal(t.set.end_time, '16:30');
});

// Luật đổi (owner 1/12, docs/booking-rules.md › Groups): "Cả nhóm" với danh sách mới → mọi khách cùng danh sách
test('#42 "Cả nhóm" đổi sang nhiều dịch vụ → mọi khách cùng danh sách, mỗi người tính từ giờ bắt đầu của mình', () => {
  const guest = booking({ id: 'bk2', group_booking_id: 'g1', start_time: '15:30:00', end_time: '16:30:00',
    booking_services: [{ position: 0, service_id: 's1', price: 280000, duration_minutes: 60 }] });
  const plan = listPlan(oneService(), { service_ids: ['s1', 's3'] }, { group: [guest], scope: 'group' });
  assert.equal(plan.targets.length, 2);
  const other = plan.targets[1];
  assert.deepEqual(other.set.services, [
    { service_id: 's1', price: 280000, duration_minutes: 60 },
    { service_id: 's3', price: 200000, duration_minutes: 30 }
  ]);
  assert.equal(other.set.service_id, 's1');
  assert.equal(other.set.end_time, '17:00');
  assert.equal(other.set.total_price, 480000);
  assert.equal(other.placementChanged, true);
});

test('#42 "Cả nhóm" thêm dịch vụ → nối vào danh sách riêng của từng khách', () => {
  const guest = booking({ id: 'bk2', group_booking_id: 'g1', service_id: 's2', start_time: '15:00:00', end_time: '15:15:00',
    booking_services: [{ position: 0, service_id: 's2', price: 150000, duration_minutes: 15 }] });
  const plan = listPlan(oneService(), { service_ids: ['s1', 's3'], add_service_ids: ['s3'] }, { group: [guest], scope: 'group' });
  assert.deepEqual(plan.targets[0].set.services.map(r => r.service_id), ['s1', 's3']);
  const other = plan.targets[1];
  assert.deepEqual(other.set.services.map(r => r.service_id), ['s2', 's3']);
  assert.equal(other.set.service_id, 's2');
  assert.equal(other.set.end_time, '15:45');
  assert.equal(other.set.total_price, 350000);
});

test('#38 dịch vụ không có trong thực đơn → từ chối', () => {
  assert.match(listPlan(multi(), { service_ids: ['s1', 'nope'] }).refused, /Không tìm thấy dịch vụ/);
});

test('#38 danh sách đổi + dashboard gửi lại end_time cũ → giờ kết thúc tính theo danh sách mới', () => {
  const t = only(listPlan(oneService(), { service_ids: ['s1', 's2'], end_time: '16:00' }));
  assert.equal(t.set.end_time, '16:15');
});

test('#38 guardUpdate: danh sách dịch vụ đi cạnh set (booking_guard_write đọc "services" ngoài set), không nằm trong cột cần ghi', () => {
  const { guardUpdate } = require('./bookingChange');
  const rows = [{ service_id: 's1', price: 300000, duration_minutes: 60 }, { service_id: 's2', price: 150000, duration_minutes: 15 }];
  assert.deepEqual(
    guardUpdate('bk1', { service_id: 's1' }, { service_id: 's1', end_time: '16:15', services: rows }),
    { id: 'bk1', set: { end_time: '16:15' }, services: rows }
  );
  // Không đổi danh sách → không gửi "services"
  assert.deepEqual(guardUpdate('bk1', { service_id: 's1' }, { service_id: 's1', notes: 'x' }), { id: 'bk1', set: { notes: 'x' } });
});

// --- Tách khỏi nhóm (staff, owner 30/11): chỉ đổi liên kết nhóm, khách giữ mọi thứ khác ---
const { planLeaveGroup } = require('./bookingChange');
const member = (id, o = {}) => booking({ id, group_booking_id: 'grp', num_guests: 3, ...o });

test('Tách khỏi nhóm: khách rời nhóm thành lịch thường; nhóm còn ≥ 2 khách thì giữ nhóm, số khách giảm', () => {
  const plan = planLeaveGroup({ booking: member('a'), group: [member('b'), member('c')] });
  assert.deepEqual(plan.targets, [
    { id: 'a', set: { group_booking_id: null, num_guests: 1 } },
    { id: 'b', set: { num_guests: 2 } },
    { id: 'c', set: { num_guests: 2 } }
  ]);
  assert.equal(plan.dissolved, false);
});

test('Tách khỏi nhóm 2 khách: nhóm chỉ còn 1 khách → cả hai thành lịch thường', () => {
  const plan = planLeaveGroup({ booking: member('a', { num_guests: 2 }), group: [member('b', { num_guests: 2 })] });
  assert.deepEqual(plan.targets, [
    { id: 'a', set: { group_booking_id: null, num_guests: 1 } },
    { id: 'b', set: { group_booking_id: null, num_guests: 1 } }
  ]);
  assert.equal(plan.dissolved, true);
});

test('Tách khỏi nhóm: số khách nhóm còn lại không tính khách đã hủy; còn 1 khách chưa hủy → nhóm kết thúc', () => {
  const plan = planLeaveGroup({ booking: member('a'), group: [member('b'), member('c', { status: 'cancelled' })] });
  assert.equal(plan.dissolved, true);
  assert.deepEqual(plan.targets.map(t => t.set.group_booking_id), [null, null, null]);
});

test('Tách khỏi nhóm: chỉ ghi liên kết nhóm + số khách (tên, khách đặt, giờ, NV, giường, trạng thái giữ nguyên)', () => {
  const plan = planLeaveGroup({ booking: member('a', { temporary_name: 'Chị Lan' }), group: [member('b'), member('c')] });
  plan.targets.forEach(t => assert.deepEqual(Object.keys(t.set).sort(), t.id === 'a' ? ['group_booking_id', 'num_guests'] : ['num_guests']));
});

test('Tách khỏi nhóm: lịch không thuộc nhóm → từ chối', () => {
  assert.ok(planLeaveGroup({ booking: booking({ group_booking_id: null }), group: [] }).refused);
});

// #40 — nhân viên tạo lịch với nhiều dịch vụ: thời lượng + giá = tổng, giữ thứ tự, bỏ "Giữ chỗ"
const { planNewServices } = require('./bookingChange');
const createMenu = [
  { id: 'gc', name: 'Giữ chỗ', duration_minutes: 30, price: 0 },
  { id: 'a', name: 'Ý dễ chịu', duration_minutes: 60, price: 199000 },
  { id: 'b', name: 'Massage cổ vai gáy', duration_minutes: 45, price: 150000 }
];

test('tạo lịch 2 dịch vụ → dòng theo thứ tự, thời lượng và giá là tổng', () => {
  const p = planNewServices(['b', 'a'], createMenu);
  assert.deepEqual(p.rows.map(r => r.service_id), ['b', 'a']);
  assert.equal(p.duration, 105);
  assert.equal(p.price, 349000);
});

test('tạo lịch có "Giữ chỗ" kèm dịch vụ thật → bỏ "Giữ chỗ"; chỉ "Giữ chỗ" → giữ lại', () => {
  assert.deepEqual(planNewServices(['gc', 'a'], createMenu).rows.map(r => r.service_id), ['a']);
  assert.deepEqual(planNewServices(['gc'], createMenu).rows.map(r => r.service_id), ['gc']);
});

test('tạo lịch danh sách rỗng hoặc dịch vụ không có → từ chối', () => {
  assert.ok(planNewServices([], createMenu).refused);
  assert.ok(planNewServices(['zzz'], createMenu).refused);
});
