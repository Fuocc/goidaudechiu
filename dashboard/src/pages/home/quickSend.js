// Gửi lịch mới có giờ chờ, như check-in (checkInSend.js). Không có trả lời thì xem lịch đã lưu chưa; không bao giờ gửi mò lần hai.
import { within } from '../../utils/timeLimit.js';

const CLOCK_SLACK = 2 * 60 * 1000; // đồng hồ điện thoại và máy chủ lệch nhau
const hm = t => String(t || '').slice(0, 5);
const text = v => String(v || '').trim();

// Các dòng rows (một lịch, hoặc cả nhóm) có đúng là lịch của lần gửi ask không
export const isSameBooking = (ask, rows) => rows.length === Number(ask.num_guests || 1) && rows.every(b => (
  b.booking_date === ask.booking_date && hm(b.start_time) === hm(ask.start_time)
  && (b.branch_id || b.branches?.id) === ask.branch_id
  && Number(b.num_guests || 1) === rows.length && text(b.notes) === text(ask.notes)
  && (ask.customer_id ? b.customer_id === ask.customer_id : text(b.temporary_name) === text(ask.temporary_name || ask.customer_name))
)) && (!ask.employee_id || rows.some(b => b.employee_id === ask.employee_id))
  && (!ask.service_id || rows.some(b => b.service_id === ask.service_id));

const same = (a, b) => JSON.stringify({ ...a, allow_conflict: undefined }) === JSON.stringify({ ...b, allow_conflict: undefined });

/**
 * look(ask, signal) → các lịch của ngày + chi nhánh đó. memo = { get, set }: lần gửi chưa rõ kết cục, cất cùng chỗ với nháp.
 * Trả hàm send(ask, post, known, sid): post(signal) gửi thật; known = id các lịch đã có trên màn lúc bấm; sid = khay nào (nháp mở lại giữ sid cũ)
 *   → { saved } | { saved, found: true } xem lại thấy đã lưu | thêm edited: true nếu lịch đã lưu là của lần trước, trước khi người dùng sửa.
 * Ném lỗi: của máy chủ (có status); slow = chưa lưu; unsure = không xem lại được nên chưa rõ.
 */
export function createBookingSender({ look, memo, clock = Date.now, limit = 12000, lookLimit = 4000 }) {
  const own = new Set(); // lịch máy này vừa lưu xong: hai khách lạ giống hệt nhau thì lịch trước không phải là lịch sau
  const mineNow = saved => { for (const b of [saved].flat()) if (b?.id) own.add(b.id); return saved; };
  const find = async ({ ask, at, known }) => {
    let rows;
    try {
      rows = await within(lookLimit, signal => look(ask, signal));
    } catch {
      throw Object.assign(new Error('unsure'), { unsure: true });
    }
    const fresh = rows.filter(b => b.status !== 'cancelled' && !known.includes(b.id) && !own.has(b.id) && !(Date.parse(b.created_at) < at - CLOCK_SLACK));
    const sets = new Map();
    for (const b of fresh) { const key = b.group_booking_id || b.id; sets.set(key, [...(sets.get(key) || []), b]); }
    return [...sets.values()].find(set => isSameBooking(ask, set)) || null;
  };

  return async function send(ask, post, known = [], sid = '') {
    const last = memo.get(sid);
    if (last) {
      const saved = await find(last);
      if (saved) { memo.set(sid, null); return { saved: mineNow(saved), found: true, ...(same(last.ask, ask) ? {} : { edited: true }) }; }
    }
    const mine = { ask, at: clock(), known };
    memo.set(sid, mine);
    try {
      const saved = await within(limit, post);
      memo.set(sid, null);
      return { saved: mineNow(saved) };
    } catch (err) {
      if (err.status && err.status < 500) { memo.set(sid, null); throw err; }
      const saved = await find(mine);
      if (saved) { memo.set(sid, null); return { saved: mineNow(saved), found: true }; }
      throw err.status ? err : Object.assign(err, { slow: true });
    }
  };
}

// Máy chủ từ chối hẳn (4xx) → bấm lại cũng vậy; còn lại (mất mạng, quá giờ, lỗi 5xx) thì "Thử lại" được
export const canRetry = err => !(err.status && err.status < 500);

// Lời báo khi chưa lưu được, cùng kiểu với tự lưu ghi chú (autoSaveProblem.js). Lời của máy chủ chỉ dùng khi nó từ chối bằng tiếng Việt
export function newBookingProblem(err, who) {
  const what = `lịch của ${who || 'khách lạ'}`;
  if (err.unsure) return `Mạng chậm, chưa rõ ${what} đã lưu chưa`;
  const said = !canRetry(err) && /[^\x00-\x7f]/.test(err.message || '');
  return said ? err.message : `Chưa lưu được ${what}`;
}
