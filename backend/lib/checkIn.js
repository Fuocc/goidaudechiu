const { toHHMM } = require('./timeOfDay');
const { planCheckIn } = require('./bookingChange');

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
 * Giờ mới có thể chồng lên lịch kế tiếp của NV (khách đến trễ) hoặc trễ hơn Last booking time + Late arrival grace
 * → đi qua booking engine: vướng mắc mà chưa xác nhận → { blocked: true, conflicts }, chưa ghi gì.
 * Giường cũ bận → tự đổi giường trống.
 *
 * @param opts.source   'staff' | 'ai'
 * @param opts.scope    'booking' | 'group' | undefined
 * @param opts.override true / (conflicts) => boolean — đã xác nhận "Vẫn lưu"
 * @param opts.serviceIds  (#52, check-in từ Home) danh sách dịch vụ vừa chọn cho khách này — ghi cùng lần với giờ
 * @param opts.employeeId  (#52) nhân viên vừa chọn cho khách này; bận / ngoài ca → "Vẫn lưu?", không tự đổi người
 * @returns { success: true, ... } | { scopeRequired: true, groupSize } | { blocked: true, conflicts } | { error } | { invalid }
 *   invalid = dịch vụ / NV chọn kèm không hợp lệ (400); khác với blocked.refused của booking engine (VD qua nửa đêm)
 */
async function checkInBooking(bookingId, broadcast = () => { }, { source = 'staff', scope, override = false, serviceIds, employeeId } = {}) {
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
  if (plan.refused) return { invalid: plan.refused };

  const rowsById = new Map([booking, ...group].map(b => [b.id, b]));
  const bookingsToUpdate = plan.targets.map(t => rowsById.get(t.id));

  // Snapshot trước khi check-in để có thể hoàn tác (khôi phục giờ + trạng thái cũ)
  const snapshot = bookingsToUpdate.map(({ services, ...row }) => row);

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
    override,
    build: (assignments) => ({
      updates: assignments.map(a => {
        const it = items.find(i => i.ref === a.ref);
        const { services, ...picked } = plan.targets.find(t => t.id === a.ref).set || {};
        const row = { id: a.ref, set: { ...picked, status: 'arrived', start_time: it.start, end_time: it.end, employee_picked: a.employee_picked, bed_id: a.bed_id } };
        // Danh sách dịch vụ mới đi cạnh set — booking_guard_write thay cả danh sách trong cùng transaction
        if (services) row.services = services;
        return row;
      })
    })
  });
  if (!result.ok) {
    return { success: false, blocked: true, code: result.refused?.code || 'BOOKING_CONFLICT', conflicts: result.conflicts, refused: result.refused };
  }

  const { SERVICE_LIST_SELECT, withServiceList } = require('./serviceList');
  const { data: rawUpdated, error } = await supabase
    .from('bookings')
    .select(`*, employees(name), services(name), branches(name), ${SERVICE_LIST_SELECT}`)
    .in('id', ids);
  if (error) throw error;
  const updated = (rawUpdated || []).map(withServiceList);
  updated.forEach(b => broadcast('booking.updated', b));

  return {
    success: true,
    checked_in: updated.length,
    start_time: newStartTime,
    bookings: updated,
    snapshot
  };
}

module.exports = { checkInBooking, roundedVnTime };
