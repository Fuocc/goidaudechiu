// Lưu khách mới (C1, #56): dò số trùng trước, có giờ chờ, bấm lại không tạo khách hai lần. Không đụng trang.
import { within } from '../../utils/timeLimit.js';
import { phoneQuery, samePhone } from './customerForm.js';
import { normalize } from './serviceList.js';

/**
 * find(đuôi số, signal) → danh sách khách; create(dữ liệu, signal) → khách vừa tạo;
 * ask(khách trùng số) → 'use' (chọn khách này) | 'new' (vẫn tạo mới) | null (đóng khay).
 * Trả hàm save(dữ liệu) → { customer } | { customer, existing: true } khách có sẵn mà người dùng chọn | { unsure: true } hết giờ, chưa rõ đã lưu chưa | {} không làm gì. Máy chủ báo lỗi → ném lỗi.
 * Lần lưu nào chưa chắc máy chủ đã nhận thì lần sau phải dò được số rồi mới tạo.
 * Mỗi lần mở form dùng một saver mới: nó nhớ lần lưu trước còn chưa rõ và các khách đã trả lời "Vẫn tạo mới".
 */
export function createSaver({ find, create, ask, limit = 12000, lookupLimit = 4000 }) {
  let unsurePhone = null;
  const known = new Set();

  return async function save(data) {
    const unsure = unsurePhone === data.phone;
    const t0 = Date.now();
    let same;
    try {
      const rows = await within(lookupLimit, signal => find(phoneQuery(data.phone), signal));
      same = rows.filter(c => samePhone(c.phone, data.phone) && !known.has(c.id));
    } catch {
      // Lần trước có thể đã lưu rồi: không dò được thì không tạo mò. Lần đầu thì lưu như thường.
      if (unsure) return { unsure: true };
      same = [];
    }
    const left = limit - (Date.now() - t0);

    const saved = unsure && same.find(c => normalize(c.name) === normalize(data.name));
    if (saved) return { customer: saved };
    if (same.length) {
      const answer = await ask(same[0]);
      if (answer === 'use') return { customer: same[0], existing: true };
      if (answer !== 'new') return {};
      same.forEach(c => known.add(c.id));
    }

    try {
      return { customer: await within(left, signal => create(data, signal)) };
    } catch (err) {
      // Hết giờ, rớt mạng (không có mã trả lời) hay cổng mạng báo lỗi: máy chủ có thể đã lưu rồi
      if (err.slow || !err.status || err.status >= 500) unsurePhone = data.phone;
      if (!err.slow) throw err;
      return { unsure: true };
    }
  };
}
