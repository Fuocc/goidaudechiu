// Check-in từ Home (#52, docs/booking-rules.md › "Check-in from Home"): các bước cần hỏi, theo thứ tự.
// Bước nào đã có sẵn thì bỏ qua → khách đặt đủ dịch vụ thật + nhân viên chỉ cần một chạm.
import { isPlaceholder } from '../bookings/serviceList.js';

// Lịch chỉ có "Giữ chỗ" (chưa có dịch vụ thật)
export const onlyHold = (b) => {
  const list = b.service_list?.length ? b.service_list : (b.services ? [b.services] : []);
  return list.length > 0 && list.every(isPlaceholder);
};

// groupSize = số khách chưa hủy trong nhóm (1 = lịch lẻ). Dịch vụ / nhân viên chỉ hỏi cho khách được chạm.
export function checkInSteps({ booking, groupSize = 1 }) {
  return [
    groupSize > 1 && 'scope',
    onlyHold(booking) && 'service',
    !booking.employee_id && 'staff'
  ].filter(Boolean);
}
