import { useLayoutEffect, useRef } from 'react';
import { toast, cssTransition } from 'react-toastify';
import { ArrowUDownLeft } from '@phosphor-icons/react';
import { toastDuration } from '../pages/bookings/autoSave';
import { dragOffset, lockAxis, swipeEnd } from './toastSwipe';
import { restack, watchStack } from './toastStack';

const slide = cssTransition({ enter: 'b2-enter', exit: 'b2-exit', collapseDuration: 300 });
const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const EASE = 'cubic-bezier(.3, .75, .1, 1)';

// Thông báo B2 (Figma 58755:1406): chữ, và nút "Hoàn tác" nếu có.
// Vuốt lên hoặc sang ngang để đóng; vuốt chưa đủ thì bật về chỗ cũ.
// Nhiều thông báo thì xếp chồng (toastStack.js): mới nhất nằm trên, cái cũ tự hết giờ riêng.
function B2Toast({ text, onAction, onPress, actionLabel, firm, closeToast }) {
  const drag = useRef(null);
  const swiped = useRef(false);
  const self = useRef(null);
  useLayoutEffect(() => {
    const box = self.current?.closest('.Toastify__toast-container');
    watchStack(box);
    restack(box);
  }, []);

  const onDown = (e) => {
    if (e.button > 0) return;
    swiped.current = false;
    drag.current = { x0: e.clientX, y0: e.clientY, t0: performance.now(), axis: null, dx: 0, dy: 0, id: e.pointerId,
      el: e.currentTarget.closest('.Toastify__toast'), from: e.currentTarget };
  };
  const onMove = (e) => {
    const d = drag.current;
    if (!d || !d.el) return;
    d.dx = e.clientX - d.x0; d.dy = e.clientY - d.y0;
    if (!d.axis) {
      d.axis = lockAxis(d.dx, d.dy);
      if (!d.axis) return;
      swiped.current = true;
      d.el.style.transition = 'none';
      try { d.from.setPointerCapture(d.id); } catch { /* không sao */ }
    }
    const o = dragOffset(d.axis, d.dx, d.dy, firm);
    const fade = d.axis === 'x' ? Math.abs(o.x) / d.el.offsetWidth : Math.max(0, -o.y) / 80;
    d.el.style.transform = `translate(${o.x}px, ${o.y}px)`;
    d.el.style.opacity = String(Math.max(0.2, 1 - fade));
  };
  const onUp = (e) => {
    const d = drag.current;
    drag.current = null;
    if (!d || !d.el || !d.axis) return;
    const el = d.el;
    // Máy ngắt giữa chừng (pointercancel) không phải là thả tay: chỉ bật về, không đóng
    const dir = e.type === 'pointercancel' ? null : swipeEnd({ axis: d.axis, dx: d.dx, dy: d.dy, ms: performance.now() - d.t0, width: el.offsetWidth, firm });
    el.style.transition = reducedMotion() ? 'none' : `transform .26s ${EASE}, opacity .26s ${EASE}`;
    if (!dir) { el.style.transform = ''; el.style.opacity = ''; return; }
    const w = el.offsetWidth + 48;
    const [x, y] = dir === 'left' ? [-w, 0] : dir === 'right' ? [w, 0] : [0, -(el.offsetHeight + 80)];
    el.style.transform = `translate(${x}px, ${y}px)`;
    el.style.opacity = '0';
    // Hiệu ứng thoát của thông báo bắt đầu từ chỗ đã vuốt tới (không bật về giữa)
    el.style.setProperty('--b2-x', `${x}px`); el.style.setProperty('--b2-y', `${y}px`); el.style.setProperty('--b2-o', '0');
    // Cái cũ kế tiếp lên trên ngay lúc vuốt đi, không đợi hiệu ứng thoát xong
    el.dataset.b2Gone = '1';
    setTimeout(() => closeToast?.(), reducedMotion() ? 0 : 240);
  };
  // Vừa vuốt xong thì không tính là bấm (không đóng / không hoàn tác nhầm)
  const onClickCapture = (e) => { if (swiped.current) { e.stopPropagation(); e.preventDefault(); swiped.current = false; } };

  const action = typeof onAction === 'function';
  return (
    <div ref={self} className="b2-toast-in" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
      onClickCapture={onClickCapture}>
      <p className="b2-toast-t">{text}</p>
      {action && (
        <button type="button" className="b2-toast-b tap tap-light"
          onClick={e => { e.stopPropagation(); onPress(); closeToast?.(); onAction(); }}>
          <ArrowUDownLeft size={20} color="#fff" /><span>{actionLabel}</span>
        </button>
      )}
    </div>
  );
}

// toastId: cùng một lỗi lặp lại chỉ hiện một lần; autoClose: thời gian hiện riêng (ms), false = tự tắt bằng phoneToast.dismiss(id)
// firm: vuốt ngang chỉ bật về, chỉ hất lên rõ ràng mới đóng (toastSwipe.js)
// onClose({ acted }): báo ngay khi thông báo bắt đầu tắt; acted = tắt vì bấm nút (báo trước khi gọi onAction)
function build(text, { onAction, actionLabel = 'Hoàn tác', toastId, autoClose, firm, onClose } = {}) {
  const action = typeof onAction === 'function';
  let acted = false;
  const render = ({ closeToast }) => (
    <B2Toast text={text} onAction={onAction} onPress={() => { acted = true; }} actionLabel={actionLabel} firm={firm} closeToast={closeToast} />
  );
  return [render, { position: 'top-center', transition: slide, className: 'b2-toast', icon: false, closeButton: false,
    hideProgressBar: true, draggable: false, closeOnClick: !action, autoClose: autoClose ?? toastDuration(text, { action }),
    ...(toastId ? { toastId } : {}), ...(onClose ? { onClose: () => onClose({ acted }) } : {}) }];
}
export const phoneToast = (text, options) => toast(...build(text, options));
phoneToast.dismiss = id => toast.dismiss(id);
// Đổi câu của thông báo đang mở. delay: undefined = đổi ngay (mặc định thư viện chờ 100ms, thông báo vừa đóng có thể hiện lại)
phoneToast.update = (id, text, options) => {
  const [render, rest] = build(text, options);
  toast.update(id, { render, ...rest, delay: undefined });
};

export const undoToast = (text, onUndo) => phoneToast(text, { onAction: onUndo });
