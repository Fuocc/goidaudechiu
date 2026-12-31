// Dòng gõ ở Lịch nhóm lưu chưa hết rồi trở về ô: mỗi phần nhớ khách của nó, không chia lại theo thứ tự (tester 31/12). Logic thuần.
// Luật: docs/booking-rules.md › "Lịch nhóm"
import { clearCode } from '../home/quickTitle.js';

// jobs = [{ id, name, codes }] của lần lưu; settled = id các khách đã xong phần mình (đã lưu, đã có sẵn, hay đã chọn không lưu).
// → các phần còn lại. Đã có người lưu thì giờ của dòng đã đổi rồi, phần còn lại không mang giờ nữa khi miss
export const leftParts = (jobs, settled, miss) => jobs.filter(j => !settled.includes(j.id) && (!miss || j.codes.own))
  .map(j => (miss && settled.length ? { ...j, codes: { ...j.codes, time: null } } : j));

const staffName = (staff, id) => staff.find(e => e.id === id)?.name || '';
// Phần còn thiếu viết thành chữ để để lại trong ô: "1yn1g vy"
export const partsText = (parts, { services, staff }) => parts.map(({ codes }) => [
  codes.ids.length ? `1${codes.ids.map(id => clearCode(services, id)).join('+')}` : '', codes.staffId ? staffName(staff, codes.staffId) : ''].filter(Boolean).join(' ')).join(' ');
// Phần của một khách, đọc cho nhân viên: "Vai, nhân viên Vy"
export const partLabel = ({ codes }, { services, staff }) => [...codes.ids.map(id => services.find(s => s.id === id)?.name || ''), codes.staffId && `nhân viên ${staffName(staff, codes.staffId)}`].filter(Boolean).join(', ');

export const sameLine = (a, b) => a.trim().replace(/\s+/g, ' ') === b.trim().replace(/\s+/g, ' ');
// Dòng đọc ra những gì: tắt một chữ sáng hay sửa chữ thì không còn là dòng đó nữa
export const readingOf = r => JSON.stringify([r.ids, r.staffId, r.time, r.lit.length]);

// Nút chọn khách cho một phần: khách chưa có phần nào của dòng này đứng trước. guests = [{ id, name }], served = id đã có phần
export const partActions = (guests, served) => [...guests.filter(g => !served.includes(g.id)), ...guests.filter(g => served.includes(g.id))]
  .map(g => ({ key: `guest:${g.id}`, label: g.name })).concat({ key: 'skip', label: 'Bỏ phần này' });

/**
 * Các phần còn lại + khách đang nhận mã → việc phải lưu. Khách của phần đó còn thì đúng khách đó; không còn thì hỏi, kể cả khi chỉ còn một khách.
 * choose(part, guests còn chọn được) → 'guest:<id>', 'skip', hoặc null = đóng khay. → null = chưa lưu gì
 */
export async function placeParts(parts, guests, choose) {
  const jobs = new Map(), add = (g, codes) => {
    const was = jobs.get(g.id)?.codes;
    jobs.set(g.id, { id: g.id, name: g.name, codes: was ? { ...was, ids: [...new Set([...was.ids, ...codes.ids])], time: was.time || codes.time, staffId: was.staffId || codes.staffId } : codes });
  };
  const own = part => guests.find(g => g.id === part.id);
  for (const part of parts) if (own(part)) add(own(part), part.codes);
  for (const part of parts) {
    if (own(part) || !part.codes.own) continue;
    const free = part.codes.staffId ? guests.filter(g => !jobs.get(g.id)?.codes.staffId) : guests; // một khách một nhân viên
    const key = await choose(part, free);
    if (key === null) return null;
    const guest = free.find(g => `guest:${g.id}` === key);
    if (guest) add(guest, part.codes);
  }
  return [...jobs.values()];
}
