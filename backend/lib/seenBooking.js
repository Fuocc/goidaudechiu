/**
 * Hai điện thoại (docs/booking-rules.md › "Two phones"): dashboard gửi kèm bản lịch đang thấy (base), máy chủ so với bản đang lưu.
 * Thuần logic, không gọi DB.
 * base = [{ id, status, booking_date, start_time, end_time, branch_id, employee_id, service_ids, notes, customer_id, temporary_name }]
 *   (trừ id, ô nào không gửi thì không so)
 */
const { toMinutes } = require('./timeOfDay');
const { orderedServices } = require('./serviceList');

const KEYS = ['booking_date', 'start_time', 'end_time', 'branch_id', 'employee_id', 'notes', 'internal_note', 'customer_id', 'temporary_name'];
const MAX_ROWS = 50;

// Không có dịch vụ kèm theo (lịch cũ chưa có danh sách) → theo service_id
const serviceIdsOf = (b) => {
  const ids = orderedServices(b).map(s => s.service_id).filter(Boolean);
  return ids.length ? ids : [b.service_id].filter(Boolean);
};
const sameIds = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const same = (key, a, b) => (key.endsWith('_time') && a && b ? toMinutes(a) === toMinutes(b) : (a || null) === (b || null));

const validBase = (base) => Array.isArray(base) && base.length <= MAX_ROWS
  && base.every(v => v && typeof v === 'object' && typeof v.id === 'string' && (v.service_ids === undefined || Array.isArray(v.service_ids)));

// Trạng thái gửi qua query khi hủy: "id:status,id:status"
const parseStatuses = (text) => {
  if (typeof text !== 'string' || !text) return undefined;
  const rows = text.split(',').slice(0, MAX_ROWS).map(part => part.split(':')).filter(([id, status]) => id && status);
  return rows.length ? rows.map(([id, status]) => ({ id, status })) : undefined;
};

const entryOf = (base, id) => base?.find(v => v.id === id);

// Lịch như người bấm đang thấy: bản đang lưu, các ô có trong base lấy theo base
function asSeen(now, seen, catalog = []) {
  if (!seen) return now;
  const row = { ...now };
  KEYS.forEach(k => { if (seen[k] !== undefined) row[k] = seen[k]; });
  if (seen.service_ids?.length && !sameIds(seen.service_ids, serviceIdsOf(now))) {
    const known = orderedServices(now);
    row.service_id = seen.service_ids[0];
    row.booking_services = seen.service_ids.map((id, position) => {
      const s = known.find(x => x.service_id === id) || catalog.find(x => x.id === id) || {};
      return { position, service_id: id, price: s.price, duration_minutes: s.duration_minutes };
    });
  }
  return row;
}

// Dịch vụ của lịch sau khi ghi phần set (set.services = danh sách mới; set.service_id khác = đúng 1 dịch vụ)
const servicesAfter = (from, set) => (set.services ? set.services.map(r => r.service_id)
  : set.service_id && set.service_id !== from.service_id ? [set.service_id] : serviceIdsOf(from));

/**
 * Lần ghi này có đè lên thứ người khác vừa đổi không: trạng thái đã khác, hoặc một ô đã khác lúc nhìn thấy mà lần ghi lại đổi nó đi.
 * Ô đã khác nhưng lần ghi giữ nguyên (hoặc cùng giá trị) → không sao.
 */
function overwrites({ from, set, seen }) {
  if (seen.status !== undefined && seen.status !== from.status) return true;
  if (KEYS.some(k => seen[k] !== undefined && k in set && !same(k, seen[k], from[k]) && !same(k, set[k], from[k]))) return true;
  if (!seen.service_ids?.length) return false;
  const now = serviceIdsOf(from);
  return !sameIds(seen.service_ids, now) && !sameIds(servicesAfter(from, set), now);
}

/**
 * Chính lần lưu này đã được ghi trước đó rồi (mạng chậm, không kịp trả lời, bấm lại): lập kế hoạch từ bản lúc nhìn thấy,
 * mọi lịch đang lưu đã đúng như kế hoạch đó.
 * @param rows [{ now, seenRow (asSeen), set }]; employee = false → không so NV (không gửi, hoặc đổi chi nhánh nên app tự xếp)
 */
function alreadySaved(rows, { employee }) {
  const isDone = ({ now, seenRow, set }, i) => KEYS.every(k => (k === 'employee_id' && !(employee && i === 0)) || same(k, k in set ? set[k] : seenRow[k], now[k]))
    && sameIds(servicesAfter(seenRow, set), serviceIdsOf(now));
  const moved = ({ now, seenRow }) => KEYS.some(k => !same(k, seenRow[k], now[k])) || !sameIds(serviceIdsOf(seenRow), serviceIdsOf(now));
  return rows.some(moved) && rows.every(isDone);
}

// Các lịch phải còn đúng như máy chủ vừa đọc lúc ghi (booking_guard_write › expect)
const expectOf = (b) => ({
  id: b.id, statuses: [b.status],
  ...Object.fromEntries(['booking_date', 'employee_id', 'branch_id', 'start_time', 'end_time'].map(k => [k, b[k] ?? null]))
});

const changedElsewhere = (status) => ({
  ok: false, status: 409, code: 'BOOKING_CHANGED',
  error: status === 'cancelled' ? 'Lịch này vừa bị hủy ở nơi khác nên chưa lưu'
    : status === 'completed' ? 'Lịch này vừa hoàn thành ở nơi khác nên chưa lưu'
      : 'Lịch này vừa được đổi ở nơi khác nên chưa lưu'
});

module.exports = { validBase, parseStatuses, entryOf, asSeen, overwrites, alreadySaved, expectOf, changedElsewhere, serviceIdsOf, sameIds };
