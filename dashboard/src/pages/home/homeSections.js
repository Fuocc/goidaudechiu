// Các mục của Home trên điện thoại (H1, #51): Chưa tới, Lịch chưa sắp xếp, Nhân viên (đang làm / rảnh), Đã hoàn thành.
// Logic thuần, không React. `now` = 'HH:MM' của hôm nay; ngày khác thì null (không có trạng thái "lúc này").
import { isHoldBooking } from '../../utils/booking.js';
import { heldPlaces, sortByAssignOrder } from '../../utils/assignOrder.js';
import { hm12 } from '../bookings/editBooking.js';
import { needsWork, onlyHold } from './checkInSteps.js';
import { byCreated, groupGuests, groupOrder } from '../bookings/groupView.js';

const hm = (t) => String(t || '').slice(0, 5);
// Cùng giờ → theo thứ tự khách trong nhóm, không theo thứ tự server trả về (#61)
const byStart = (a, b) => hm(a.start_time).localeCompare(hm(b.start_time)) || byCreated(a, b);
const customerName = (b) => b.temporary_name || b.customers?.name || 'Khách';
const keyOf = (b) => b.group_booking_id || b.id;
const codes = (b) => (b.service_list || []).map(s => s.shortcodes?.[0]).filter(Boolean).join(', ');

const mins = (t) => { const [h, m] = hm(t).split(':').map(Number); return h * 60 + m; };
const ACTIVE = ['pending', 'confirmed', 'arrived'];

// Vòng tiến độ của lịch đang làm: phần thời gian đã qua, 0 → 1 (quá giờ xong thì đầy)
function progressOf(b, now) {
  const start = mins(b.start_time), len = mins(b.end_time) - start;
  if (len <= 0) return 1;
  return Math.min(1, Math.max(0, (mins(now) - start) / len));
}

// Vòng đỏ: nhân viên còn lịch khác (chưa xong) chen vào khoảng đang làm
function clashes(b, live) {
  const start = mins(b.start_time), end = mins(b.end_time);
  return live.some(o => o.id !== b.id && o.employee_id === b.employee_id && ACTIVE.includes(o.status)
    && mins(o.start_time) < end && mins(o.end_time) > start);
}

// Gom các lịch theo khách (nhóm = group_booking_id), giữ thứ tự giờ của lịch đầu mỗi nhóm
function byCustomer(list) {
  const groups = new Map();
  for (const b of [...list].sort(byStart)) {
    if (!groups.has(keyOf(b))) groups.set(keyOf(b), []);
    groups.get(keyOf(b)).push(b);
  }
  return [...groups.values()];
}

// Một dòng cho mỗi lịch / mỗi nhóm (đếm số khách trong danh sách đã lọc); nhóm luôn mang tên khách đặt
const bookingRows = (list, contactName) => byCustomer(list).map(members => ({
  key: keyOf(members[0]), booking: members[0], members,
  name: contactName.get(keyOf(members[0])), guests: members.length,
  note: members[0].notes || '', time: hm12(hm(members[0].start_time))
}));

