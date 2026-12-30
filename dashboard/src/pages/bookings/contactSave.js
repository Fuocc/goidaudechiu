// Tự lưu tên khách / ghi chú / khách đặt trên màn Chỉnh lịch (điện thoại), không cần nút Lưu.
// Trả { payload, toast } cho PUT /bookings/:id, hoặc null khi không có gì đổi.
// Chỉ gửi đúng phần vừa đổi, không bao giờ kèm giờ / dịch vụ / nhân viên: màn có thể còn giữ giờ cũ,
// gửi kèm thì lần đổi giờ vừa lưu bị ghi đè mà không ai biết.
// Phạm vi (docs/booking-rules.md): G1 = cả nhóm; một khách trong nhóm (E3) = chỉ khách này,
// Đổi tên ở đây luôn là tên riêng của lịch: vẫn gắn khách, hồ sơ khách không bao giờ đổi tên theo (chủ 30/12).
import { isWalkIn } from './phoneMatch.js';

const hhmm = t => String(t || '').slice(0, 5);

// Phần đặt lịch PUT /bookings/:id lấy nguyên từ một lịch đã lưu. Không có ghi chú / khách: gửi kèm bản trên màn sẽ đè bản mới hơn,
// không gửi thì máy chủ giữ bản đang lưu. Nhân viên cũng vậy: chỉ gửi khi vừa đổi trên màn này
export function savedPayload(booking) {
  return {
    service_id: booking.service_id || booking.services?.id,
    branch_id: booking.branch_id || booking.branches?.id,
    booking_date: booking.booking_date,
    start_time: hhmm(booking.start_time),
    end_time: hhmm(booking.end_time)
  };
}

export function contactSave(booking, change, { group = false, inGroup = false } = {}) {
  const cust = booking.customers || null;
  const customerId = booking.customer_id || cust?.id || null;
  const shownName = booking.temporary_name || cust?.name || '';
  const payload = {};
  const scope = group ? 'group' : inGroup ? 'booking' : undefined;
  const done = toast => ({ payload: scope ? { ...payload, scope } : payload, toast });

  if (change.notes !== undefined) {
    if ((change.notes || '') === (booking.notes || '')) return null;
    payload.notes = change.notes || '';
    return done('Đã lưu ghi chú');
  }

  // Khách đặt: gửi cả hồ sơ khách lẫn tên riêng, vì đổi cái này thì cái kia phải đi theo
  Object.assign(payload, { customer_id: customerId, temporary_name: booking.temporary_name || null });

  if (change.name !== undefined) {
    const name = String(change.name || '').normalize('NFC').replace(/\s+/g, ' ').trim(); // như máy chủ (keepOwnName)
    if (!name || name === shownName) return null;
    // Số điện thoại gõ kèm tên là để tìm khách; lịch của khách quen thì không lấy cả dòng đó làm tên (pm 27/12)
    if (change.digits && customerId && cust && !isWalkIn(cust.name) && !booking.temporary_name && (group || !inGroup)) return null;
    payload.temporary_name = customerId && name === cust?.name ? null : name; // gõ lại tên hồ sơ → bỏ tên riêng
    return done(`Đã lưu tên khách: ${name}`);
  }

  if (change.customer) {
    if (change.customer.id === customerId && !booking.temporary_name) return null;
    payload.customer_id = change.customer.id;
    payload.temporary_name = null;
    return done(`Đã chọn khách hàng ${change.customer.name}`);
  }

  if (change.walkIn) {
    if (!customerId) return null;
    payload.customer_id = null;
    payload.temporary_name = shownName || 'Khách lạ';
    return done('Đã đổi sang khách không hẹn trước');
  }
  return null;
}
