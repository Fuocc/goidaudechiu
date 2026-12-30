import { useLayoutEffect, useRef, useState } from 'react';
import { toast, cssTransition } from 'react-toastify';
import { ArrowUDownLeft } from '@phosphor-icons/react';
import { toastDuration } from '../pages/bookings/autoSave';
import { dragOffset, lockAxis, noticeTap, swipeEnd } from './toastSwipe';
import { createHold } from './toastHold';
import { restack, watchStack } from './toastStack';

const slide = cssTransition({ enter: 'b2-enter', exit: 'b2-exit', collapseDuration: 300 });
const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const EASE = 'cubic-bezier(.3, .75, .1, 1)';

// Đang chạy hiệu ứng thoát (hết giờ, hoặc bị đóng bằng code)
const leaving = el => !!el && (el.classList.contains('b2-exit') || el.dataset.b2Gone === '1');
// Hiệu ứng thoát (utils.css › b2-out) bắt đầu từ chỗ này
const exitFrom = (el, x, y, o) => { el.style.setProperty('--b2-x', `${x}px`); el.style.setProperty('--b2-y', `${y}px`); el.style.setProperty('--b2-o', String(o)); };

// Thông báo B2 (Figma 58755:1406): chữ, và nút "Hoàn tác" nếu có.
// Vuốt lên hoặc sang ngang để đóng; vuốt chưa đủ thì bật về chỗ cũ.
// Nhiều thông báo thì xếp chồng (toastStack.js): mới nhất nằm trên, cái cũ tự hết giờ riêng.
// Chữ dài quá 4 dòng (VD ghi chú chưa lưu được) thì gập lại, chạm vào mở hết tại chỗ, có nút "Đóng".
function B2Toast({ id, text, onAction, onPress, actionLabel, firm, copy, closeToast }) {
  const drag = useRef(null);
  const swiped = useRef(false);
  const self = useRef(null);
  useLayoutEffect(() => {
    const box = self.current?.closest('.Toastify__toast-container');
    watchStack(box);
    restack(box);
  }, []);
  const words = useRef(null);
  const [long, setLong] = useState(false);
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => { const el = words.current; if (!open) setLong(el.scrollHeight > el.clientHeight + 1); }, [text, open]);
  useLayoutEffect(() => { if (open) restack(self.current?.closest('.Toastify__toast-container')); }, [open]);
  // Đang đọc thì không tự tắt nữa. Tắt hẳn giờ chứ không tạm dừng: thư viện chạy lại giờ mỗi lần nhấc tay hoặc quay lại app
  const unfold = () => { toast.update(id, { autoClose: false, delay: undefined }); setOpen(true); };

  const onDown = (e) => {
    if (e.button > 0) return;
    swiped.current = false;
    const el = e.currentTarget.closest('.Toastify__toast');
    if (leaving(el)) return; // đang tự biến mất: vuốt theo sẽ làm nó nhảy
    toast.pause({ id }); // ngón tay còn đặt trên thông báo thì chưa hết giờ
    drag.current = { x0: e.clientX, y0: e.clientY, t0: performance.now(), axis: null, dx: 0, dy: 0, id: e.pointerId, el, from: e.currentTarget };
  };
  const onMove = (e) => {
    const d = drag.current;
    if (!d || !d.el) return;
    if (leaving(d.el)) { drag.current = null; return; } // bị đóng giữa lúc vuốt: để hiệu ứng thoát chạy tiếp từ chỗ đang đứng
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
    exitFrom(d.el, o.x, o.y, Math.max(0.2, 1 - fade));
  };
  const onUp = (e) => {
    const d = drag.current;
    drag.current = null;
    if (!d || !d.el) return;
    if (leaving(d.el)) return;
    if (!d.axis) { if (!open) toast.play({ id }); return; }
    const el = d.el;
    // Máy ngắt giữa chừng (pointercancel) không phải là thả tay: chỉ bật về, không đóng
    const dir = e.type === 'pointercancel' ? null : swipeEnd({ axis: d.axis, dx: d.dx, dy: d.dy, ms: performance.now() - d.t0, width: el.offsetWidth, firm });
    el.style.transition = reducedMotion() ? 'none' : `transform .26s ${EASE}, opacity .26s ${EASE}`;
    if (!dir) { el.style.transform = ''; el.style.opacity = ''; exitFrom(el, 0, 0, 1); if (!open) toast.play({ id }); return; }
    const w = el.offsetWidth + 48;
    const [x, y] = dir === 'left' ? [-w, 0] : dir === 'right' ? [w, 0] : [0, -(el.offsetHeight + 80)];
    el.style.transform = `translate(${x}px, ${y}px)`;
    el.style.opacity = '0';
    // Hiệu ứng thoát của thông báo bắt đầu từ chỗ đã vuốt tới (không bật về giữa)
    exitFrom(el, x, y, 0);
    // Cái cũ kế tiếp lên trên ngay lúc vuốt đi, không đợi hiệu ứng thoát xong
    el.dataset.b2Gone = '1';
    setTimeout(() => closeToast?.(), reducedMotion() ? 0 : 240);
  };
  // Vừa vuốt xong thì không tính là bấm (không đóng / không hoàn tác nhầm)
  const onClickCapture = (e) => {
    if (swiped.current) { e.stopPropagation(); e.preventDefault(); swiped.current = false; return; }
    if (e.target.closest?.('.b2-toast-b')) return;
    const does = noticeTap({ long, open, selecting: !!copy && !!window.getSelection?.().toString() });
    if (does !== 'pass') e.stopPropagation();
    if (does === 'open') unfold();
  };

  const action = typeof onAction === 'function';
  return (
    <div ref={self} className={`b2-toast-in${copy ? ' b2-copy' : ''}${open ? ' b2-open' : ''}`} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
      onClickCapture={onClickCapture}>
      <p ref={words} className="b2-toast-t" {...(long && !open ? { role: 'button', tabIndex: 0, 'aria-expanded': false,
        onKeyDown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); unfold(); } } } : {})}>{text}</p>
      {action && (
        <button type="button" className="b2-toast-b tap tap-light"
          onClick={e => { e.stopPropagation(); onPress(); closeToast?.(); onAction(); }}>
          <ArrowUDownLeft size={20} color="#fff" /><span>{actionLabel}</span>
        </button>
      )}
      {open && (
        <button type="button" className="b2-toast-b tap tap-light" onClick={e => { e.stopPropagation(); closeToast?.(); }}><span>Đóng</span></button>
      )}
    </div>
  );
}

