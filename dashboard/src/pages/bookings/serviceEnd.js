// Khách đã tới: chưa hết giờ dịch vụ thì nút dưới cùng là "Đóng", hết giờ mới là "Thanh toán" (chủ chốt 27/12).
// Hết giờ = giờ kết thúc của lịch, cùng luật với "đang làm" trên Home (homeSections.js): đúng phút đó là xong, ngày khác thì coi như xong.
// Giờ Việt Nam, như giờ check-in (checkInSteps.js).
import { onlyHold } from '../home/checkInSteps.js';

const VN = 7 * 3600000;
const DAY = 24 * 3600000;

// Còn bao nhiêu ms nữa thì mọi khách ĐÃ TỚI trong danh sách làm xong (0 = xong rồi).
// Chưa có dịch vụ thật thì không có giờ xong nên không giữ lại.
export function msToServiceEnd(bookings, at = new Date()) {
  const vn = at.getTime() + VN;
  const today = new Date(vn).toISOString().slice(0, 10);
  const left = bookings
    .filter(b => b.status === 'arrived' && b.booking_date === today && b.end_time && !onlyHold(b))
    .map((b) => { const [h, m] = b.end_time.split(':').map(Number); return (h * 60 + m) * 60000 - (vn % DAY); });
  return Math.max(0, ...left);
}

export const serviceEnded = (bookings, at) => msToServiceEnd(bookings, at) === 0;

// Khay thao tác nhanh (giữ một dòng trên Home, "⋯" trong Lịch nhóm): chốt một lần lúc mở, giữ nguyên tới khi đóng.
// Nếu tính lại lúc khay đang mở, "Thanh toán" mọc ra ngay dưới ngón tay đang định bấm "Hủy lịch"
export const menuAtOpen = (booking, at) => ({ ended: serviceEnded([booking], at) });

// Nút dưới cùng của Chỉnh lịch / Lịch nhóm
export const bottomAction = (action, ended) => (action.to === 'completed' && !ended
  ? { label: 'Đóng', close: true, to: null, disabled: false } : action);