// longest = số phút của dịch vụ dài nhất: rảnh ít hơn chừng đó thì nói rõ còn rảnh mấy phút (left), vì chưa chắc đủ cho mọi dịch vụ (chủ chốt 26/12)
// tourOrder = thứ tự "Xếp Tour" của chi nhánh; dayOrder = thứ tự kéo tay của ngày này (staffOrder.js)
export function homeSections({ bookings = [], employees = [], schedules = [], now = null, longest = 0, tourOrder = [], dayOrder = null }) {
  const live = bookings.filter(b => b.status !== 'cancelled' && !isHoldBooking(b));
  const arrived = live.filter(b => b.status === 'arrived');

  // Tên khách đặt và tên từng khách ("Khách của …") tính trên cả nhóm trong ngày, không theo ai đã tới (#61)
  const contactName = new Map();
  const guestName = new Map();
  for (const members of byCustomer(live)) {
    const guests = groupOrder(members);
    contactName.set(keyOf(guests[0]), customerName(guests[0]));
    groupGuests(guests).forEach(g => guestName.set(g.id, g.name));
  }

  const unassigned = byCustomer(arrived.filter(needsWork)).map(members => ({
    customer: contactName.get(keyOf(members[0])),
    rows: members.map(b => (onlyHold(b)
      ? { booking: b, intent: 'service', label: 'Chọn dịch vụ', guest: guestName.get(b.id) }
      : { booking: b, intent: 'staff', label: 'Chọn nhân viên', guest: guestName.get(b.id) }))
  }));

  // Đang làm = đã tới, có dịch vụ thật và nhân viên, tới giờ xong. Hết giờ (hoặc ngày khác) → Đã hoàn thành,
  // ghi chưa thanh toán; trạng thái trong dữ liệu không đổi (chủ chốt 1/12)
  const assigned = arrived.filter(b => !needsWork(b));
  const servingList = now ? assigned.filter(b => now < hm(b.end_time)) : [];
  const overdue = assigned.filter(b => !servingList.includes(b));
  const busy = new Set(servingList.map(b => b.employee_id));
  const empById = new Map(employees.map(e => [e.id, e]));
  const serving = byCustomer(servingList).map(members => ({
    customer: contactName.get(keyOf(members[0])),
    rows: members.map(b => ({
      booking: b, guest: guestName.get(b.id), employee: empById.get(b.employee_id) || { id: b.employee_id, name: b.employees?.name || '' },
      codes: codes(b), until: hm12(hm(b.end_time)),
      progress: progressOf(b, now), conflict: clashes(b, live)
    }))
  }));

  // Rảnh: có ca (không nghỉ); hôm nay thì phải đang trong ca và không đang làm
  // Khách đã tới nhưng mới có "Giữ chỗ": chưa tính là đang làm, nhưng nhân viên của khách đang chờ làm cho người đó.
  // Hai khách cùng chờ một nhân viên: lấy người bắt đầu trước
  const waitingFor = new Map(arrived.filter(onlyHold).sort(byStart).reverse().map(b => [b.employee_id, guestName.get(b.id)]));
  const shiftOf = new Map(schedules.map(s => [s.employee_id, s]));
  const works = s => !!s && !s.is_day_off && !!s.start_time && !!s.end_time;
  // Xếp như lúc tự xếp nhân viên: thứ tự kéo tay, ít lịch trong ngày trước, rồi theo tour (chủ 30/12)
  const free = sortByAssignOrder(employees.filter(e => {
    const s = shiftOf.get(e.id);
    if (!works(s)) return false;
    if (!now) return true;
    return hm(s.start_time) <= now && now < hm(s.end_time) && !busy.has(e.id);
  }), { bookings, tourOrder, dayOrder }).map(e => {
    if (!now) return { employee: e, until: null };
    const waiting = live.filter(b => b.employee_id === e.id && ['pending', 'confirmed'].includes(b.status)).sort(byStart);
    const next = waiting.find(b => hm(b.start_time) >= now);
    const late = waiting.find(b => hm(b.start_time) < now); // quá giờ hẹn mà khách chưa tới: vẫn là việc của người này (chủ 30/12)
    const left = next ? mins(next.start_time) - mins(now) : 0;
    return { employee: e, until: next ? hm12(hm(next.start_time)) : null, ...(left > 0 && left < longest ? { left } : {}), ...(late ? { late: { guest: guestName.get(late.id), time: hm12(hm(late.start_time)) } } : {}), ...(waitingFor.has(e.id) ? { guest: waitingFor.get(e.id) } : {}) };
  });

  // Hôm nay, những người còn lại (không đang làm, không rảnh) vẫn hiện, màu xám (chủ 30/12):
  // away = có ca nhưng lúc này ngoài ca, sắp vào ca đứng trước; off = nghỉ hoặc chưa xếp ca. Sau giờ chốt ngày now là '00:00' → ai có ca cũng ở away
  const shown = new Set([...busy, ...free.map(f => f.employee.id)]);
  const rest = now ? employees.filter(e => !shown.has(e.id)).map(e => ({ employee: e, shift: shiftOf.get(e.id) })) : [];
  const away = rest.filter(r => works(r.shift)).map(({ employee, shift }) => {
    const early = now < hm(shift.start_time), time = hm(early ? shift.start_time : shift.end_time);
    return { employee, early, time, label: `${early ? 'Vào' : 'Hết'} ca lúc ${hm12(time)}` };
  }).sort((a, b) => b.early - a.early || a.time.localeCompare(b.time));
  const off = rest.filter(r => !works(r.shift)).map(({ employee, shift }) => ({ employee, label: shift ? 'Nghỉ' : 'Chưa xếp ca' }));

  return {
    upcoming: bookingRows(live.filter(b => ['pending', 'confirmed'].includes(b.status)), contactName),
    unassigned,
    serving,
    free,
    held: heldPlaces(dayOrder, bookings), // đang giữ chỗ kéo tay, kể cả người đang làm
    away,
    off,
    finished: bookingRows([...live.filter(b => b.status === 'completed'), ...overdue], contactName)
      .map(r => ({ ...r, unpaid: r.members.some(m => m.status === 'arrived') }))
  };
}

// Thẻ "Trống lịch": hôm nay hiện khi không còn ai chưa tới, kể cả lúc còn khách đang làm (chủ chốt 26/12);
// khách ở "Lịch chưa sắp xếp" vẫn còn việc phải làm nên chưa hiện. Ngày khác chỉ hiện khi cả ngày không có lịch nào.
// flying: mèo check-in còn đang bay → chờ mèo đáp xong, vì thẻ đẩy "Nhân viên" (chỗ đáp) xuống.
export function showEmptyCard(sections, today, flying = false) {
  if (flying || sections.upcoming.length || sections.unassigned.length) return false;
  return today || !(sections.serving.length || sections.finished.length);
}

const preparing = (guest) => `Chuẩn bị làm cho ${guest}`; // đổi chữ ở đây
// Khách trễ: hai phần, để tên dài thì cắt tên mà giờ vẫn đọc được
export const lateParts = ({ guest, time }) => [`Đang chờ ${guest}`, `, ${time}`];
// Chữ bên phải của một người ở "Đang rảnh". Ngày khác: không ghi.
export function freeLabel(f, today) {
  if (f.guest) return preparing(f.guest);
  if (f.late) return lateParts(f.late).join('');
  if (f.left) return `Rảnh ${f.left} phút tới ${f.until}`;
  if (f.until) return `Rảnh tới ${f.until}`;
  return today ? 'Không còn lịch' : '';
}