// toastId: cùng một lỗi lặp lại chỉ hiện một lần; autoClose: thời gian hiện riêng (ms), false = tự tắt bằng phoneToast.dismiss(id)
// firm: vuốt ngang chỉ bật về, chỉ hất lên rõ ràng mới đóng (toastSwipe.js)
// copy: chữ của người dùng còn trong thông báo → nhấn giữ để chọn và sao chép được
// onClose({ acted }): báo ngay khi thông báo bắt đầu tắt; acted = tắt vì bấm nút (báo trước khi gọi onAction)
function build(text, { onAction, actionLabel = 'Hoàn tác', toastId, autoClose, firm, copy, onClose } = {}) {
  const action = typeof onAction === 'function';
  let acted = false;
  const render = ({ closeToast, toastProps }) => (
    <B2Toast id={toastProps?.toastId} text={text} onAction={onAction} onPress={() => { acted = true; }} actionLabel={actionLabel} firm={firm} copy={copy} closeToast={closeToast} />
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

// Thông báo có "Hoàn tác" không nằm đè lên form "Thêm khách hàng mới": form mở thì cất đi, đóng thì hiện lại (toastHold.js)
const hold = createHold({ show: (text, onUndo, onClose) => phoneToast(text, { onAction: onUndo, onClose }), hide: id => toast.dismiss(id) });
export const undoToast = hold.show;
export const holdUndoToasts = hold.start; // → hàm thôi cất
export const dropHeldUndo = hold.drop;
