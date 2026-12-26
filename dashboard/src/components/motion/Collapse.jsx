import { useLayoutEffect, useRef, useState } from 'react';
import { setCollapsed } from './collapseMotion';

// Phần đóng / mở dùng chung trên điện thoại (docs/ui-motion.md › Open and close). Tiêu đề đặt aria-expanded và aria-controls={id}.
// Khung ngoài chỉ có chiều cao; mọi khoảng cách, kể cả khoảng với tiêu đề và đệm dưới của phần, nằm ở innerClass.
// Nhờ vậy cả phần lớn lên một lần: không có gap / padding bật tắt ở đầu hay cuối, và flex không ép dẹp vạch hay nút bên trong.
export default function Collapse({ id, open, className, innerClass, ms, onClosed, children }) {
  const box = useRef(null);
  const [startClosed] = useState(!open); // từ đó về sau setCollapsed giữ hidden, React không đụng vào
  const was = useRef(open);
  useLayoutEffect(() => {
    if (was.current === open) return;
    was.current = open;
    setCollapsed(box.current, !open, { ms, onClosed });
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div ref={box} id={id} className={className} hidden={startClosed}>
      <div className={innerClass}>{children}</div>
    </div>
  );
}
