// Thứ tự tự xếp nhân viên (chủ 30/12): ít lịch trong ngày nhất đứng trước, bằng nhau thì theo "Xếp Tour", ngoài tour đứng sau.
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

export function sortByAssignOrder(list, { bookings = [], tourOrder = [], now = Date.now() } = {}) {
  const count = new Map();
  for (const b of bookings) {
    if (b.employee_id && b.status !== 'cancelled' && !isExpiredHold(b, now)) count.set(b.employee_id, (count.get(b.employee_id) || 0) + 1);
  }
  const place = e => { const i = tourOrder.indexOf(e.id); return i < 0 ? tourOrder.length : i; };
  return [...list].sort((a, b) => (count.get(a.id) || 0) - (count.get(b.id) || 0) || place(a) - place(b));
}
