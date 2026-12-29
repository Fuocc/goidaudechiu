const { toHHMM, toMinutes } = require('./timeOfDay');
const { entryOf, serviceIdsOf, sameIds } = require('./seenBooking');
const { planCheckIn, WAITING } = require('./bookingChange');

// Giờ VN hiện tại làm tròn tới mốc 5 phút gần nhất (4:01/4:02 → 4:00, 4:03 → 4:05); không vượt quá 23:55
function roundedVnTime(now = new Date()) {
  const vnNow = new Date(now.getTime() + 7 * 60 * 60 * 1000 + now.getTimezoneOffset() * 60000);
  const totalMinutes = vnNow.getHours() * 60 + vnNow.getMinutes();
  return toHHMM(Math.min(Math.round(totalMinutes / 5) * 5, 23 * 60 + 55));
}

/**
 * Khách đã đến: start_time = giờ hiện tại (làm tròn 5 phút), tính lại end_time theo dịch vụ, status = arrived.
 * Lịch thuộc nhóm: scope 'group' check-in cả nhóm, 'booking' chỉ khách này; không gửi → SCOPE_REQUIRED.
 * Dùng chung cho AI (check_in_booking) và nút "Khách đến" trên dashboard.
 *
 * Chỉ khách đang chờ được check-in, kiểm tra lại ngay trong lần ghi (expect) → hai lần check-in cùng lúc không đặt lại giờ bắt đầu.
 * Đã tới rồi → thành công, không đổi gì. Lịch vừa đổi lúc đang ghi → đọc lại, thử thêm 1 lần theo đúng các luật trên.
 * So cả NV, chi nhánh, giờ: người khác vừa đổi thì lên kế hoạch lại theo lịch mới, không ghi đè và không chồng lịch NV mới.
 *
 * Riêng NGÀY đổi so với lúc nhân viên nhìn thấy → dừng, không ghi ai (chủ chốt 26/12: khách đang ở đây hôm nay), dù ngày mới còn trống
 * và dù đã bấm "Vẫn lưu".
 *
 * Giờ mới có thể chồng lên lịch kế tiếp của NV (khách đến trễ) hoặc trễ hơn Last booking time + Late arrival grace
 * → đi qua booking engine: vướng mắc mà chưa xác nhận → { blocked: true, conflicts }, chưa ghi gì.
 * Giường cũ bận → tự đổi giường trống.
 *
 * @param opts.source   'staff' | 'ai'
 * @param opts.scope    'booking' | 'group' | undefined
 * @param opts.override true / (conflicts) => boolean — đã xác nhận "Vẫn lưu"
 * @param opts.serviceIds  (#52, check-in từ Home) danh sách dịch vụ vừa chọn cho khách này — ghi cùng lần với giờ
 * @param opts.employeeId  (#52) nhân viên vừa chọn cho khách này; bận / ngoài ca → "Vẫn lưu?", không tự đổi người
 * @param opts.days        { [id lịch]: 'YYYY-MM-DD' } ngày của từng khách như người bấm đã thấy (không gửi → chỉ so từ lúc máy chủ đọc)
 * @param opts.base        các lịch như màn đang thấy (lib/seenBooking.js): dịch vụ / NV chọn kèm mà máy khác vừa đổi sang thứ khác → BOOKING_CHANGED
 * @returns { success: true, ... } | { success: true, already: true, snapshot: [] } | { scopeRequired: true, groupSize } | { blocked: true, conflicts, days } | { error, code? } | { invalid }
 *   code: NOT_WAITING (đã hoàn thành / đã hủy) | BOOKING_CHANGED (đổi liên tục, hoặc đã sang ngày khác; kèm days = ngày đã thấy); không có code = không tìm thấy lịch
 *   invalid = dịch vụ / NV chọn kèm không hợp lệ (400); khác với blocked.refused của booking engine (VD qua nửa đêm)
 */
async function checkInBooking(bookingId, broadcast = () => { }, opts = {}) {
  let seen; // các lịch như lần thử trước đã đọc
  let days = opts.days || {};
  for (let attempt = 1; attempt <= 2; attempt++) {
    const result = await tryCheckIn(bookingId, broadcast, { ...opts, days }, seen);
    if (!result.stale) return result;
    seen = result.seen;
    days = { ...result.days, ...days };
  }
  return { code: 'BOOKING_CHANGED', days, error: 'Lịch vừa thay đổi, chưa check-in ai. Xem lại rồi bấm nhé.' };
}

