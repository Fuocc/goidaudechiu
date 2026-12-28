// Tự lưu tên khách / ghi chú / khách đặt trên màn Chỉnh lịch (điện thoại), không cần nút Lưu.
// Trả { payload, toast } cho PUT /bookings/:id, hoặc null khi không có gì đổi.
// Chỉ gửi đúng phần vừa đổi, không bao giờ kèm giờ / dịch vụ / nhân viên: màn có thể còn giữ giờ cũ,
// gửi kèm thì lần đổi giờ vừa lưu bị ghi đè mà không ai biết.
// Phạm vi (docs/booking-rules.md): G1 = cả nhóm; một khách trong nhóm (E3) = chỉ khách này,
// đổi tên lúc đó là tên riêng của khách (hồ sơ giữ nguyên). Khách quen ngoài trường hợp đó: đổi tên = đổi hồ sơ.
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

// Đổi đúng tên trong hồ sơ khách. Các ô kia gửi kèm chỉ để máy chủ cũ (chưa biết `only`, thiếu ô nào là xóa ô đó) không làm mất
// SĐT, email, thói quen; máy chủ mới bỏ qua chúng vì bản trên màn có thể đã cũ
export function renameProfile(customer, name) {
  const { phone, email, habits } = customer;
  return { phone, email, habits, name, only: ['name'] };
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
    const name = String(change.name || '').trim();
    if (!name || name === shownName) return null;
    // Hồ sơ chung "Khách lạ" không phải của riêng ai: đổi tên ở đây là đổi cho mọi lịch của nó → chỉ đặt tên riêng cho lịch này
    if (customerId && cust && !isWalkIn(cust.name) && !booking.temporary_name && (group || !inGroup)) {
      if (change.digits) return null; // tên gõ kèm số điện thoại không bao giờ thành tên hồ sơ (pm 27/12)
      payload.customer_update = renameProfile(cust, name);
      return done(`Đã đổi tên khách hàng thành ${name}`);
    }
    payload.temporary_name = name;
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
