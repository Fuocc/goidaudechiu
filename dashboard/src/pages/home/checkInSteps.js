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

// Dòng trong "Lịch chưa sắp xếp": khách đã tới, mở thẳng màn chọn còn thiếu. Thiếu cả hai → 'service+staff':
// chọn dịch vụ xong hỏi luôn nhân viên, lưu một lần (owner 23/12)
export const unassignedIntent = (booking) => checkInSteps({ booking }).join('+');

// Khung giờ của lần check-in: bắt đầu = giờ VN lúc này làm tròn mốc 5 phút (như roundedVnTime ở backend, tối đa 23:55),
// kết thúc = bắt đầu + thời lượng. Dùng để tìm NV rảnh và ghi giờ trong khay "Vẫn lưu?".
const VN_OFFSET_MIN = 7 * 60;
const hhmm = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
export function checkInWindow(now, minutes) {
  const vn = (Math.floor(now.getTime() / 60000) + VN_OFFSET_MIN) % (24 * 60);
  const start = Math.min(Math.round(vn / 5) * 5, 23 * 60 + 55);
  return { start: hhmm(start), end: hhmm(start + minutes) };
}
