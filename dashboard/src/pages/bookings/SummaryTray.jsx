import { useLayoutEffect, useRef, useState } from 'react';

// Dòng tóm tắt trên nút dưới cùng (Figma S4): hiện thì trượt mở chiều cao tại chỗ, ẩn thì thu lại.
const APP = 'cubic-bezier(.3,.75,.1,1)';
const reduced = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export default function SummaryTray({ show, children }) {
  const ref = useRef(null);
  const [mounted, setMounted] = useState(show);
  const first = useRef(true);

  if (show && !mounted) setMounted(true);

  useLayoutEffect(() => {
    const el = ref.current;
    if (first.current) { first.current = false; return; }
    if (!el || reduced()) { if (!show) setMounted(false); return; }
    const h = el.scrollHeight;
    const open = [{ height: '0px', marginBottom: '0px', opacity: 0 }, { height: `${h}px`, marginBottom: '16px', opacity: 1 }];
    const a = el.animate(show ? open : open.slice().reverse(), { duration: 420, easing: APP });
    if (!show) a.onfinish = () => setMounted(false);
  }, [show]);

  if (!mounted) return null;
  return <div ref={ref} className="ss-sum" style={{ marginBottom: 16 }}>{children}</div>;
}
