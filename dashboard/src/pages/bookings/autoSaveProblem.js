import { describeError } from '../../utils/notify.js';
import { undoneToast } from './autoSave.js';

// Lời báo khi tự lưu tên / ghi chú / khách đặt không thành (Bookings.jsx › autoSaveContact).
// Không có nút gửi lại: thông báo có thể nằm đó rất lâu, gửi lại lúc đó dễ đè lên bản mới hơn của máy khác.
// lost = đã rời màn có chữ vừa gõ → ghi chữ đó vào thông báo để người dùng gõ lại được.
export function autoSaveProblem(err, change, who, { lost = false } = {}) {
  const what = (change.notes !== undefined ? 'ghi chú' : change.name !== undefined ? 'tên khách' : 'khách đặt') + (who ? ` của ${who}` : '');
  const typed = lost && (change.notes ?? change.name);
  const tail = typed ? `: “${typed}”` : '';
  if (err.slow) return `Mạng chậm, chưa rõ ${what} đã lưu chưa${tail}`;
  // Lời của máy chủ chỉ dùng khi nó từ chối bằng tiếng Việt (như check-in, checkInSend.js)
  const said = err.status < 500 && /[^\x00-\x7f]/.test(err.message || '');
  return `${said ? (tail ? err.message.trim().replace(/\.$/, '') : err.message) : `Chưa lưu được ${what}`}${tail}`;
}

// Gửi lại nhưng ô đó đã được sửa ở nơi khác (resend.js) → không lưu, ghi lại chữ vừa gõ
const fieldOf = (change, who) => `${change.notes !== undefined ? 'Ghi chú' : 'Tên khách'}${who ? ` của ${who}` : ''}`;
export function autoSaveChanged(change, who) {
  const typed = change.notes ?? change.name;
  return `${fieldOf(change, who)} vừa được sửa ở nơi khác nên chưa lưu${typed ? `: “${typed}”` : ''}`;
}

// Như trên, nhưng người dùng đã gõ tiếp trong lúc kiểm tra: chữ ở lại trong ô, rời ô thì lưu như một lần sửa mới
// → nói bản mới là gì để biết mình sắp thay nó
export function autoSaveNewer(change, who, newer) {
  return `${fieldOf(change, who)} vừa được ${newer ? `sửa ở nơi khác thành “${newer}”` : 'xóa ở nơi khác'}. Chữ bạn đang gõ vẫn còn trong ô`;
}

// Lưu cả nhóm bị từ chối: nói đúng khách nào có ghi chú / tên mới và ghi lại nguyên văn (có thể là dị ứng), để không ai bị đè mà không biết.
// changes = [{ name, value }]; moved = nhóm có khách vào hoặc rời; kept = chữ còn trong ô (chỉ lưu khi sửa tiếp, rời ô không thì không)
export function autoSaveGroupChanged(change, { changes = [], moved = false, text, kept }) {
  const field = change.notes !== undefined ? 'Ghi chú' : 'Tên khách';
  const [first] = changes;
  const what = !first ? ''
    : changes.length > 1 ? `${field} của ${changes.length} khách vừa được sửa ở nơi khác (${changes.map(c => `${c.name}: ${c.value ? `“${c.value}”` : 'đã xóa'}`).join(', ')})`
      : moved ? `${field} của ${first.name} ở nơi khác là “${first.value}”`
        : `${field} của ${first.name} vừa được ${first.value ? `sửa ở nơi khác thành “${first.value}”` : 'xóa ở nơi khác'}`;
  return [moved && 'Nhóm vừa có khách vào hoặc rời', what, `Chưa lưu cho cả nhóm${text ? `: “${text}”` : ''}`, kept && 'Muốn lưu thì sửa tiếp trong ô'].filter(Boolean).join('. ');
}

// "Hoàn tác" không thành
export function undoProblem(err) {
  const code = err?.status === 409 ? err.data?.code : null;
  const why = code === 'BOOKING_CONFLICT' ? 'giờ cũ đã có lịch khác'
    : code === 'BOOKING_CHANGED' ? 'lịch vừa được đổi ở nơi khác'
    : code === 'FIELD_CHANGED' ? 'phần này vừa được sửa ở nơi khác' : describeError(err);
  return `Không hoàn tác được: ${why}`;
}

// "Hoàn tác" một dòng gõ ở Lịch nhóm, từng khách một (Bookings.jsx › undoGuestCodes).
// kept = [{ guest, err }] khách không trả được; left = khách còn lại khi mất mạng (err), thông báo đó có nút "Hoàn tác" cho họ
export function guestsUndone({ guests = [], result = {}, undone = [], kept = [], left, contact, err }) {
  const taken = kept.filter(k => k.err.data?.code === 'BOOKING_CONFLICT').map(k => k.guest), changed = kept.map(k => k.guest).filter(g => !taken.includes(g));
  const listed = guests => (guests.length > 2 ? `${guests.length} khách` : guests.map(g => g.name).join(' và '));
  const busy = taken.length ? `Giờ cũ của ${listed(taken)} đã có lịch khác nên giữ nguyên` : '';
  if (left) {
    const why = err?.status ? 'Máy chủ đang lỗi' : 'Mất mạng';
    return [`${why}, chưa hoàn tác được${left.length && !contact ? ` cho ${listed(left)}` : ''}`, changed.length && `${listed(changed)} đã được sửa sau đó nên giữ nguyên`, busy].filter(Boolean).join('. ');
  }
  if (kept.length && !undone.length && !contact) return kept.length === 1 ? undoProblem(kept[0].err) : ['Không hoàn tác được', changed.length && `${listed(changed)} đã được sửa sau đó`, busy].filter(Boolean).join('. ');
  const names = new Map(guests.map(g => [g.before.id, g.name]));
  return [undoneToast({ ...result, skipped: [...new Set([...(result.skipped || []), ...changed.map(g => g.before.id)])] }, names), busy].filter(Boolean).join('. ');
}
