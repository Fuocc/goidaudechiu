// Danh sách giờ bắt đầu cho màn "Chọn giờ" (Figma Select S5, "Selection specs"):
// mỗi 5 phút từ giờ mở cửa (hoặc từ bây giờ nếu là hôm nay) tới giờ nhận lịch cuối;
// chỉ hiện giờ còn giường trống; chấm vàng = nhân viên đang chọn không rảnh nhưng người khác rảnh.
// Chỉ để gợi ý: khi lưu, bộ máy đặt lịch ở máy chủ vẫn kiểm tra lại.
import { DEFAULT_DAY_HOURS } from '../../config/business.js';

const toMin = t => { const [h, m] = String(t || '0:0').split(':').map(Number); return h * 60 + (m || 0); };
const hhmm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const overlaps = (b, s, e) => s < toMin(b.end_time) && toMin(b.start_time) < e;
const empOf = b => b.employee_id || b.employees?.id || null;
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// Giờ mở cửa của chi nhánh cho một ngày (YYYY-MM-DD). Ngày đóng cửa → null. Chưa đặt → 08:00–20:00.
export function dayHours(openingHours, date) {
  const [y, mo, d] = String(date).split('-').map(Number);
  const key = DAYS[new Date(Date.UTC(y, mo - 1, d)).getUTCDay()];
  const h = openingHours?.[key];
  if (h && h.isOpen === false) return null;
  return { open: h?.open || DEFAULT_DAY_HOURS.open, close: h?.close || DEFAULT_DAY_HOURS.close };
}

export function startTimeOptions({
  open, close, nowMin = null, duration, step = 5, beds = [], bookings = [], bookingId,
  employees = [], schedules = [], employeeId = ''
}) {
  const live = bookings.filter(b => b.id !== bookingId && b.status !== 'cancelled');
  const activeBeds = beds.filter(b => b.is_active !== false);
  const len = Math.max(Number(duration) || 0, step);
  const shiftOf = id => schedules.find(sc => sc.employee_id === id && !sc.is_day_off && sc.start_time && sc.end_time);
  const free = (id, s, e) => {
    const sc = shiftOf(id);
    if (!sc || s < toMin(sc.start_time) || e > toMin(sc.end_time)) return false;
    return !live.some(b => empOf(b) === id && overlaps(b, s, e));
  };
  const bedFree = (s, e) => !activeBeds.length
    || activeBeds.some(bed => !live.some(b => b.bed_id === bed.id && overlaps(b, s, e)));

  let from = toMin(open);
  if (nowMin != null) from = Math.max(from, Math.ceil(nowMin / step) * step);
  const out = [];
  for (let s = from; s <= toMin(close); s += step) {
    const e = s + len;
    if (!bedFree(s, e)) continue;
    const dot = !!employeeId && !free(employeeId, s, e) && employees.some(x => x.id !== employeeId && free(x.id, s, e));
    out.push({ time: hhmm(s), dot });
  }
  return out;
}

// Tải lại xong mà giờ đang chọn không còn trong danh sách (vừa có người đặt): giữ nó đúng chỗ, gone = không còn trống
export function keepPicked(options, time) {
  if (!time || options.some(o => o.time === time)) return options;
  const at = options.findIndex(o => o.time > time);
  const row = { time, dot: false, gone: true };
  return at < 0 ? [...options, row] : [...options.slice(0, at), row, ...options.slice(at)];
}
