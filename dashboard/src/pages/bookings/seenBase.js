// Hai điện thoại (docs/booking-rules.md › "Two phones"): gửi kèm bản lịch màn đang thấy (base) để máy chủ không cho bản cũ đè lên bản mới hơn.
import { initialServiceIds } from './serviceList.js';

const hhmm = t => String(t || '').slice(0, 5);

export const baseOf = b => ({
  id: b.id,
  status: b.status,
  booking_date: b.booking_date,
  start_time: hhmm(b.start_time),
  end_time: hhmm(b.end_time),
  branch_id: b.branch_id || b.branches?.id || null,
  employee_id: b.employee_id || b.employees?.id || null,
  service_ids: initialServiceIds(b),
  notes: b.notes || null,
  customer_id: b.customer_id || b.customers?.id || null,
  temporary_name: b.temporary_name || null
});
const key = b => JSON.stringify(baseOf(b));

/**
 * Bản do chính máy này vừa lưu: lưu xong mà tải lại chưa được (mất mạng) thì màn còn giữ bản cũ, nhưng đó không phải là máy khác đổi.
 * landed(before, saved): vừa lưu before thành saved. baseFor(b): bản màn đang thấy, hoặc bản máy này đã thay nó bằng.
 * forget(): vừa bị từ chối → chỉ tin bản sắp tải về.
 */
export function createSeenBase() {
  const mine = new Map(); // id → { from, to }
  const own = b => { const m = mine.get(b.id); return m && m.from === key(b) ? m.to : baseOf(b); };
  return {
    landed(before, saved) { if (saved?.id === before.id && saved.start_time) mine.set(before.id, { from: key(before), to: baseOf(saved) }); },
    // Hoàn tác: so với bản lần lưu cuối của máy này để lại, không so với bản vừa tải về của máy khác
    leftBy: (id, after) => mine.get(id)?.to || baseOf(after),
    baseFor: own,
    // lịch đang sửa đứng đầu, rồi các khách cùng nhóm đang thấy (cho "Cả nhóm")
    list: (b, members = []) => [own(b), ...members.filter(m => m.id !== b.id).map(own)],
    statuses: (b, members = []) => [b, ...members.filter(m => m.id !== b.id)].map(({ id, status }) => ({ id, status })),
    forget() { mine.clear(); }
  };
}
