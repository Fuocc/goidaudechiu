import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { PAD, SCREEN, addWeeks, fullDate, restSlot, shiftsAt, slotOf, weekSlots, weekStart, weeksBetween } from './weekSlots';

// Dải ngày của Home: vùng cuộn ngang thật, quán tính là của máy. Cuộn chỉ để xem; bấm một ngày mới đổi ngày.
// Cả dải (RANGE tuần mỗi phía) có sẵn bề ngang, và mỗi tuần nằm ở vị trí tính thẳng từ ngày (slotOf). Nhờ vậy lúc mở
// chỉ dựng vài tuần, rồi thêm dần hai đầu mà không ô nào xê dịch: không phải chỉnh scrollLeft, không cắt đà đang trượt.
const RANGE = 260; // 5 năm mỗi phía
const FIRST = 2; // số tuần mỗi phía khi vừa mở
const READY = 27; // mở xong thì dựng dần tới chừng này, mỗi nhịp STEP tuần
const STEP = 5;
const AHEAD = 16; // đang cuộn mà phía trước còn ít hơn → dựng thêm MORE tuần phía đó
const MORE = 12;
const SMOOTH_SCREENS = 3; // về một ngày xa hơn thì nhảy thẳng tới

const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const around = (i) => ({ from: Math.max(i - FIRST, -RANGE), to: Math.min(i + FIRST, RANGE) });
const pct = (n, total) => `${(n / total) * 100}%`;

// Một tuần chỉ vẽ lại khi ngày được chọn vào / ra tuần đó
const Week = memo(function Week({ start, left, total, selected, onPick }) {
  const slots = weekSlots(start);
  return (
    <div className="ph-weekrow" style={{ marginLeft: pct(left, total), width: pct(slots.length, total) }}>
      {slots.map(s => (s.mark ? (
        <div key="mark" className="ph-wcell" aria-hidden="true"><span className="ph-wmark"><i /><small>{s.mark}</small></span></div>
      ) : (
        <div key={s.date} className="ph-wcell" data-day={s.date}>
          {/* Bàn phím chỉ dừng ở tuần đang chọn; ngày xa thì có Chọn ngày */}
          <button type="button" className={`ph-wday tap${s.date === selected ? ' sel' : ''}`} tabIndex={selected ? 0 : -1}
            aria-pressed={s.date === selected} aria-label={s.day === 1 ? fullDate(s.date) : undefined} onClick={() => onPick(s.date)}>
            <b>{s.day}</b><small>{s.label}</small>
          </button>
        </div>
      )))}
    </div>
  );
});

