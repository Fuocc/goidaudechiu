// Thứ tự tự xếp nhân viên (chủ 30/12): thứ tự kéo tay của ngày đó, rồi ít lịch trong ngày nhất đứng trước, bằng nhau thì theo "Xếp Tour", ngoài tour đứng sau.
// Cùng luật với máy chủ: backend/lib/tourOrder.js › sortByAssignOrder. Sửa một bên thì sửa cả hai (assignOrder.test.js so hai bên).
import { isHoldBooking } from './booking.js';

const HOLD_FALLBACK_MS = 10 * 60 * 1000;
// Giữ chỗ online hết hạn thì không tính nữa, như backend/lib/holds.js
function isExpiredHold(b, now) {
  if (!isHoldBooking(b)) return false;
  const noted = /EXPIRES:(\d{1,15})/.exec(b.internal_note);
  const end = b.hold_expires_at ? Date.parse(b.hold_expires_at) : noted ? Number(noted[1]) : Date.parse(b.created_at) + HOLD_FALLBACK_MS;
  return !Number.isFinite(end) || end <= now;
}

export const counted = (b, now = Date.now()) => !!b.employee_id && b.status !== 'cancelled' && !isExpiredHold(b, now);

// Những người còn giữ chỗ kéo tay, theo thứ tự. dayOrder = { queue: [mã nhân viên], had: ["mã lịch|mã nhân viên" họ đã có lúc kéo] }; có lịch mới, kể cả lịch cũ chuyển từ người khác sang, là hết chỗ
export const hadKey = b => `${b.id}|${b.employee_id}`;
export function heldPlaces(dayOrder, bookings, now = Date.now()) {
  if (!dayOrder?.queue?.length) return [];
  const had = new Set(dayOrder.had);
  const given = new Set(bookings.filter(b => counted(b, now) && !had.has(hadKey(b))).map(b => b.employee_id));
  return dayOrder.queue.filter(id => !given.has(id));
}

export function sortByAssignOrder(list, { bookings = [], tourOrder = [], dayOrder = null, now = Date.now() } = {}) {
  const count = new Map();
  for (const b of bookings) {
    if (counted(b, now)) count.set(b.employee_id, (count.get(b.employee_id) || 0) + 1);
  }
  const at = (order, e) => { const i = order.indexOf(e.id); return i < 0 ? order.length : i; };
  const held = heldPlaces(dayOrder, bookings, now);
  return [...list].sort((a, b) => at(held, a) - at(held, b) || (count.get(a.id) || 0) - (count.get(b.id) || 0) || at(tourOrder, a) - at(tourOrder, b));
}
