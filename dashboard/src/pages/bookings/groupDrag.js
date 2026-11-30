// Kéo một dịch vụ sang khách khác trong "Lịch nhóm" (#39, Figma G1 58841:7245 thêm / 58841:7455 đổi).
// Khách nguồn giữ nguyên dịch vụ của mình (bản sao). Không dùng React: GroupGuests chỉ gọi các hàm này.
import { isPlaceholder } from './serviceList.js';

// Giữ chỗ không kéo được (như kéo đổi thứ tự trong Chỉnh lịch)
export const canDrag = (service) => !!service && !isPlaceholder(service);

// Danh sách mới của khách đích khi thả `serviceId` vào:
//   at = null → thêm vào cuối; at = số → đổi dịch vụ ở vị trí đó.
// Có dịch vụ thật → bỏ Giữ chỗ. Khách đã có dịch vụ đó → { kind: 'has' } (không đổi gì);
// thả đúng lên chính dịch vụ đó → { kind: 'none' }.
export function dropService(targetIds, serviceId, at, byId) {
  if (at !== null && targetIds[at] === serviceId) return { kind: 'none' };
  if (targetIds.includes(serviceId)) return { kind: 'has' };
  const next = at === null
    ? [...targetIds, serviceId]
    : targetIds.map((id, i) => (i === at ? serviceId : id));
  const real = next.filter(id => !isPlaceholder(byId(id)));
  return { kind: 'save', ids: real.length ? real : next };
}

// Ngón tay ở độ cao y thì thả vào đâu. sections: các khối khách { id, top, bottom, rows: [{ top, bottom }], drop }
// (drop = false: khách đã hủy). Trên một dòng dịch vụ → đổi dịch vụ đó ({ id, at }); chỗ khác trong khối
// → thêm vào cuối ({ id, at: null }). Khối của chính khách đang kéo: trên một dòng → đổi thứ tự tới đó
// ({ id, at, move: true }), chỗ khác → null. Khách đã hủy, ngoài mọi khối → null.
export function dropSpot(y, sections, fromId) {
  const sec = sections.find(s => y >= s.top && y <= s.bottom);
  if (!sec || !sec.drop) return null;
  const at = sec.rows.findIndex(r => y >= r.top && y <= r.bottom);
  if (sec.id === fromId) return at >= 0 ? { id: sec.id, at, move: true } : null;
  return { id: sec.id, at: at >= 0 ? at : null };
}