/** date = ngày đang xem; week = { date }: object mới → dải về tuần (CN tới T7) của ngày đó. */
export default function WeekStrip({ date, week, onPick }) {
  const box = useRef(null);
  const [base] = useState(() => weekStart(week.date)); // tuần số 0
  const first = slotOf(base, addWeeks(base, -RANGE)) - 1; // ô đầu của cả dải (chừa chỗ cho mốc tháng)
  const total = slotOf(base, addWeeks(base, RANGE + 1)) - first;
  const [win, setWin] = useState(() => around(0)); // các tuần đang dựng

  const pickRef = useRef(onPick);
  pickRef.current = onPick;
  const pick = useCallback(d => pickRef.current(d), []);

  const slotWidth = () => ((box.current?.clientWidth || 0) - 2 * PAD) / SCREEN;

  // Ngày đầu và ngày cuối đang thấy chạm lề 24 (weekSlots.js › spread). Chỉ dời bằng translate, đặt trên phần bên trong ô:
  // vị trí ô, chỗ dừng và đà trượt giữ nguyên. Bề ngang mỗi ngày đọc một lần rồi nhớ
  const hugs = useRef(new Map());
  const align = useRef(null);
  align.current = (at) => {
    const w = slotWidth();
    if (w <= 0) return;
    const cells = box.current.getElementsByClassName('ph-wcell');
    const start = addWeeks(base, win.from);
    const from = slotOf(base, start) - (weekSlots(start)[0].mark ? 1 : 0); // ô đầu đang dựng
    const inner = slot => cells[slot - from]?.firstElementChild;
    const hugOf = (slot) => {
      const el = inner(slot);
      if (!el) return w;
      const key = el.textContent;
      if (!hugs.current.has(key)) hugs.current.set(key, el.offsetWidth);
      return hugs.current.get(key);
    };
    shiftsAt(at ?? box.current.scrollLeft / w + first, hugOf, box.current.clientWidth)
      .forEach((px, slot) => { const el = inner(slot); if (el) el.style.translate = `${px.toFixed(2)}px`; });
  };
  const goTo = (day, smooth) => {
    const w = slotWidth();
    if (w <= 0) return;
    const el = box.current;
    const left = (restSlot(base, day) - first) * w;
    const far = Math.abs(left - el.scrollLeft);
    if (far < 1) return;
    const near = far <= SMOOTH_SCREENS * SCREEN * w;
    el.scrollTo({ left, behavior: smooth && near && !reduced() ? 'smooth' : 'auto' });
  };

  // Mở Home, về hôm nay, chọn ngày, ngày đổi từ ngoài → về tuần đó; xa quá thì dựng các tuần quanh nó trước
  const opened = useRef(false);
  useLayoutEffect(() => {
    const i = weeksBetween(base, week.date);
    const ready = i > win.from && i < win.to;
    if (!ready) setWin(around(i));
    goTo(week.date, opened.current && ready);
    opened.current = true;
  }, [week]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => align.current(), [week, win]);
  // Đo lúc font chưa tải xong là đo bằng font dự phòng; tải xong thì đo lại
  useEffect(() => {
    const again = () => { hugs.current.clear(); align.current(); };
    document.fonts?.addEventListener?.('loadingdone', again);
    return () => document.fonts?.removeEventListener?.('loadingdone', again);
  }, []);

  // Mở xong mới dựng dần cho đủ một cú vuốt mạnh, để không làm chậm lúc mở
  useEffect(() => {
    if (win.to - win.from >= 2 * READY) return undefined;
    const t = setTimeout(() => setWin(w => ({ from: Math.max(w.from - STEP, -RANGE), to: Math.min(w.to + STEP, RANGE) })), 60);
    return () => clearTimeout(t);
  }, [win]);

  const onScroll = () => {
    const w = slotWidth();
    if (w <= 0) return;
    const at = box.current.scrollLeft / w + first; // ô đang ở mép trái
    align.current(at); // đọc xong hết rồi mới dời, để trình duyệt khỏi tính lại kiểu dáng
    setWin(cur => {
      const from = at - slotOf(base, addWeeks(base, cur.from)) < AHEAD * SCREEN ? Math.max(cur.from - MORE, -RANGE) : cur.from;
      const to = slotOf(base, addWeeks(base, cur.to)) - at < AHEAD * SCREEN ? Math.min(cur.to + MORE, RANGE) : cur.to;
      return from === cur.from && to === cur.to ? cur : { from, to };
    });
  };

  // Đổi bề ngang (xoay máy) → các ô đổi cỡ, về lại tuần của ngày đang xem
  const latest = useRef(null);
  latest.current = () => {
    const i = weeksBetween(base, date);
    if (i <= win.from || i >= win.to) setWin(around(i));
    goTo(date, false);
    align.current();
  };
  useEffect(() => {
    const el = box.current;
    if (typeof ResizeObserver === 'undefined') return undefined;
    let width = el.clientWidth;
    const ro = new ResizeObserver(() => {
      if (el.clientWidth === width) return;
      width = el.clientWidth;
      hugs.current.clear(); // máy hẹp: bề ngang ô theo màn
      latest.current();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const selectedWeek = weeksBetween(base, date);
  const rows = [];
  for (let i = win.from; i <= win.to; i++) {
    const start = addWeeks(base, i);
    const lead = weekSlots(start)[0].mark ? 1 : 0; // ngày 1 là CN: mốc đứng trước CN
    rows.push(<Week key={start} start={start} left={slotOf(base, start) - lead - first} total={total}
      selected={i === selectedWeek ? date : null} onPick={pick} />);
  }
  return (
    <div className="ph-week" ref={box} onScroll={onScroll}>
      <div className="ph-weeks" style={{ flexBasis: pct(total, SCREEN) }}>{rows}</div>
    </div>
  );
}
