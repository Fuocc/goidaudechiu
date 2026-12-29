// Xếp khách từ "Lịch chưa sắp xếp" ở Home (chủ 28/12, docs/booking-rules.md › "Phone Home"). Logic thuần, không React.
import { needsWork } from './checkInSteps.js';
import { savedPayload } from '../bookings/contactSave.js';
import { baseOf } from '../bookings/seenBase.js';

// Dòng trên Home có thể đang giữ bản cũ (vừa đóng Lịch nhóm, mèo chưa bay): mọi việc làm trên dòng đều dùng bản mới nhất.
// Không còn trong ngày này (vừa hủy, dời ngày) → null: không làm gì, để không lưu đè bản cũ
export const newestRow = (bookings, booking) => bookings.find(b => b.id === booking.id) || null;

// Khách trên dòng còn đúng là chưa check-in / còn thiếu dịch vụ hoặc nhân viên không
export const stillWaiting = b => ['pending', 'confirmed'].includes(b?.status);
export const stillUnassigned = b => b?.status === 'arrived' && needsWork(b);

// Đóng Lịch nhóm: đợi bản mới nhất, nhiều nhất ms. Tải lỗi thì thôi, dùng bản đang có
export const latestWithin = (pull, ms) => Promise.race([Promise.resolve(pull()).catch(() => {}), new Promise(resolve => setTimeout(resolve, ms))]);

// Lịch nhóm vừa mở: bản đang giữ có phải của chính nhóm này không (đóng rồi mở lại ngay). Nhóm khác → giữ lại từ đầu
export const sameGroup = (rows, booking) => !!booking.group_booking_id && rows[0]?.group_booking_id === booking.group_booking_id;

// Giữ giờ bắt đầu, giờ xong theo thời lượng dịch vụ mới. serviceIds / employeeId không có = không đổi phần đó.
// base: bản Home đang thấy, máy chủ không cho đè thứ máy khác vừa đổi (docs/booking-rules.md › "Two phones")
export function assignPayload(booking, { serviceIds, end, employeeId }) {
  return {
    ...savedPayload(booking), scope: 'booking', base: [baseOf(booking)],
    ...(serviceIds ? { service_id: serviceIds[0], service_ids: serviceIds, end_time: end } : {}),
    ...(employeeId ? { employee_id: employeeId } : {})
  };
}

// Mèo chỉ chở khách đã đủ dịch vụ và nhân viên; còn thiếu thì ở lại mục này
export const placedIds = rows => rows.filter(b => !needsWork(b)).map(b => b.id);

export const assignText = ({ placed, guest, employee }) => (!placed ? `Đã chọn dịch vụ cho ${guest}`
  : employee ? `Đã xếp ${employee} cho ${guest}` : `Đã xếp lịch ${guest}`);

// Lịch nhóm đang mở: Home phía sau giữ nguyên các khách của nhóm như lúc mở, kể cả khách vừa dời ngày nên không còn trong danh sách
export function holdGroup(bookings, held) {
  if (!held) return bookings;
  const old = new Map(held.map(b => [b.id, b])), here = new Set(bookings.map(b => b.id));
  return [...bookings.map(b => old.get(b.id) || b), ...held.filter(b => !here.has(b.id))];
}

// Mỗi khách đang ở mục nào của Home (sections = homeSections)
function placesOf({ upcoming, unassigned, serving, finished }) {
  const at = new Map();
  const put = (rows, name) => rows.forEach(b => at.set(b.id, name));
  upcoming.forEach(r => put(r.members, 'up'));
  unassigned.forEach(g => put(g.rows.map(r => r.booking), 'unassigned'));
  serving.forEach(g => put(g.rows.map(r => r.booking), 'staff'));
  finished.forEach(r => put(r.members, 'finished'));
  return at;
}

// Đóng Lịch nhóm: khách nào đổi chỗ. fly = đi tới "Lịch chưa sắp xếp" / "Nhân viên" từ mục phía trên → mèo chở;
// các chỗ khác (đã xong, hủy, dời ngày, về lại chờ) chỉ trượt. Không đổi chỗ ai → moved = false
const ORDER = ['up', 'unassigned', 'staff'];
export function groupMoves(before, after, ids) {
  const from = placesOf(before), to = placesOf(after);
  const moved = ids.filter(id => from.get(id) !== to.get(id));
  return { moved: moved.length > 0, fly: moved.filter(id => from.has(id) && ORDER.indexOf(from.get(id)) >= 0 && ORDER.indexOf(to.get(id)) > ORDER.indexOf(from.get(id))) };
}
