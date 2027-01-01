import { useEffect, useRef, useState } from 'react';
import { backSupported, useBackClose } from '../../hooks/useBackClose';
import { LEVEL } from '../../utils/backLayers';

const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// Khay dưới cùng theo Figma (khung "Action bar"): tay kéo, biểu tượng + tiêu đề, nội dung, các nút.
// Kéo tay kéo / tiêu đề xuống để đóng. open = đang mở; onClose() khi bấm nền, kéo xuống, Esc hoặc quay lại (Android).
// actions: [{ key, label, primary, disabled }]; bấm → onAction(key).
export default function EditSheet({ open, onClose, icon, title, subtitle, children, actions = [], onAction, label }) {
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);
  const sheetRef = useRef(null);
  const drag = useRef(null);

  // Giữ khay trên trang tới khi trượt xuống xong
  useEffect(() => {
    if (open) {
      setMounted(true);
      const id = requestAnimationFrame(() => requestAnimationFrame(() => setShown(true)));
      return () => cancelAnimationFrame(id);
    }
    setShown(false);
    const t = setTimeout(() => setMounted(false), reducedMotion() ? 0 : 420);
    return () => clearTimeout(t);
  }, [open]);

  useBackClose(open, onClose, LEVEL.sheet);
  useEffect(() => {
    if (!open || backSupported()) return;
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose?.(); } };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [open, onClose]);

  if (!mounted) return null;

  const onDown = (e) => {
    const el = sheetRef.current;
    if (!el) return;
    drag.current = { y0: e.clientY, t0: performance.now(), dy: 0 };
    el.style.transition = 'none';
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* không sao */ }
  };
  const onMove = (e) => {
    const d = drag.current; const el = sheetRef.current;
    if (!d || !el) return;
    d.dy = Math.max(0, e.clientY - d.y0);
    el.style.transform = `translateY(${d.dy}px)`;
  };
  const onUp = () => {
    const d = drag.current; const el = sheetRef.current;
    drag.current = null;
    if (!d || !el) return;
    el.style.transition = '';
    el.style.transform = '';
    const speed = d.dy / Math.max(1, performance.now() - d.t0);
    if (d.dy > 110 || (d.dy > 40 && speed > 0.6)) onClose?.();
  };

  const dragProps = { onPointerDown: onDown, onPointerMove: onMove, onPointerUp: onUp, onPointerCancel: onUp };

  return (
    <div className={`ebs-ov ${shown ? 'open' : ''}`} onClick={() => onClose?.()}>
      <div className="ebs" ref={sheetRef} role="dialog" aria-modal="true" aria-label={label || title}
        onClick={e => e.stopPropagation()}>
        <div className="ebs-grip" {...dragProps}><span /></div>
        <div className="ebs-wrap">
          <div className="ebs-content">
            {(icon || title) && (
              <div className="ebs-head" {...dragProps}>
                {icon && <span className="ebs-ic">{icon}</span>}
                <div className="ebs-titles">
                  {title && <h3 className="ebs-title">{title}</h3>}
                  {subtitle && <div className="ebs-sub">{subtitle}</div>}
                </div>
              </div>
            )}
            {children}
          </div>
          {actions.length > 0 && (
            <div className="ebs-cta">
              {actions.map(a => (
                <button key={a.key} type="button" disabled={a.disabled}
                  className={`ebs-btn tap ${a.primary ? 'primary tap-light' : ''} ${a.round ? 'round' : ''}`}
                  onClick={() => onAction?.(a.key)}>
                  {a.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// Các dòng có chấm đầu dòng: chữ xám + phần đậm (Figma: "Đổi 3:20 PM sang **5:30 PM**").
// Chấm tự vẽ (edit-booking.css); role: bỏ list-style thì Safari không còn đọc là danh sách
export const SheetLines = ({ lines }) => (
  <ul role="list">
    {lines.map(({ lead, value }, i) => <li key={i}><span className="ebs-lead">{lead}</span>{value ? <> <b>{value}</b></> : null}</li>)}
  </ul>
);
