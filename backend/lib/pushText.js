/**
 * Chữ của thông báo đẩy lên điện thoại (chủ 30/12) — docs/booking-rules.md › "Phone notifications". Thuần logic.
 * Lịch truyền vào kèm customers(name), employees(name), branches(name) và danh sách dịch vụ.
 */
const { orderedServices } = require('./serviceList');
const { isHoldBooking } = require('./holds');
const { toMinutes } = require('./timeOfDay');

const WAITING = ['pending', 'confirmed'];
const letters = new Intl.Segmenter('vi', { granularity: 'grapheme' });
// Cắt theo ký tự nhìn thấy, không cắt giữa một emoji hay một chữ có dấu
function cut(s, max) {
  if (s.length <= max) return s;
  let kept = '';
  for (const { segment } of letters.segment(s)) {
    if (kept.length + segment.length > max - 1) break;
    kept += segment;
  }
  return `${kept.trimEnd()}…`;
}
const unique = (list) => [...new Set(list.filter(Boolean))];
const hm = (t) => String(t || '').slice(0, 5);

// Đồng hồ ở Việt Nam, "YYYY-MM-DD HH:MM": so chuỗi là so giờ
const vnClock = (now) => new Date(now + 7 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');
const started = (b, now) => `${b.booking_date} ${hm(b.start_time)}` <= vnClock(now);
const ended = (b, now) => `${b.booking_date} ${hm(b.end_time)}` <= vnClock(now);
const endsAt = (b) => Date.parse(`${b.booking_date}T${hm(b.end_time)}:00+07:00`);

function time12(t) {
  const m = toMinutes(t), h = Math.floor(m / 60);
  return `${((h + 11) % 12) + 1}:${String(m % 60).padStart(2, '0')} ${h % 24 < 12 ? 'AM' : 'PM'}`;
}
function dayLabel(date, now) {
  const near = { [-1]: 'hôm qua', 0: 'hôm nay', 1: 'ngày mai' }[Math.round((Date.parse(date) - Date.parse(vnClock(now).slice(0, 10))) / 86400e3)];
  return near || `ngày ${date.slice(8, 10)}/${date.slice(5, 7)}`;
}
const when = (b, now) => `${time12(b.start_time)} ${dayLabel(b.booking_date, now)}`;
// "CN 1 - Lê Văn Huân" → "CN 1", như shortBranchName ở dashboard
function branchOf(b) {
  const name = String(b.branches?.name || '').trim();
  const cn = /CN\s?(\d+)/i.exec(name);
  return cn ? `CN ${cn[1]}` : name.split(' - ')[0];
}

const placeKey = (b) => [b.booking_date, hm(b.start_time), b.branch_id].join('|');

/**
 * Một lịch đổi từ `before` (điều nhân viên biết lần cuối; null = chưa có) sang `after` (đang lưu; null = đã xóa) thì báo gì?
 * @returns 'new' | 'cancelled' | 'moved' | null
 */
function kindOf(before, after, now) {
  if (after && isHoldBooking(after)) return null;
  const gone = !after || after.status === 'cancelled';
  if (!before || before.status === 'cancelled') {
    return gone || ended(after, now) || (before && !WAITING.includes(after.status)) ? null : 'new';
  }
  if (gone) return before.status === 'completed' || ended(before, now) ? null : 'cancelled';
  if (!WAITING.includes(before.status) || !WAITING.includes(after.status)) return null;
  return placeKey(before) === placeKey(after) || ended(after, now) ? null : 'moved';
}

const ownName = (b) => b.temporary_name || b.customers?.name || '';
const byCreated = (a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')) || String(a.id).localeCompare(String(b.id));

// Khách đặt của nhóm, như groupOrder ở dashboard: tên nhiều khách dùng chung, rồi người có hồ sơ, rồi người mang đúng tên hồ sơ, rồi người tạo trước
function contactOf(group) {
  const sorted = [...group].sort(byCreated);
  const sharing = (b) => sorted.filter(m => ownName(m) === ownName(b)).length;
  return [...sorted].sort((a, b) => sharing(b) - sharing(a) || (b.customer_id ? 1 : 0) - (a.customer_id ? 1 : 0)
    || (b.customer_id && !b.temporary_name ? 1 : 0) - (a.customer_id && !a.temporary_name ? 1 : 0))[0];
}

// Tên ở tiêu đề. Cả nhóm = tên khách đặt; một khách của nhóm = tên riêng, không có thì "Khách của …"
function nameOf(guests, group, whole) {
  const lead = contactOf(group);
  const [first] = guests;
  if (whole || !lead || lead.id === first.id) return ownName(whole && lead ? lead : first) || 'Khách lạ';
  const own = ownName(first), contact = ownName(lead);
  if (own && own !== contact) return own;
  return contact ? `Khách của ${contact}` : 'Khách lạ';
}

/**
 * @param kind   'new' | 'cancelled' | 'moved'
 * @param guests các khách cùng đổi như nhau (lịch đang lưu; hủy thì là lịch trước khi hủy)
 * @param from   chỗ cũ của khách đầu ('moved')
 * @param newStaff có khách đổi nhân viên trong lần dời này → nhân viên đứng trước "Trước là", không bị đọc thành người cũ
 * @param group  mọi khách của nhóm, để biết ai là khách đặt; whole = cả nhóm cùng đổi
 * @param free   nhân viên của lịch đã hủy đúng là rảnh cả khoảng giờ đó (pushNews.js kiểm tra)
 */
function pushText({ kind, guests, from, group = [], whole = true, free = false, newStaff = false, now = Date.now() }) {
  const [b] = guests;
  const name = cut(nameOf(guests, group, whole), 60);
  const count = guests.length > 1 ? `${guests.length} khách` : '';
  const services = cut(unique(guests.flatMap(g => orderedServices(g).map(s => s.name))).filter(n => n !== 'Giữ chỗ').join(', '), 120);
  const staff = unique(guests.map(g => g.employees?.name)).join(', ');
  const body = (...parts) => parts.filter(Boolean).join(' · ');

  if (kind === 'cancelled') {
    return {
      title: `Đã hủy: ${name} · ${when(b, now)}`,
      body: free
        ? body(count, services, branchOf(b), `${staff} rảnh lại${started(b, now) ? '' : ` lúc ${time12(b.start_time)}`}`)
        : body(count, services, staff, branchOf(b))
    };
  }
  if (kind === 'moved') {
    const newBranch = from.branch_id !== b.branch_id;
    const newDay = from.booking_date !== b.booking_date;
    const newTime = newDay || hm(from.start_time) !== hm(b.start_time);
    const old = [newTime && (newDay ? when(from, now) : time12(from.start_time)), newBranch && branchOf(from)].filter(Boolean).join(', ');
    return {
      title: `${name} đổi sang ${newBranch ? `${branchOf(b)}, ` : ''}${when(b, now)}`,
      body: newStaff
        ? body(count, staff || 'Chưa có nhân viên', !newBranch && branchOf(b), `Trước là ${old}`)
        : body(`Trước là ${old}`, count, staff || 'Chưa có nhân viên', !newBranch && branchOf(b))
    };
  }
  return { title: `${name} · ${when(b, now)}`, body: body(count, services || 'Chưa chọn dịch vụ', staff || 'Chưa có nhân viên', branchOf(b)) };
}

module.exports = { kindOf, pushText, placeKey, byCreated, endsAt };
