import { useLayoutEffect, useRef, useState } from 'react';
import { Check } from '@phosphor-icons/react';
import SelectScreen from './SelectScreen';
import { useBackClose } from '../../hooks/useBackClose';
import { LEVEL } from '../../utils/backLayers';
import DatePickerSheet from './DatePickerSheet';
import { DownChevron } from './figmaIcons';
import Roll from '../../components/motion/Roll';
import { dateLabel } from './editBooking';
import { startTimeOptions } from './timeOptions';
import { toDateStr } from '../../utils/time';
import art from '../../assets/edit-booking/sheet-time.webp';

const hhmm = t => String(t || '').slice(0, 5);
const nowMinutes = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };

// Màn "Chọn ngày và giờ" (Figma Select S5). Ngày: bấm tiêu đề để mở khay "Chọn ngày" (Figma S6).
// Giờ: mỗi 5 phút, chỉ giờ còn giường; chấm vàng = chỉ người khác rảnh → onDot mở khay đổi nhân viên (D6).
// Chọn một giờ là xong: dấu tích hiện lên rồi màn tự đóng (không còn nút "Cập nhật ngày và giờ", Figma 30/11).
// loadDay(date) → { bookings, schedules, beds, hours } của chi nhánh ngày đó.
// onClose(undefined) = không đổi; onClose({ date, start, employee_id? }) = đổi ngày giờ (và nhân viên nếu chọn ở D6).
// from = chưa chọn giờ thì mở ở giờ trống đầu tiên từ mốc này ("tối nay" → từ 18:00).
// allowPast = lịch đã xong / đã hủy: S6 cho chọn cả ngày đã qua.
export default function TimePickerScreen({ open, date, start, duration, employeeId, employees, loadDay, onDot, onClose, allowPast = false, nowRoundsUp = false, from = '' }) {
  const [day, setDay] = useState(date);
  const [sel, setSel] = useState(hhmm(start));
  const [staff, setStaff] = useState(undefined); // nhân viên đổi ở D6
  const [data, setData] = useState(null); // { date, hours, ... }
  const [dateOpen, setDateOpen] = useState(false); // khay Chọn ngày (S6)
  const scrollRef = useRef(null);
  const seq = useRef(0);

  const load = async (d) => {
    const n = ++seq.current;
    setData(null);
    let res;
    try { res = await loadDay(d); } catch { res = { bookings: [], schedules: [], beds: [], hours: { open: '08:00', close: '20:00' } }; }
    if (n === seq.current) setData({ date: d, ...res });
  };

  useLayoutEffect(() => {
    if (!open) return;
    setDay(date); setSel(hhmm(start)); setStaff(undefined); setDateOpen(false);
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
    load(date);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  // Có danh sách giờ → cuộn giờ đang chọn vào giữa
  useLayoutEffect(() => {
    const sc = scrollRef.current;
    const el = sc?.querySelector('.ss-time.on');
    const near = !el && from && [...(sc?.querySelectorAll('.ss-time[data-free]') || [])].find(x => x.dataset.free >= from);
    if (near) { sc.scrollTop = Math.max(0, near.offsetTop - 8); return; }
    if (!el) return;
    sc.scrollTop = Math.max(0, el.offsetTop - sc.clientHeight * 0.4);
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  const today = toDateStr(new Date());
  const who = staff !== undefined ? staff : employeeId;
  const options = data && data.date === day && data.hours
    ? startTimeOptions({ ...data, open: data.hours.open, close: data.hours.close, nowMin: day === today ? nowMinutes() : null,
      duration, bookingId: data.bookingId, employees, employeeId: who || '' })
    : [];

  const pickDay = (d) => { if (!d || d === day) return; setDay(d); setSel(''); load(d); };

  const closing = useRef(0);
  // Cho dấu tích kịp hiện (~220ms) rồi mới đóng màn
  const pickAndClose = (time, employee) => {
    setSel(time);
    clearTimeout(closing.current);
    closing.current = setTimeout(() => onClose({ date: day, start: time, ...(employee !== undefined ? { employee_id: employee } : {}) }), 220);
  };

  const tap = async (o) => {
    if (!o.dot) { pickAndClose(o.time, staff); return; }
    const r = await onDot({ date: day, start: o.time, employeeId: who, data });
    if (!r) return;
    if (r.employee_id) setStaff(r.employee_id);
    pickAndClose(o.time, r.employee_id || staff);
  };
  const startNow = () => {
    if (nowRoundsUp) { onClose({ date: today, now: true }); return; } // Lịch mới tự tính mốc tới, lúc bấm Tạo lịch
    const m = Math.floor(nowMinutes() / 5) * 5;
    onClose({ date: today, start: `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}` });
  };

  useBackClose(open, () => onClose(undefined), LEVEL.picker);
  return (
    <SelectScreen open={open} art={art} label="Chọn ngày và giờ" onBack={() => onClose(undefined)} scrollRef={scrollRef}
      head={(
        <button type="button" className="ss-date tap" aria-haspopup="dialog" onClick={() => setDateOpen(true)}>
          <span><Roll text={dateLabel(day).replace(' tháng ', ' thg ')} /></span>
          <DownChevron />
        </button>
      )}
      footer={(
        <div className="ss-foot">
          <button type="button" className="ss-btn tap" onClick={startNow}>Bắt đầu ngay bây giờ</button>
        </div>
      )}>
      <div className="ss-times">
        <h3 className="ss-times-h">Chọn giờ bắt đầu</h3>
        <div className="ss-time-list" role="radiogroup" aria-label="Giờ bắt đầu">
          {options.map(o => (
            <button key={o.time} type="button" role="radio" aria-checked={sel === o.time} data-free={o.dot ? undefined : o.time}
              className={`ss-time tap ${sel === o.time ? 'on' : ''}`} onClick={() => tap(o)}>
              <span className="ss-time-t">{o.time}</span>
              <span className="ss-time-i">
                {sel === o.time
                  ? <Check size={20} color="#25836B" />
                  : o.dot && <span className="ss-dot" aria-label="Chỉ nhân viên khác rảnh" />}
              </span>
            </button>
          ))}
          {data && data.date === day && !data.hours && <p className="ss-empty">Chi nhánh nghỉ ngày này</p>}
          {data && data.date === day && data.hours && !options.length && <p className="ss-empty">Không còn giờ trống</p>}
        </div>
      </div>
      <DatePickerSheet open={open && dateOpen} value={day} allowPast={allowPast}
        onClose={d => { setDateOpen(false); if (d) pickDay(d); }} />
    </SelectScreen>
  );
}
