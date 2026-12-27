import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { backSupported, useBackClose } from '../../hooks/useBackClose';
import { LEVEL } from '../../utils/backLayers';
import { dayState, monthTitle, monthWeeks, monthsToShow, quickPicks } from './datePicker';
import { getLogicalDate } from './helpers';
import { toDateStr } from '../../utils/time';
import '../../styles/date-picker.css';

const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

// Khay "Chọn ngày" (Figma S6 · Select: Date), mở từ dòng ngày ở đầu S5.
// value = ngày đang chọn ('YYYY-MM-DD'). allowPast = lịch đã xong / đã hủy: ngày đã qua bấm được như thường
// và lịch có thêm 6 tháng trước; lịch sắp tới thì ngày đã qua xám, không bấm được.
// Chọn một ngày (hoặc lối tắt) → vòng chọn hiện lên rồi ~220ms sau onClose(ngày);
// kéo tay kéo / tiêu đề xuống, bấm nền tối, Esc hoặc quay lại (Android) → onClose(undefined). Không có nút X (chủ chốt 25/12);
// nút "Đóng" ẩn dành cho trình đọc màn hình và bàn phím, chỉ hiện khi bàn phím đi tới.
export default function DatePickerSheet({ open, value, allowPast = false, onClose }) {
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);
  const [sel, setSel] = useState(value);
  const [today, setToday] = useState(() => toDateStr(getLogicalDate()));
  const sheetRef = useRef(null);
  const monthsRef = useRef(null);
  const drag = useRef(null);
  const closing = useRef(0);

  // Giữ khay trên trang tới khi trượt xuống xong
  useEffect(() => {
    if (open) {
      setMounted(true);
      setSel(value);
      setToday(toDateStr(getLogicalDate()));
      const id = requestAnimationFrame(() => requestAnimationFrame(() => setShown(true)));
      return () => cancelAnimationFrame(id);
    }
    setShown(false);
    const t = setTimeout(() => setMounted(false), reducedMotion() ? 0 : 500);
    return () => clearTimeout(t);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => clearTimeout(closing.current), []);

  // Mở ra: tháng của ngày đang chọn nằm trên cùng
  useLayoutEffect(() => {
    if (!open || !mounted) return;
    const sc = monthsRef.current;
    const key = (value || today).slice(0, 7);
    const el = sc?.querySelector(`[data-month="${key}"]`);
    if (sc && el) sc.scrollTop = el.offsetTop - 24;
  }, [open, mounted]); // eslint-disable-line react-hooks/exhaustive-deps

  const dismiss = () => { clearTimeout(closing.current); closing.current = 0; onClose?.(undefined); };
  useBackClose(open, dismiss, LEVEL.sheet);
  useEffect(() => {
    if (!open || backSupported()) return;
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose?.(undefined); } };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [open, onClose]);

  if (!mounted) return null;

  const pick = (d) => {
    if (!d) return;
    setSel(d);
    clearTimeout(closing.current);
    closing.current = setTimeout(() => { closing.current = 0; onClose?.(d); }, 220);
  };

  const onDown = (e) => {
    const el = sheetRef.current;
    if (!el || e.target.closest('button')) return;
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
    if (d.dy > el.offsetHeight * 0.3 || (d.dy > 40 && speed > 0.6)) dismiss();
  };
  const dragProps = { onPointerDown: onDown, onPointerMove: onMove, onPointerUp: onUp, onPointerCancel: onUp };

  const opts = { today, selected: sel, allowPast };
  const months = monthsToShow({ today, selected: value, allowPast });

  return (
    <div className={`dps-ov ${shown ? 'open' : ''}`} data-pull="off" onClick={dismiss}>
      <div className="dps" ref={sheetRef} role="dialog" aria-modal="true" aria-label="Chọn ngày" onClick={e => e.stopPropagation()}>
        <div className="dps-grip" {...dragProps}><span /></div>
        <div className="dps-head" {...dragProps}>
          <h3 className="dps-title">Chọn ngày</h3>
          <button type="button" className="dps-close" onClick={dismiss}>Đóng</button>
        </div>
        <div className="dps-quick" role="group" aria-label="Chọn nhanh">
          {quickPicks(today).map(p => (
            <button key={p.key} type="button" className={`dps-chip tap ${sel === p.date ? 'on tap-light' : ''}`}
              aria-pressed={sel === p.date} onClick={() => pick(p.date)}>{p.label}</button>
          ))}
        </div>
        <div className="dps-months" ref={monthsRef}>
          {months.map(({ y, m }) => (
            <section key={`${y}-${m}`} className="dps-month" data-month={`${y}-${String(m).padStart(2, '0')}`}>
              <h4 className="dps-mh">{monthTitle(y, m)}</h4>
              <div className="dps-wd" aria-hidden="true">{WEEKDAYS.map(w => <span key={w}>{w}</span>)}</div>
              <div className="dps-weeks" role="grid" aria-label={monthTitle(y, m)}>
                {monthWeeks(y, m).map((week, i) => (
                  <div key={i} className="dps-week" role="row">
                    {week.map((d, j) => {
                      if (!d) return <span key={j} className="dps-day empty" />;
                      const s = dayState(d, opts);
                      return (
                        <button key={d} type="button" role="gridcell" disabled={s.disabled}
                          aria-selected={s.selected} aria-current={s.today ? 'date' : undefined}
                          className={`dps-day tap ${s.selected ? 'on tap-light' : ''} ${s.today ? 'today' : ''} ${s.past ? 'past' : ''}`}
                          onClick={() => pick(d)}>
                          <span className="dps-n">{Number(d.slice(8))}</span>
                          {s.today && <span className="dps-dot" />}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
