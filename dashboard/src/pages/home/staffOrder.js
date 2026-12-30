// Kéo đổi thứ tự người rảnh trên Home, chỉ cho hôm nay (chủ 30/12). Logic thuần, không React.
import { counted, hadKey } from '../../utils/assignOrder.js';

const PREFIX = 'staff_order_';
export const orderKey = branch => `${PREFIX}${branch}`;
// Phần của một ngày trong settings.staff_order_<chi nhánh>; dữ liệu lạ thì coi như chưa ai kéo
export const dayOrderOf = (value, date) => { const d = value?.days?.[date]; return Array.isArray(d?.queue) && Array.isArray(d.had) ? d : null; };

// ids = người rảnh theo thứ tự sau khi thả, to = chỗ vừa thả, held = những người đang giữ chỗ (kể cả người đang làm nên không có trong ids).
// Giữ từ đầu danh sách tới chỗ vừa thả, và mọi người đang giữ chỗ từ trước; người không có trên danh sách giữ đúng số thứ tự cũ.
export function queueAfterDrop({ ids, to, held = [] }) {
  const last = Math.max(to, ...ids.map((id, i) => (held.includes(id) ? i : -1)));
  const queue = ids.slice(0, last + 1);
  held.forEach((id, i) => { if (!ids.includes(id)) queue.splice(Math.min(i, queue.length), 0, id); });
  return queue;
}

// Thứ tự hiện ngay trên máy này trong lúc chờ lưu
export const draftOrder = (queue, bookings) => ({ queue, had: bookings.filter(b => counted(b) && queue.includes(b.employee_id)).map(hadKey) });

/**
 * Gửi lần lượt: đang lưu mà kéo tiếp thì chỉ gửi thứ tự mới nhất.
 * base = bản (rev) đang thấy lúc nhấc lên. Từ lúc đó chính máy này đã lưu thêm thì tính theo bản vừa lưu, không phải "máy khác đổi".
 * look(job) → thứ tự đang lưu trên máy chủ: gọi khi gửi mà không biết đã lưu chưa (mất mạng, quá giờ, lỗi máy chủ).
 * Máy chủ giữ đúng thứ tự vừa gửi, trong một bản mới (rev khác base) → đã lưu, không báo lỗi. Cùng rev là lần lưu cũ:
 * kéo lại đúng thứ tự đó để người vừa có lịch được giữ chỗ lần nữa thì lần này chưa lưu.
 * post(job) → { value }; job = { branch, date, order, base }. done(kết quả, job) gọi khi không còn gì chờ: { value } hoặc { err, value? }.
 */
export function createOrderSaver({ post, look, done }) {
  let busy = false, next = null;
  const mine = new Map(); // bản cũ → bản máy này lưu đè lên nó
  const newest = ({ branch, base }) => { while (mine.has(`${branch}|${base}`)) base = mine.get(`${branch}|${base}`); return base; };
  const seenAfter = async (job, base) => {
    try {
      const value = await look?.(job);
      return value && { value, landed: (value.rev ?? null) !== (base ?? null) && dayOrderOf(value, job.date)?.queue.join() === job.order.join() };
    } catch { return null; }
  };
  const run = async (job) => {
    busy = true;
    let out;
    const base = newest(job);
    try {
      out = { value: (await post({ ...job, base })).value };
    } catch (err) {
      const now = err.status >= 400 && err.status < 500 ? null : await seenAfter(job, base); // 4xx: máy chủ đã từ chối rõ ràng
      out = now?.landed ? { value: now.value } : { err, value: err.data?.value || now?.value };
    }
    if (!out.err && out.value.rev !== base) mine.set(`${job.branch}|${base}`, out.value.rev);
    busy = false;
    const after = next;
    next = null;
    // Máy khác vừa đổi: lần kéo sau cũng dựa trên thứ tự cũ → bỏ luôn, để người dùng thấy bản mới rồi kéo lại
    if (!after || (out.err?.data?.code === 'ORDER_CHANGED' && after.branch === job.branch)) { done(out, job); return undefined; }
    return run(after);
  };
  return (job) => { if (busy) { next = job; return undefined; } return run(job); };
}
