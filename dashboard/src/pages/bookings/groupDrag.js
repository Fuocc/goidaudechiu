// Kéo đổi thứ tự dịch vụ của một khách trong "Lịch nhóm" (#39). Không kéo sang khách khác:
// đã thử rồi bỏ (chủ spa, 30/11); chép dịch vụ giữa các khách dùng Sao chép / Dán trong menu ⋮.
// Không dùng React: GroupGuests chỉ gọi các hàm này.
import { isPlaceholder } from './serviceList.js';

// Giữ chỗ không kéo được (như kéo đổi thứ tự trong Chỉnh lịch)
export const canDrag = (service) => !!service && !isPlaceholder(service);

// Ngón tay ở độ cao y thì thả vào đâu. sections: các khối khách { id, top, bottom, rows: [{ top, bottom }] }.
// Chỉ trong khối của chính khách đang kéo, trên một dòng dịch vụ → đổi thứ tự tới đó ({ id, at, move: true });
// mọi chỗ khác → null.
export function dropSpot(y, sections, fromId) {
  const sec = sections.find(s => s.id === fromId && y >= s.top && y <= s.bottom);
  if (!sec) return null;
  const at = sec.rows.findIndex(r => y >= r.top && y <= r.bottom);
  return at >= 0 ? { id: sec.id, at, move: true } : null;
}
