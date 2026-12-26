import { useState } from 'react';
import Collapse from '../../components/motion/Collapse';

// Dòng tóm tắt trên nút dưới cùng (Figma S4): hiện thì trượt mở chiều cao tại chỗ, ẩn thì thu lại rồi mới bỏ chữ.
export default function SummaryTray({ show, children }) {
  const [filled, setFilled] = useState(show);
  if (show && !filled) setFilled(true);
  return <Collapse open={show} ms={420} innerClass="ss-sum" onClosed={() => setFilled(false)}>{filled && children}</Collapse>;
}
