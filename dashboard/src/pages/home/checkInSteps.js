// Check-in từ Home (#52, docs/booking-rules.md › "Check-in from Home"): các bước cần hỏi, theo thứ tự.
// Bước nào đã có sẵn thì bỏ qua → khách có dịch vụ thật + nhân viên do staff chọn chỉ cần một chạm.
import { isPlaceholder } from '../bookings/serviceList.js';

// Lịch chỉ có "Giữ chỗ" (chưa có dịch vụ thật)
export const onlyHold = (b) => {
  const list = b.service_list?.length ? b.service_list : (b.services ? [b.services] : []);
  return list.length > 0 && list.every(isPlaceholder);
};

// Khách đã tới mà còn thiếu dịch vụ thật hoặc nhân viên → nằm ở "Lịch chưa sắp xếp"
export const needsWork = (b) => onlyHold(b) || !b.employee_id;

// Nhân viên: luôn hỏi, trừ khi nhân viên / admin đã chọn người đó (employee_picked). App tự xếp, hoặc lịch cũ
// chưa có ghi nhận → vẫn hỏi (owner 23/12, docs/booking-rules.md › "Who picked the therapist").
const staffPicked = (b) => !!b.employee_id && b.employee_picked === true;

// Khách mà "Cả nhóm đã tới" check-in: còn đang chờ, cùng ngày và cùng chi nhánh với khách được chạm (như planCheckIn ở backend).
// Khách đã tới / đã xong / đã hủy, hoặc đặt cho ngày hay chi nhánh khác → không thuộc lần này.
const branchOf = (b) => b.branch_id || b.branches?.id;
export const waitingGuests = (booking, members) => members.filter(m => ['pending', 'confirmed'].includes(m.status)
  && m.booking_date === booking.booking_date && branchOf(m) === branchOf(booking));
export const checkInGuests = (booking, members) => {
  const guests = waitingGuests(booking, members);
  return guests.some(m => m.id === booking.id) ? guests : [booking, ...guests];
};

// Nhóm còn từ hai khách đang chờ: Home mở Lịch nhóm và check-in cả nhóm trong đó (chủ 27/12)
export const opensGroup = (booking, members) => checkInGuests(booking, members).length > 1;

// Ngày của từng khách như đang thấy trên màn, gửi kèm check-in: lịch vừa bị dời sang ngày khác → máy chủ không check-in ai (chủ chốt 26/12)
export const seenDates = (guests) => Object.fromEntries(guests.map(b => [b.id, b.booking_date]));

export function checkInSteps({ booking }) {
  return [
    onlyHold(booking) && 'service',
    !staffPicked(booking) && 'staff'
  ].filter(Boolean);
}

// Dòng trong "Lịch chưa sắp xếp": khách đã tới, mở thẳng màn chọn còn thiếu. Cần hỏi cả hai → 'service+staff':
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
