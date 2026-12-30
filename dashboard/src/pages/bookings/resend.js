// Gửi lại ghi chú / tên khách mà lần trước lưu không thành: chỉ gửi khi máy chủ còn giữ đúng giá trị lúc bắt đầu gõ,
// để không đè lên bản mới hơn của máy khác (hoặc đổi tên hồ sơ của một khách khác vừa được gắn vào lịch).
// Khách có tên riêng thì không tính tên trong hồ sơ: hồ sơ khách đặt đổi tên không phải là sửa khách này
export const valueOf = (kind, b) => (kind === 'notes' ? [b.notes || '']
  : [b.customer_id || b.customers?.id || '', b.temporary_name || '', b.temporary_name ? '' : b.customers?.name || '']);
export const sameValue = (a, b) => a.every((v, i) => v === b[i]);

// Giá trị của từng lịch (cả nhóm: mọi khách) trước lần gửi đầu → Map(id → giá trị)
export const seenValues = (bookings, kind) => new Map(bookings.map(b => [b.id, valueOf(kind, b)]));

// Tên gõ tay là cho khách đang hiện lúc bắt đầu gõ (start; không có thì from = lịch lúc gửi). Tới lượt lưu mà lịch bk đã là của khách khác → true
export function movedOn(start, from, bk) {
  const now = valueOf('contact', bk)[0];
  return !!now && now !== (start?.get(bk.id) || valueOf('contact', from))[0];
}

// Cũng giá trị đó, gửi kèm lệnh lưu để máy chủ so ngay trước khi ghi (409 FIELD_CHANGED)
export const seenOf = (seen, kind) => [...seen].map(([id, [a, temporary_name, customer_name]]) => (
  kind === 'notes' ? { id, notes: a } : { id, customer_id: a, temporary_name, customer_name }));
export const seenList = (bookings, kind) => seenOf(seenValues(bookings, kind), kind);

// Giá trị mà chữ này thay: lúc bắt đầu gõ (start), kể cả khi giữa chừng danh sách đã tải về bản khác mà người gõ chưa thấy.
// Trên màn đang là bản do chính máy này lưu / hoàn tác → theo bản đó. Không có start → theo màn.
export function seenFrom(start, onScreen, kind, own) {
  const now = seenValues(onScreen, kind);
  if (!start) return now;
  const mine = new Set(onScreen.filter(b => own.has(kind, b)).map(b => b.id));
  return new Map([...start].map(([id, v]) => [id, mine.has(id) ? now.get(id) : v]));
}

// "Hoàn tác" ghi chú / tên: chỉ được thay bản mà lần lưu đó để lại (after), hoặc bản mới hơn của chính máy này.
// current = lịch trên máy lúc bấm: có thể đã tải về bản của máy khác, nên không dùng làm mốc
export const undoSeen = (after, current, kind, own) => seenOf(seenFrom(seenValues([after], kind), [current], kind, own), kind);

/**
 * rows = các lịch vừa đọc lại từ máy chủ; payload = phần định gửi (contactSave).
 * sent = các phần đã gửi mà không có trả lời: máy chủ có thể đã lưu, nên vẫn là bản của mình.
 * own = các bản máy này vừa lưu / hoàn tác (ownSaves), cũng là của mình.
 * → 'send' (còn như cũ, hoặc là bản mình đã gửi) | 'saved' (lần trước đã lưu, chỉ là không kịp trả lời) | 'changed' (đã sửa ở nơi khác, hoặc nhóm khác người)
 */
export function resendState({ kind, seen, sent = [], rows, payload, own }) {
  const { changed, joined, left } = groupDiff({ kind, seen, sent, rows, payload, own });
  if (joined.length || left) return 'changed';
  if (rows.every(b => holds(kind, b, payload))) return 'saved';
  return changed.length ? 'changed' : 'send';
}
// Lịch đang mang đúng phần p (đã gửi, hoặc định gửi)
function holds(kind, b, p) {
  const now = valueOf(kind, b);
  if (kind === 'notes') return now[0] === (p.notes || '');
  return now[0] === (p.customer_id || '') && now[1] === (p.temporary_name || '')
    && (!p.customer_update || now[2] === p.customer_update.name);
}
// Khác gì so với lúc bắt đầu gõ: changed = khách đã được sửa ở nơi khác, joined = khách mới vào nhóm, left = có khách rời nhóm
export function groupDiff({ kind, seen, sent = [], rows, payload, own }) {
  const ours = b => [payload, ...sent].some(p => holds(kind, b, p)) || !!own?.has(kind, b);
  const here = new Set(rows.map(b => b.id));
  return {
    changed: rows.filter(b => seen.has(b.id) && !ours(b) && !sameValue(valueOf(kind, b), seen.get(b.id))).map(b => b.id),
    joined: rows.filter(b => !seen.has(b.id)).map(b => b.id),
    left: [...seen.keys()].some(id => !here.has(id))
  };
}

// Lấy đúng ô bị từ chối từ dòng vừa đọc ở máy chủ, mọi ô khác của lịch trên máy giữ nguyên
export const mergeSaved = (kind, booking, row) => ({
  ...booking,
  ...(kind === 'notes' ? { notes: row.notes } : { customer_id: row.customer_id || null, customers: row.customers || null, temporary_name: row.temporary_name || null })
});

// attempt của một ô: start = giá trị lúc bắt đầu gõ; seen + sent của lần chưa thành. Lưu xong, bị từ chối, hoặc bắt đầu gõ lại từ bản đang hiện → quên
export const forgetTry = (attempt) => { if (attempt) Object.assign(attempt, { seen: null, sent: [], held: false }); };