// Phần quyết định NV nào, giường nào, trùng với ai: lúc ghi phải còn đúng như lúc đọc
const PLACE = ['booking_date', 'employee_id', 'branch_id', 'start_time', 'end_time'];
const placeOf = (b) => Object.fromEntries(PLACE.map(k => [k, b[k] ?? null]));
const samePlace = (a, b) => PLACE.every(k => (a[k] ?? null) === (b[k] ?? null));

// Giá trị trong database có đúng là giá trị lần check-in này đã ghi không ("15:00" và "15:00:00" là một)
const isWritten = (row, key, value) => !(key in row) || (key.endsWith('_time')
  ? toMinutes(row[key]) === toMinutes(value)
  : String(row[key] ?? '') === String(value ?? ''));

/**
 * Dữ liệu hoàn tác: mỗi lịch chỉ gồm các ô lần check-in này đã ghi, với giá trị trước đó. Ghi chú, tên, giá… người khác vừa sửa
 * không nằm trong đó nên Hoàn tác không đụng tới. Một ô đã ghi mà đọc lại thấy khác = người khác vừa sửa tiếp → không cho hoàn tác.
 */
function undoSnapshot(before, wrote, updated) {
  const now = new Map(updated.map(b => [b.id, b]));
  const untouched = before.every(b => now.has(b.id) && Object.entries(wrote.get(b.id).set).every(([k, v]) => isWritten(now.get(b.id), k, v)));
  if (!untouched) return [];
  return before.map(b => {
    const { set, services } = wrote.get(b.id);
    const keys = [...Object.keys(set).filter(k => k in b), ...(services ? ['booking_services'] : [])];
    return { id: b.id, ...Object.fromEntries(keys.map(k => [k, b[k]])) };
  });
}

