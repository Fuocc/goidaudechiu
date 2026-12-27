// Gửi check-in có giờ chờ (12 giây, như lưu khách mới #56). Không có trả lời thì xem lại lịch đã lưu chưa, không bao giờ gửi mò lần hai.
import { within } from '../../utils/timeLimit.js';

// Lời báo khi check-in không thành
export const checkInProblem = (err, name) => {
  if (err.changed) return `Lịch của ${name} vừa thay đổi, chưa check-in. Xem lại rồi bấm nhé`;
  if (err.unsure) return `Mạng chậm, chưa rõ ${name} đã check-in chưa. Bấm lại để kiểm tra`;
  // Lời của máy chủ chỉ dùng khi nó từ chối bằng tiếng Việt; lỗi 5xx, trang lỗi HTML hay câu tiếng Anh thì nói lời của app
  const said = !err.slow && !(err.status >= 500) && /[^\x00-\x7f]/.test(err.message || '');
  return said ? err.message : `Chưa check-in được ${name}, vui lòng thử lại`;
};

// Lịch trên máy đã cũ (người khác vừa đổi, đã xong / hủy, đã bị xóa) → màn phải tải lại, không chờ tin realtime
export const needsReload = (err) => !!err.changed || err.status === 404 || ['BOOKING_CHANGED', 'NOT_WAITING'].includes(err.data?.code);

// Mỗi lịch nhiều nhất một thông báo lỗi: lỗi mới thay lỗi cũ, check-in được rồi thì gỡ. Nằm ngoài trang nên rời Home vẫn nhớ
export function createProblems({ show, dismiss }) {
  const shown = new Map(); // id lịch → id thông báo
  const clear = ids => ids.forEach(id => { if (shown.has(id)) { dismiss(shown.get(id)); shown.delete(id); } });
  return { clear, show(id, text) { clear([id]); shown.set(id, show(text)); } };
}

/**
 * look(booking, signal) → các lịch của ngày đó. Trả hàm sendCheckIn(booking, guests, send); guests = các lịch của lần này, đúng như lúc bấm:
 * → kết quả của máy chủ, hoặc { bookings, checked_in } nếu xem lại thấy đã lưu (không có undo vì máy chủ chưa kịp trả).
 * Ném lỗi: của máy chủ (có status); slow = quá giờ / đứt mạng và chưa lưu; unsure = không xem lại được nên chưa rõ;
 * changed = lịch đã khác lúc bấm (xong, hủy, dời, xóa) nên không gửi nữa.
 * Cả nhóm mà máy khác vừa check-in riêng một khách: gửi lại một lần cho người còn chờ. Lỗi 5xx không chắc là chưa lưu → cũng xem lại.
 */
export function createSender({ look, limit = 12000, lookLimit = 4000 }) {
  const open = new Set(); // lịch có lần gửi trước chưa rõ kết cục (cả các khách cùng lần đó)
  const settle = guests => guests.forEach(b => open.delete(b.id));

  const saved = async (booking, guests) => {
    let rows;
    try {
      rows = await within(lookLimit, signal => look(booking, signal));
    } catch {
      throw Object.assign(new Error('unsure'), { unsure: true });
    }
    const now = new Map(rows.map(b => [b.id, b]));
    const waits = b => now.get(b.id)?.status === b.status;
    const came = b => now.get(b.id)?.status === 'arrived';
    // Máy chủ check-in cả nhóm một lần hoặc không ai. Người đã tới, người còn chờ → máy khác vừa check-in riêng một khách,
    // còn lệnh của mình chưa được lưu: những người còn chờ vẫn phải gửi
    // (người vừa bị hủy / đã xong thì máy chủ tự bỏ qua, người vừa dời ngày thì máy chủ từ chối và nói rõ)
    if (guests.some(came) && guests.some(waits)) return 'rest';
    if (now.get(booking.id)?.status !== 'arrived') {
      if (guests.every(b => now.get(b.id)?.status === b.status)) return null; // vẫn chờ
      throw Object.assign(new Error('changed'), { changed: true });
    }
    settle(guests);
    const bookings = guests.map(b => now.get(b.id)).filter(b => b?.status === 'arrived');
    return { bookings, checked_in: bookings.length };
  };

  // Gửi lại đúng một lần cho người còn chờ (máy chủ tự bỏ qua người đã tới, nên lệnh cũ có tới trễ cũng không check-in hai lần)
  const sendRest = async (guests, send) => {
    try {
      const result = await within(limit, send);
      settle(guests);
      return result;
    } catch (err) {
      if (err.status && err.status < 500) { settle(guests); throw err; }
      throw Object.assign(new Error('unsure'), { unsure: true }); // lần bấm sau xem lại trước
    }
  };

  return async function sendCheckIn(booking, guests, send) {
    if (guests.some(b => open.has(b.id))) {
      const done = await saved(booking, guests);
      if (done && done !== 'rest') return done;
    }
    guests.forEach(b => open.add(b.id));
    try {
      const result = await within(limit, send);
      settle(guests);
      return result;
    } catch (err) {
      if (err.status && err.status < 500) { settle(guests); throw err; }
      const done = await saved(booking, guests);
      if (done === 'rest') return sendRest(guests, send);
      if (done) return done;
      throw err.status ? err : Object.assign(err, { slow: true });
    }
  };
}
