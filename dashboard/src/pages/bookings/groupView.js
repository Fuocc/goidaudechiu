// Dữ liệu cho màn "Lịch nhóm" trên điện thoại (Figma Group View, G1 58721:901):
// mỗi khách một khối (dịch vụ + nhân viên), tổng tiền của nhóm, nút dưới cùng cho cả nhóm.
import { hm12, primaryAction, screenStatus, vnd } from './editBooking.js';
import { waitingGuests } from '../home/checkInSteps.js';
import { initialServiceIds, isPlaceholder, rowTimes, serviceLookup } from './serviceList.js';

const ownName = b => b.temporary_name || b.customers?.name || '';

// Thứ tự khách trong nhóm: khách đặt trước, rồi lúc tạo, rồi id. Cả nhóm tạo cùng lúc và server chỉ xếp theo giờ bắt đầu,
// nên sau mỗi lần lưu thứ tự trả về có thể đảo; check-in một khách cũng đổi giờ của khách đó. Khách đặt không được đổi theo (#61).
// Khách đặt = người còn mang tên khách đặt: tên nhiều khách cùng mang, rồi tới người có hồ sơ, rồi người mang đúng tên hồ sơ (như contactName ở editBooking.js).
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
export const byCreated = (a, b) => cmp(a.created_at || '', b.created_at || '') || cmp(String(a.id), String(b.id));
export function groupOrder(members = []) {
  const sorted = [...members].sort(byCreated);
  const sharing = (b) => sorted.filter(m => ownName(m) === ownName(b)).length;
  const hasProfile = (b) => (b.customer_id || b.customers ? 1 : 0);
  const plain = (b) => (hasProfile(b) && !b.temporary_name ? 1 : 0);
  const contact = [...sorted].sort((a, b) => sharing(b) - sharing(a) || hasProfile(b) - hasProfile(a) || plain(b) - plain(a))[0];
  return contact ? [contact, ...sorted.filter(m => m !== contact)] : [];
}

// members theo groupOrder. Khách đầu là người đặt. Khách khác trùng tên người đặt (đặt chung một hồ sơ) hoặc không tên
// → "Khách của {người đặt}", nhiều khách như vậy thì đánh số theo thứ tự trong nhóm.
export function groupGuests(members = [], services = []) {
  const contact = ownName(members[0] || {}) || 'Khách';
  const unnamed = members.filter((m, i) => i > 0 && (!ownName(m) || ownName(m) === contact)).length;
  return members.map((b, i) => {
    const own = ownName(b);
    const name = i === 0 ? contact
      : own && own !== contact ? own
        : unnamed > 1 ? `Khách ${i + 1} của ${contact}` : `Khách của ${contact}`;
    const byId = serviceLookup(services, b);
    const ids = initialServiceIds(b);
    const times = rowTimes(ids, byId, String(b.start_time || '').slice(0, 5));
    const rows = times.map(t => {
      const s = byId(t.id) || { name: '', duration_minutes: 0, price: 0 };
      return { id: t.id, service: s, detail: `${hm12(t.start)} - ${s.duration_minutes} phút`, price: isPlaceholder(s) ? 'Mặc định' : vnd(s.price) };
    });
    const total = rows.reduce((sum, r) => sum + (isPlaceholder(r.service) ? 0 : Number(r.service.price) || 0), 0);
    const end = times.length ? times[times.length - 1].end : String(b.end_time || '').slice(0, 5);
    const staffName = b.employees?.name || '';
    const onlyHold = rows.length > 0 && rows.every(r => isPlaceholder(r.service));
    const staff = staffName
      ? { name: staffName, start: hm12(String(b.start_time).slice(0, 5)), end: hm12(end) }
      : { name: '', value: onlyHold ? 'Mặc định' : hm12(end) };
    return { id: b.id, booking: b, name, rows, staff, total };
  });
}

export const groupTotal = (guests = []) => guests.reduce((sum, g) => sum + g.total, 0);

// Trạng thái của Lịch nhóm: còn khách đang chờ thì vẫn là Đã đặt, dù khách đang mở đã tới (máy khác vừa check-in riêng khách đó)
export function groupStatus(booking, members) {
  const status = screenStatus(booking.status);
  return ['arrived', 'completed'].includes(status) && waitingGuests(booking, members).length ? 'booked' : status;
}

// Như nút của một lịch, riêng Đã đặt thì báo cả nhóm đã tới
export function groupAction(status, total) {
  const a = primaryAction(status, total);
  return status === 'booked' ? { ...a, label: 'Cả nhóm đã tới' } : a;
}

// Lịch nhóm (G1): bấm vào dịch vụ / nhân viên của một khách → mở thẳng màn chọn, lưu cho khách đó;
// việc khác (giờ, ghi chú, chi tiết) → mở lịch của khách (E3).
export function guestTap(intent) {
  if (intent === 'service') return 'services';
  if (intent === 'staff') return 'staff';
  return 'guest';
}

// Dòng khách dưới tên: "Nhóm của …" trong Chỉnh lịch → mở Lịch nhóm; khách lẻ và dòng khách trong Lịch nhóm → Chọn khách (chủ chốt 26/12)
export const customerLineTap = (group, members = []) => (!group && members.length > 1 ? 'group' : 'customer');

// Tách khỏi nhóm (B4, owner 30/11): khách rời nhóm; nhóm chỉ còn 1 khách thì nhóm kết thúc
export const leaveToast = (name, dissolved) => (dissolved
  ? `Đã tách ${name} khỏi nhóm. Nhóm chỉ còn 1 khách nên thành lịch riêng`
  : `Đã tách ${name} khỏi nhóm`);