// Một lần thử; { stale: true, seen, days } = lịch đổi giữa lúc đọc và lúc ghi (hoặc đã sang ngày khác), chưa ghi gì
async function tryCheckIn(bookingId, broadcast, { source = 'staff', scope, override = false, serviceIds, employeeId, days, base }, seen) {
  if (scope !== undefined && scope !== 'booking' && scope !== 'group') throw new Error(`Scope không hợp lệ: ${scope}`);
  const supabase = require('../supabaseClient'); // require lười: test roundedVnTime không cần env Supabase
  const { placeBookings } = require('./bookingEngine');
  const newStartTime = roundedVnTime();

  const { data: booking, error: fetchError } = await supabase
    .from('bookings')
    .select('*, services(duration_minutes), booking_services(position, service_id, price, duration_minutes)')
    .eq('id', bookingId)
    .single();

  if (fetchError || !booking) return { error: 'Không tìm thấy lịch hẹn.' };

  let group = [];
  if (booking.group_booking_id) {
    const { data: members, error: grpErr } = await supabase
      .from('bookings')
      .select('*, services(duration_minutes), booking_services(position, service_id, price, duration_minutes)')
      .eq('group_booking_id', booking.group_booking_id)
      .neq('id', booking.id);
    if (grpErr) throw grpErr;
    group = members || [];
  }

  // Một khách sắp check-in đã sang ngày khác → không ghi ai
  const arriving = [booking, ...(scope === 'group' ? group : [])].filter(b => WAITING.includes(b.status));
  if (arriving.some(b => days[b.id] && days[b.id] !== b.booking_date)) return { stale: true };

  // Dịch vụ / NV chọn trên màn cũ không đè lên thứ máy khác vừa chọn cho khách này
  const shown = WAITING.includes(booking.status) && entryOf(base, booking.id);
  if (shown) {
    const list = serviceIdsOf(booking);
    if (serviceIds !== undefined && shown.service_ids && !sameIds(shown.service_ids, list) && !sameIds(serviceIds, list)) return { stale: true };
    if (employeeId && shown.employee_id !== undefined && (shown.employee_id || null) !== (booking.employee_id || null) && booking.employee_id !== employeeId) return { stale: true };
  }

  // #52: thực đơn của các dịch vụ vừa chọn (dịch vụ lạ → bước lên kế hoạch từ chối)
  let catalog = [];
  if (serviceIds !== undefined) {
    const ids = Array.isArray(serviceIds) ? [...new Set(serviceIds.filter(id => typeof id === 'string'))] : [];
    if (ids.length) {
      const { data: rows, error: catErr } = await supabase.from('services').select('id, name, duration_minutes, price').in('id', ids);
      if (catErr) throw catErr;
      catalog = rows || [];
    }
  }
  if (employeeId) {
    const { data: emp } = await supabase.from('employees').select('id, branch_id, is_active').eq('id', employeeId).maybeSingle();
    if (!emp) return { invalid: 'Không tìm thấy nhân viên.' };
    if (!emp.is_active) return { invalid: 'Nhân viên này đã nghỉ.' };
    if (emp.branch_id !== booking.branch_id) return { invalid: 'Nhân viên được chọn không làm ở chi nhánh này.' };
  }

  const plan = planCheckIn({ booking, group, scope, start: newStartTime, serviceIds, employeeId, catalog });
  if (plan.scopeRequired) return { scopeRequired: true, groupSize: plan.groupSize };
  if (plan.notWaiting) return { code: 'NOT_WAITING', error: plan.notWaiting };
  if (plan.refused) return { invalid: plan.refused };
  if (plan.already) {
    // checked_in = số khách đã tới, để dashboard báo như một lần check-in thành công; snapshot rỗng → không có "Hoàn tác"
    const bookings = await readBookings(supabase, plan.already);
    return { success: true, already: true, checked_in: bookings.length, start_time: String(booking.start_time).slice(0, 5), bookings, snapshot: [],
      message: 'Khách đã check-in từ trước, giờ bắt đầu giữ nguyên.' };
  }

  const rowsById = new Map([booking, ...group].map(b => [b.id, b]));
  const bookingsToUpdate = plan.targets.map(t => rowsById.get(t.id));

  const targetDays = Object.fromEntries(bookingsToUpdate.map(b => [b.id, b.booking_date]));
  const moved = !!seen && bookingsToUpdate.some(b => seen.has(b.id) && !samePlace(seen.get(b.id), b));
  // NV chọn lúc check-in mà người khác vừa đổi NV sang người khác nữa → không đè, để nhân viên xem lại
  const before = seen?.get(booking.id);
  if (before && employeeId && booking.employee_id !== before.employee_id && booking.employee_id !== employeeId) return { stale: true };
  // "Vẫn lưu" đã bấm là cho vướng mắc của lịch cũ, không dùng cho lịch vừa đổi (token của AI tự so đúng vướng mắc)
  const staleYes = moved && override === true;

  const wrote = new Map(); // id → phần đã ghi, cho Hoàn tác
  const items = plan.targets.map(t => {
    const b = rowsById.get(t.id);
    const chosen = !!t.set && 'employee_id' in t.set;
    return {
      ref: t.id,
      start: t.start,
      end: t.end,
      employeeId: chosen ? t.set.employee_id : b.employee_id,
      employeePicked: chosen || !!b.employee_picked, // chọn (hoặc xác nhận) lúc check-in = nhân viên chọn
      bedId: b.bed_id,
      name: b.temporary_name,
      checkIn: true // giới hạn = Last booking time + Late arrival grace
    };
  });
  const ids = items.map(it => it.ref);

  const result = await placeBookings(supabase, {
    source,
    branchId: booking.branch_id,
    date: booking.booking_date,
    items,
    excludeIds: ids,
    override: staleYes ? false : override,
    expect: bookingsToUpdate.map(b => ({ id: b.id, statuses: WAITING, ...placeOf(b) })),
    build: (assignments) => ({
      updates: assignments.map(a => {
        const it = items.find(i => i.ref === a.ref);
        const { services, ...picked } = plan.targets.find(t => t.id === a.ref).set || {};
        const row = { id: a.ref, set: { ...picked, status: 'arrived', start_time: it.start, end_time: it.end, employee_picked: a.employee_picked, bed_id: a.bed_id } };
        // Danh sách dịch vụ mới đi cạnh set — booking_guard_write thay cả danh sách trong cùng transaction
        if (services) row.services = services;
        wrote.set(row.id, row);
        return row;
      })
    })
  });
  if (result.stale) return { stale: true, seen: rowsById, days: targetDays };
  if (!result.ok) {
    if (staleYes && !result.refused) return { stale: true };
    return { success: false, blocked: true, code: result.refused?.code || 'BOOKING_CONFLICT', conflicts: result.conflicts, refused: result.refused, days: targetDays };
  }

  const updated = await readBookings(supabase, ids);
  updated.forEach(b => broadcast('booking.updated', b));

  return {
    success: true,
    checked_in: updated.length,
    start_time: newStartTime,
    bookings: updated,
    snapshot: undoSnapshot(bookingsToUpdate, wrote, updated)
  };
}

async function readBookings(supabase, ids) {
  const { SERVICE_LIST_SELECT, withServiceList } = require('./serviceList');
  const { data, error } = await supabase
    .from('bookings')
    .select(`*, employees(name), services(name), branches(name), ${SERVICE_LIST_SELECT}`)
    .in('id', ids);
  if (error) throw error;
  return (data || []).map(withServiceList);
}

module.exports = { checkInBooking, roundedVnTime };
