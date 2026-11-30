// Chép / dán dịch vụ giữa các khách trong "Lịch nhóm" (#39, menu ⋮ Figma B4). Dán thay cả danh sách.
import { screenStatus } from './editBooking.js';
import { isPlaceholder } from './serviceList.js';

// Chép: các dịch vụ thật của khách, đúng thứ tự (bỏ "Giữ chỗ"); không có gì thì null
export function copyServices(guest) {
  const ids = (guest?.rows || []).filter(r => !isPlaceholder(r.service)).map(r => r.id);
  return ids.length ? { from: guest.id, name: guest.name, ids } : null;
}

// Dán: danh sách mới cho khách đích, hoặc null khi không dán được
// (chưa chép, chính khách đã chép, khách đã có đúng danh sách đó, khách đã hủy)
export function pasteServices(clip, guest) {
  if (!clip?.ids?.length || !guest || clip.from === guest.id) return null;
  if (screenStatus(guest.booking?.status) === 'cancelled') return null;
  const now = (guest.rows || []).map(r => r.id);
  if (now.length === clip.ids.length && now.every((id, i) => id === clip.ids[i])) return null;
  return [...clip.ids];
}
