import { useLayoutEffect, useRef, useState } from 'react';

// Chữ đổi thì cuộn: chữ cũ trượt lên và mờ đi, chữ mới trượt lên từ dưới (docs/ui-motion.md)
const APP = 'cubic-bezier(.3,.75,.1,1)';
const reduced = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// node: cùng chữ đó nhưng có phần tô màu (số điện thoại vừa khớp); chữ cũ cuộn đi thì là chữ thường
// soft: đổi êm ngay tại chỗ thay vì cuộn (chữ đổi vì vừa Enter ở dòng tên của Chỉnh lịch)
export default function Roll({ text, node, className = '', soft = false }) {
  const [shown, setShown] = useState({ cur: text, prev: null, key: 0 });
  const curRef = useRef(null);
  const prevRef = useRef(null);

  if (text !== shown.cur) setShown(s => ({ cur: text, prev: soft ? null : s.cur, soft, key: s.key + 1 }));

  useLayoutEffect(() => {
    if (shown.soft && !reduced()) curRef.current?.animate?.({ opacity: [0.35, 1] }, { duration: 450, easing: 'ease-out' });
    if (shown.prev == null || reduced()) return;
    curRef.current?.animate([{ transform: 'translateY(100%)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 500, easing: APP });
    const out = prevRef.current?.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(-100%)', opacity: 0 }], { duration: 400, easing: APP, fill: 'forwards' });
    if (out) out.onfinish = () => setShown(s => (s.key === shown.key ? { ...s, prev: null } : s));
  }, [shown.key]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <span className={`roll ${className}`}>
      {shown.prev != null && !reduced() && <span ref={prevRef} aria-hidden="true">{shown.prev}</span>}
      <span key={shown.key} ref={curRef}>{node ?? shown.cur}</span>
    </span>
  );
}
