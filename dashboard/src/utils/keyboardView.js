// Bàn phím ảo trên điện thoại: phần tính toán, không đụng trang. Phần gắn vào màn hình ở hooks/useKeyboardView.js.

// Bàn phím thấp nhất cũng hơn 200px; thanh địa chỉ thu / hiện chỉ đổi khoảng 50–100px
const KEYBOARD_MIN = 150;
const GAP = 16;

export const isKeyboardOpen = ({ typing, full, view }) => typing && full - view >= KEYBOARD_MIN;

// Chiều cao màn khi chưa có bàn phím. prev = { width, full } lần trước; xoay máy (đổi bề ngang) thì tính lại.
// typing = có ô nào trên trang đang được gõ; settled = đã thôi gõ một lúc.
export function fullHeight(prev, { width, view, typing, settled = false }) {
  const same = prev?.width === width;
  // Vừa thôi gõ mà màn còn thấp hẳn = bàn phím đang đóng dở, giữ số cũ. Để lâu vẫn thấp thì là chiều cao thật (chia đôi màn hình)
  const keep = same && (typing || (!settled && prev.full - view >= KEYBOARD_MIN)) ? prev.full : 0;
  return { width, full: Math.max(view, keep) };
}

// Màn thấp (máy nằm ngang, chia đôi màn hình): đầu trang của Chỉnh lịch gọn lại còn một hàng.
// Xét theo chiều cao khi KHÔNG có bàn phím, nên bàn phím mở trên máy đứng không làm nó đổi giữa lúc gõ.
export const isLowScreen = full => full < 480;

// Cuộn thêm bao nhiêu để ô nằm trọn giữa viewTop và viewBottom. Ô cao hơn chỗ trống → ưu tiên mép trên.
export function scrollDelta({ top, bottom, viewTop, viewBottom }) {
  const over = bottom + GAP - viewBottom;
  const room = top - GAP - viewTop;
  return over > 0 ? Math.min(over, room) : Math.min(room, 0);
}

// Phần của ô phải thấy được: cả ô nếu vừa chỗ trống (room); ô nhiều dòng cao hơn thì chỉ quanh dòng đang gõ.
// text = { top, bottom, line, at } của chữ trong ô nhiều dòng: line = chiều cao một dòng, at = con trỏ ở khoảng nào (0 đầu – 1 cuối).
export function typingBox({ top, bottom, room, text }) {
  if (!text || bottom - top + 2 * GAP <= room) return { top, bottom };
  const y = text.top + text.at * (text.bottom - text.top);
  return { top: Math.max(text.top, y - 2 * text.line), bottom: Math.min(text.bottom, y + 2 * text.line) };
}

export const guessKeyboard = ({ last, full }) => last || Math.round(full * 0.45);

// Phần cuộn thêm chừng này ở đáy để ô cuối lên khỏi bàn phím mà không dư khoảng trắng
export const keyboardPadding = keyboard => keyboard + GAP;
