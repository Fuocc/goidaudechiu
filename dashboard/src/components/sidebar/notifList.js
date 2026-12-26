import { shortBranchName } from '../../utils/format.js';

// Phần thuần của màn Thông báo trên điện thoại (#57): nhóm theo ngày, lọc, chữ trên thẻ. Không đụng DOM.

const pad = n => String(n).padStart(2, '0');
const sameDay = (a, b) => a.toDateString() === b.toDateString();

function dayLabel(createdAt, now) {
  const d = new Date(createdAt || now);
  if (sameDay(d, now)) return null; // hôm nay không có vạch
  if (sameDay(d, new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))) return 'Hôm qua';
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

// [{ label, items }], giữ thứ tự của list (mới nhất trước). label null = hôm nay
export function groupByDay(list, now = new Date()) {
  const groups = [];
  list.forEach(n => {
    const label = dayLabel(n.createdAt, now);
    const g = groups.find(x => x.label === label);
    if (g) g.items.push(n); else groups.push({ label, items: [n] });
  });
  return groups;
}

export const visible = (list, onlyUnread) => (onlyUnread ? list.filter(n => !n.read) : list);

const clock = (h, m) => `${h % 12 || 12}:${pad(m)} ${h >= 12 ? 'PM' : 'AM'}`;

// Hôm nay: "5 phút trước", "2h trước" khi chưa tới 3 giờ, sau đó là giờ. Từ hôm qua trở đi: giờ (ngày đã có ở vạch)
export function timeLabel(createdAt, now = new Date()) {
  if (!createdAt) return '';
  const d = new Date(createdAt);
  const mins = Math.max(0, Math.floor((now - d) / 60000));
  if (sameDay(d, now) && mins < 180) {
    if (mins < 1) return 'Vừa xong';
    return mins < 60 ? `${mins} phút trước` : `${Math.floor(mins / 60)}h trước`;
  }
  return clock(d.getHours(), d.getMinutes());
}

const hhmm = t => String(t || '').match(/^(\d{1,2}):(\d{2})/)?.slice(1).map(Number);
const differs = (a, b) => !!a && !!b && String(a) !== String(b); // [15, 15] so theo chữ "15,15"

// Loại thông báo lấy từ dữ liệu của lịch, không đoán từ ghi chú của khách ("có thể dời sau"…).
function actionOf(n) {
  const was = hhmm(n.bookedTime);
  const is = hhmm(n.startTime);
  if (differs(was, is) || differs(n.bookedDate, n.bookingDate) || /dời|đổi lịch/i.test(n.title || '')) return 'Đổi lịch: ';
  if (/chỉnh|sửa/i.test(n.title || '')) return 'Chỉnh lịch: ';
  return 'Đặt lịch: ';
}

export function cardText(n) {
  // Lịch nhóm: còn khách nào chưa hủy thì cả nhóm vẫn còn
  const cancelled = n.bookingStatus === 'cancelled' && !(n.activeGuests > 0);
  const t = hhmm(n.startTime);
  const parts = [t && clock(...t), `${n.numGuests || 1} người`, shortBranchName(n.branchName)].filter(Boolean);
  return {
    name: n.customerName,
    cancelled,
    body: `${cancelled ? '' : actionOf(n)}${parts.join(' — ')}${n.employeeName ? ` (${n.employeeName})` : ''}`,
    note: String(n.notes || '').trim()
  };
}

export function initialOf(name) {
  const own = String(name || '').trim().replace(/^(anh|chị|em|cô|chú|bác|c|a)\s+/i, '');
  return ([...own][0] || 'K').toUpperCase();
}
