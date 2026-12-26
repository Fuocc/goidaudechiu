// Phần chuyển động của Collapse.jsx (mọi chỗ đóng / mở trên điện thoại dùng component đó, không gọi thẳng file này).
// box: khung ngoài, KHÔNG có padding, gap hay flex: chiều cao của nó chạy từ 0 tới hết một lần, bên trong giữ nguyên bố cục.
// Ẩn hẳn bằng hidden khi đã đóng (không bấm được bằng Tab), nhưng chỉ sau khi khép xong.
const APP = 'cubic-bezier(.3,.75,.1,1)';
export const COLLAPSE_MS = 340;
const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const running = new WeakMap();

const look = (box) => {
  if (box.hidden) return { height: 0, opacity: 0 };
  const s = getComputedStyle(box);
  return { height: parseFloat(s.height) || 0, opacity: s.opacity === '' ? 1 : Number(s.opacity) };
};
const frame = ({ height, opacity }) => ({ height: `${height}px`, opacity });

// Nội dung đổi cỡ trong lúc đang mở (vạch xám thành dòng thật…): dời đích theo, giữ nguyên nhịp, để lúc xong không nhảy.
// Trình duyệt tự báo cỡ mới (ResizeObserver) nên vẫn không phải đo bố cục từng khung hình.
function follow(box, a, from, to) {
  const inner = box.firstElementChild;
  if (!inner || typeof ResizeObserver === 'undefined') return undefined;
  let first = null, last = null;
  const ro = new ResizeObserver(([{ contentRect: { height } }]) => {
    first ??= height; // lần báo đầu = cỡ lúc bắt đầu
    if (last !== null && Math.abs(height - last) > 0.5) a.effect?.setKeyframes([frame(from), frame({ ...to, height: to.height + height - first })]);
    last = height;
  });
  ro.observe(inner);
  return () => ro.disconnect();
}

export function setCollapsed(box, closing, { ms = COLLAPSE_MS, onClosed } = {}) {
  if (!box) return;
  // Đo đúng một lần lúc bấm; trong lúc chạy không đọc bố cục nữa (điện thoại chậm)
  const from = look(box); // bấm lại giữa chừng: đi tiếp từ chỗ đang đứng
  running.get(box)?.();
  running.delete(box);
  const rest = () => { box.style.overflow = ''; box.hidden = closing; if (closing) onClosed?.(); };
  if (reduced() || !box.animate) { rest(); return; }
  box.hidden = false;
  box.style.overflow = 'hidden';
  const to = closing ? { height: 0, opacity: 0 } : look(box);
  const a = box.animate([frame(from), frame(to)], { duration: ms, easing: APP });
  const unwatch = closing ? undefined : follow(box, a, from, to);
  running.set(box, () => { unwatch?.(); a.cancel(); });
  a.onfinish = () => { unwatch?.(); running.delete(box); rest(); };
}
