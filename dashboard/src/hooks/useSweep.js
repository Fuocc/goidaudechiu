import { useEffect, useRef, useState } from 'react';
import { ROW, START, calm, endOf } from '../components/motion/sweepMotion';

/**
 * Những chỗ đang có màu chạy qua (Sweep.jsx).
 * light([{ key, value, ...thêm }]): thắp theo thứ tự; giảm chuyển động thì không làm gì và trả false.
 * of(key, value): { delay, run, ... } nếu chỗ đó đang sáng cho đúng giá trị này. Hoàn tác làm giá trị đổi thì tự tắt.
 */
export function useSweep() {
  const [on, setOn] = useState({});
  const timer = useRef(0), run = useRef(0), end = useRef(0); // end: lúc dòng cuối cùng tắt hẳn
  useEffect(() => () => clearTimeout(timer.current), []);
  const stop = () => { clearTimeout(timer.current); end.current = 0; setOn(now => (Object.keys(now).length ? {} : now)); };
  const light = (rows) => {
    if (calm() || !rows.length) return false;
    const id = ++run.current;
    setOn(now => ({ ...now, ...Object.fromEntries(rows.map((r, i) => [r.key, { ...r, run: id, delay: START + i * ROW }])) }));
    clearTimeout(timer.current);
    const now = performance.now();
    end.current = endOf(end.current, now, rows.length); // khách gắn xong sau thì không cắt ngắn mấy dòng đang chạy
    timer.current = setTimeout(() => setOn({}), end.current - now + 80);
    return true;
  };
  return { light, stop, of: (key, value) => (on[key]?.value === value ? on[key] : null) };
}
