import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useUser } from '@clerk/clerk-react';
import { Bell, Plus, ChatCircle, CalendarDots, CaretUp, ArrowClockwise, Star, CaretDown, Check } from '@phosphor-icons/react';
import { branchImage } from '../../components/BranchDropdown';
import BranchSheet from './BranchSheet';
import DatePickerSheet from '../bookings/DatePickerSheet';
import Roll from '../../components/motion/Roll';
import { setCollapsed } from '../../components/motion/collapse';
import { installTapRipple } from '../../components/motion/tapRipple';
import { useAppUI } from '../../context/AppUIContext';
import { getInitial } from '../../utils/format';
import { toDateStr } from '../../utils/time';
import { staffTone } from '../bookings/editBooking';
import { getLogicalDate } from '../bookings/helpers';
import { homeSections } from './homeSections';
import { weekDays, shiftWeek, isOtherDay } from './weekStrip';
import { ringEnd } from './ring';
import { createSwipe } from './homeSwipe';
import emptyArt from '../../assets/home/empty-state.png';
import errorArt from '../../assets/home/error-state.png';
import '../../styles/service-editor.css';
import './phoneHome.css';

// Home trên điện thoại (Figma H1–H5, #51): ngày + dải tuần, Chưa tới, Lịch chưa sắp xếp, Nhân viên, Đã hoàn thành,
// thanh nổi + / chat. Dữ liệu và các màn mở ra (Chỉnh lịch, Lịch nhóm, Lịch mới) vẫn ở Bookings.jsx.
const WEEKDAY = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
const hmNow = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
const onKey = (fn) => (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(e); } };
const tapProps = (fn, label) => ({ role: 'button', tabIndex: 0, onClick: fn, onKeyDown: onKey(fn), 'aria-label': label });

// Ảnh nhân viên (Figma Staff avatar 58712:786): viền nền xanh nhạt = rảnh; đang làm thì có vòng chạy theo tiến độ,
// xanh khi ổn, đỏ khi trùng giờ với lịch khác (chủ chốt 1/12). Vòng bắt đầu ở giữa cạnh trên, chạy theo chiều kim đồng hồ (ring.js).
// Vòng nằm ngay trên viền nền 2px của ảnh 24 (Figma: vòng phủ lên viền, không cách ra ngoài)
const RING_BOX = { size: 24, radius: 7 };
function Avatar({ employee, progress = null, conflict = false }) {
  const tone = staffTone(employee.id);
  const end = progress != null ? ringEnd(progress, RING_BOX) : null;
  return (
    <span className={`ph-av${conflict ? ' conflict' : ''}`}>
      <span className="ph-av-face" style={{ background: tone.bg, color: tone.fg }}>{getInitial(employee.name, '?', { upper: true })}</span>
      {end && (
        // Vòng vẽ bằng CSS: viền gradient cắt theo góc tới điểm cuối; hai chấm 2px làm đầu tròn (chủ chốt 1/12)
        <span className="ph-ring" aria-hidden="true" style={{ '--deg': `${end.deg}deg`, '--ex': `${end.x}px`, '--ey': `${end.y}px` }}>
          <span className="ph-ring-arc" />
          <span className="ph-cap start" />
          <span className="ph-cap end" />
        </span>
      )}
    </span>
  );
}

// Một mục thu gọn được: bấm cả hàng tiêu đề; mũi tên lên = đang mở (docs/ui-motion.md)
function Section({ title, count, startClosed = false, children }) {
  const [open, setOpen] = useState(!startClosed);
  const body = useRef(null);
  const toggle = () => { setCollapsed(body.current, open); setOpen(!open); };
  return (
    <section className={`ph-sec${open ? '' : ' closed'}`}>
      <div className="ph-sechead tap" {...tapProps(toggle)} aria-expanded={open}>
        <span>{title}{count != null && <Roll text={String(count)} className="ph-count" />}</span>
        <CaretUp size={16} color="#78716C" className="ph-caret" />
      </div>
      <div ref={body} className="ph-secbody" hidden={startClosed}>{children}</div>
    </section>
  );
}

const Skeleton = ({ rows = 5 }) => Array.from({ length: rows }, (_, i) => (
  <div key={i} className="ph-sk" aria-hidden="true"><i /><i /><i /></div>
));

// Chạm giữ (#53): ~400 ms mở khay thao tác nhanh; ngón tay lệch quá 10 px = đang cuộn → không mở
const HOLD_MS = 400;
const HOLD_MOVE_PX = 10;

function BookingRow({ row, done, onOpen, onCheckIn, onHold }) {
  const press = useRef(null);
  const [held, setHeld] = useState(false);
  const open = () => {
    if (press.current?.fired) { press.current = null; return; } // vừa giữ xong → không mở lịch
    onOpen(row.booking, { groupMode: !!row.booking.group_booking_id });
  };
  const release = () => {
    const p = press.current;
    if (p && !p.fired) { clearTimeout(p.timer); press.current = null; }
    // Đã giữ: chỉ chặn cú click ngay sau khi nhấc tay; không có click thì xóa dấu, tránh nuốt Enter lần sau
    else if (p?.fired) setTimeout(() => { if (press.current === p) press.current = null; }, 400);
    setHeld(false);
  };
  const hold = onHold && !done ? {
    onPointerDown: e => {
      if (e.button) return;
      const p = { x: e.clientX, y: e.clientY, fired: false };
      p.timer = setTimeout(() => { p.fired = true; setHeld(true); navigator.vibrate?.(10); onHold(row); }, HOLD_MS);
      press.current = p;
    },
    onPointerMove: e => {
      const p = press.current;
      if (p && !p.fired && Math.hypot(e.clientX - p.x, e.clientY - p.y) > HOLD_MOVE_PX) release();
    },
    onPointerUp: release,
    onPointerCancel: release,
    // Chuột phải / Shift+F10 / giữ trên trình duyệt có menu riêng → cũng mở khay, không hiện menu hệ thống
    onContextMenu: e => { e.preventDefault(); if (!press.current?.fired) onHold(row); }
  } : {};
  const note = done ? (row.unpaid ? 'Chưa thanh toán' : '') : row.note;
  return (
    <div className={`ph-brow tap${note ? ' two' : ''}${held ? ' held' : ''}`} data-booking-ids={row.members.map(m => m.id).join(' ')}
      {...tapProps(open, `${row.name} ${row.time}`)} {...hold}>
      {done
        ? <span className="ph-check done" aria-hidden="true"><Check size={16} color="#fff" /></span>
        : (
          // Ô check-in (#52): chạm ô = báo khách tới, không mở lịch; vùng chạm 40×40 quanh ô 24
          <button type="button" className="ph-ckbtn tap" aria-label={`Check-in ${row.name}`}
            onClick={e => { e.stopPropagation(); onCheckIn?.(row.booking, row.name); }}
            onPointerDown={e => e.stopPropagation()}
            onKeyDown={e => e.stopPropagation()}>
            <span className="ph-check" aria-hidden="true" />
          </button>
        )}
      <div className="ph-bmain">
        <div className="ph-btitle">
          <span className="ph-bname">{row.name}{row.guests > 1 && <small>{row.guests}</small>}</span>
          <span className="ph-btime">{row.time}</span>
        </div>
        {note && <div className="ph-bnote">{note}</div>}
      </div>
    </div>
  );
}

// Danh sách lịch: cách nhau 8, giữa hai lịch là vạch chấm (Figma Divider 58703:799)
function BookingList({ rows, done, onOpen, onCheckIn, onHold }) {
  return (
    <div className="ph-blist">
      {rows.map((r, i) => (
        <div key={r.key} className="ph-bitem">
          {i > 0 && <div className="ph-divider" aria-hidden="true" />}
          <BookingRow row={r} done={done} onOpen={onOpen} onCheckIn={onCheckIn} onHold={onHold} />
        </div>
      ))}
    </div>
  );
}

function StaffBody({ sections, today, onOpen, onCreate }) {
  const { serving, free } = sections;
  return (
    <>
      {serving.map(g => (
        <div key={g.rows[0].booking.id} className="ph-group">
          <div className="ph-cust">{g.customer}</div>
          {g.rows.map(r => (
            <div key={r.booking.id} className="ph-prow tap" data-booking-ids={r.booking.id} {...tapProps(() => onOpen(r.booking), `${r.employee.name} ${r.until}`)}>
              <Avatar employee={r.employee} progress={r.progress} conflict={r.conflict} />
              <span className="ph-pname">{r.employee.name}{r.codes && <small>{r.codes}</small>}</span>
              <span className="ph-pright strong">{r.until}</span>
            </div>
          ))}
        </div>
      ))}
      {serving.length > 0 && free.length > 0 && <div className="ph-sep" aria-hidden="true"><i /></div>}
      {free.length > 0 && (
        <div className="ph-group">
          <div className="ph-cust">{today ? 'Đang rảnh' : 'Có ca hôm đó'}</div>
          {free.map(f => (
            <div key={f.employee.id} className="ph-prow tap" {...tapProps(() => onCreate(f.employee), `Tạo lịch cho ${f.employee.name}`)}>
              <Avatar employee={f.employee} />
              <span className="ph-pname">{f.employee.name}</span>
              <span className="ph-pright">{f.until ? `Rảnh tới ${f.until}` : today ? 'Không còn lịch' : ''}</span>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

function StateCard({ art, title, text, icon, onTap, tone }) {
  return (
    <div className={`ph-card ph-card-${tone} tap`} {...tapProps(onTap, `${title}. ${text}`)}>
      <div className="ph-card-txt"><b>{title}</b><span>{text}</span></div>
      <span className="ph-card-act" aria-hidden="true">{icon}</span>
      <img className="ph-card-art" src={art} alt="" />
    </div>
  );
}

export default function PhoneHome({
  branches, filterBranch, setFilterBranch, currentDate, setCurrentDate,
  bookings, employees, schedules, loading, loadError, onRetry, now,
  onOpen, onOpenIntent, onCreate, onCheckIn, onHold, covered = false
}) {
  const { user } = useUser();
  const { chatOpen, setChatOpen, phoneAction, phoneOverlay, phoneUnread } = useAppUI();
  // Thanh nổi chỉ hiện trên Home và màn Chat; có màn / sheet nào mở đè lên (Lịch mới, Chỉnh lịch, thông báo, menu…) thì ẩn
  const showBar = !covered && !phoneOverlay;
  useEffect(() => { installTapRipple(); }, []);

  const today = toDateStr(getLogicalDate());
  const date = toDateStr(currentDate);
  const other = isOtherDay(date, today);
  const [weekOf, setWeekOf] = useState(date);
  const goDay = (d) => setCurrentDate(new Date(`${d}T00:00:00`));
  const goToday = () => { setWeekOf(today); goDay(today); };

  // Ngày đổi từ ngoài (về hôm nay, thông báo…) → dải tuần theo ngày đó
  useEffect(() => { setWeekOf(w => (weekDays(w).some(d => d.date === date) ? w : date)); }, [date]);

  // Bấm số ngày lớn → khay Chọn ngày (Figma S6, 58819:1657); ngày đã qua bấm được như thường
  const [pickDate, setPickDate] = useState(false);
  // Bấm tên chi nhánh → khay Chọn chi nhánh (Figma B1, #54)
  const [pickBranch, setPickBranch] = useState(false);
  const barVisible = showBar && !pickDate && !pickBranch;
  const branch = branches.find(b => b.id === filterBranch) || branches[0];
  // Tên chi nhánh 20px như Figma; tên dài không vừa thì nhỏ dần (tới 15px) thay vì xuống dòng
  const branchBtn = useRef(null);
  useLayoutEffect(() => {
    const el = branchBtn.current?.querySelector('.ph-branch-name');
    if (!el) return;
    const fit = () => {
      let size = 20;
      el.style.fontSize = '';
      while (size > 15 && el.lastElementChild.scrollWidth > el.clientWidth) el.style.fontSize = `${--size}px`;
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [branch?.name]);

  // Rời Home sang Chat rồi quay lại → luôn mở hôm nay
  const wasChat = useRef(chatOpen);
  useEffect(() => {
    if (wasChat.current && !chatOpen) goToday();
    wasChat.current = chatOpen;
  }, [chatOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  const sections = useMemo(
    // Sau giờ chốt ngày (getLogicalDate), "hôm nay" của spa đã là ngày mai trong khi đồng hồ còn ở tối nay → coi như đầu ngày
    () => homeSections({ bookings, employees, schedules, now: other ? null : toDateStr(now) === today ? hmNow(now) : '00:00' }),
    [bookings, employees, schedules, now, other, today]
  );
  const empty = !sections.upcoming.length && !sections.unassigned.length && !sections.serving.length && !sections.finished.length;

  // Vuốt: trên dải tuần = một tuần; chỗ khác của Home, vuốt trái = sang Chat (homeSwipe.js).
  // Nghe ở pha capture: ô check-in chặn pointerdown của nó, nhưng mỗi lần đặt tay đều phải tính lại từ đầu (#60)
  const [swipe] = useState(createSwipe);
  const point = (e) => ({ x: e.clientX, y: e.clientY, id: e.pointerId, week: !!e.target.closest('.ph-week') });
  const onPointerUp = (e) => {
    const to = swipe.up(point(e));
    if (to === 'chat') setChatOpen(true);
    else if (to) setWeekOf(w => shiftWeek(w, to === 'nextWeek' ? 1 : -1));
  };
  const swipeProps = { onPointerDownCapture: e => swipe.down(point(e)), onPointerUp, onPointerCancel: swipe.cancel };

  const d = new Date(`${date}T00:00:00`);
  const staffSection = (
    <Section title="Nhân viên">
      {loading || loadError ? <Skeleton /> : <StaffBody sections={sections} today={!other} onOpen={onOpen} onCreate={onCreate} />}
    </Section>
  );

  let content;
  if (loading) content = <><Skeleton /><div className="ph-gap" />{staffSection}</>;
  else if (loadError) {
    content = <>
      <StateCard tone="error" art={errorArt} title="Lỗi không thể tải lịch" text="Nhấn để thử lại" icon={<ArrowClockwise size={18} />} onTap={onRetry} />
      {staffSection}
    </>;
  } else if (empty) {
    content = <>
      <StateCard tone="empty" art={emptyArt} title="Trống lịch" text="Nhấn để thêm lịch hẹn" icon={<Plus size={18} />} onTap={() => onCreate()} />
      {staffSection}
    </>;
  } else {
    content = <>
      {sections.upcoming.length > 0 && <div className="ph-upcoming"><BookingList rows={sections.upcoming} onOpen={onOpen} onCheckIn={onCheckIn} onHold={onHold} /></div>}
      {sections.unassigned.length > 0 && (
        <Section title="Lịch chưa sắp xếp">
          {sections.unassigned.map(g => (
            <div key={g.rows[0].booking.id} className="ph-group">
              <div className="ph-cust">{g.customer}</div>
              {g.rows.map(r => (
                <div key={r.booking.id} className="ph-prow svc tap" data-booking-ids={r.booking.id}
                  {...tapProps(() => onOpenIntent(r.booking, r.intent), `${r.label} cho ${r.guest}`)}>
                  <span className="ph-star"><Star size={16} weight="fill" color="#fff" /></span>
                  <span className="ph-pname">{r.label}</span>
                  <span className="ph-pright">{r.guest}</span>
                </div>
              ))}
            </div>
          ))}
        </Section>
      )}
      {staffSection}
      {sections.finished.length > 0 && (
        <Section title="Đã hoàn thành" count={sections.finished.length} startClosed>
          <BookingList rows={sections.finished} done onOpen={onOpen} />
        </Section>
      )}
    </>;
  }

  return (
    <>
    <div className="ph-home" {...swipeProps}>
      <header className="ph-top">
        <button ref={branchBtn} type="button" className="ph-branch tap" aria-haspopup="dialog" onClick={() => setPickBranch(true)}>
          {branch && <img src={branchImage(branch, branches)} alt="" />}
          <Roll className="ph-branch-name" text={branch ? branch.name : 'Chọn chi nhánh'} />
          <span className="ph-caret-slot"><CaretDown size={16} color="#44403C" /></span>
        </button>
        <div className="ph-icons">
          <button type="button" className="ph-icon tap" aria-label="Thông báo"
            onClick={e => { e.stopPropagation(); phoneAction('notifications'); }}>
            <Bell size={20} color="#292524" />{phoneUnread > 0 && <span className="ph-unread" aria-label={`${phoneUnread} chưa đọc`} />}
          </button>
          <button type="button" className="ph-icon ph-acct tap" aria-label="Tài khoản" onClick={() => phoneAction('menu')}>
            {user?.imageUrl ? <img src={user.imageUrl} alt="" /> : getInitial(user?.fullName || 'T', 'T', { upper: true })}
          </button>
        </div>
      </header>

      <div className="ph-sheet">
        <div className="ph-day">
          <button type="button" className="ph-big tap" aria-label="Chọn ngày" onClick={() => setPickDate(true)}>
            <Roll text={String(d.getDate())} /><span className={`ph-dot${other ? ' other' : ''}`} />
          </button>
          <button type="button" className="ph-wd tap" aria-label="Chọn ngày" onClick={() => setPickDate(true)}>
            <b>{WEEKDAY[d.getDay()]}</b><span>{d.getDate()} Tháng {d.getMonth() + 1}</span>
          </button>
        </div>
        <div className="ph-week">
          <div className="ph-weekrow" key={weekDays(weekOf)[0].date}>
            {weekDays(weekOf).map(w => (
              <button key={w.date} type="button" className={`ph-wday tap${w.date === date ? ' sel' : ''}`}
                aria-pressed={w.date === date} onClick={() => goDay(w.date)}>
                <b>{w.day}</b><small>{w.label}</small>
              </button>
            ))}
          </div>
        </div>
        {content}
      </div>

      {/* Thanh nổi H5: nằm trên cả panel chat (portal) để đổi sang trạng thái "Chat active" */}
      {barVisible && createPortal(
        <div className="ph-bottom">
          <div className="ph-glass" aria-hidden="true" />
          <nav className="ph-fbar" aria-label="Thanh điều hướng">
            {chatOpen ? (
              <>
                <button type="button" className="tap" aria-label="Về lịch hẹn" onClick={() => setChatOpen(false)}><CalendarDots size={24} /></button>
                <button type="button" className="tap on" aria-label="Chat" aria-pressed="true"><ChatCircle size={24} /></button>
              </>
            ) : (
              <>
                <button type="button" className="tap on" aria-label="Lịch mới" onClick={() => onCreate()}><Plus size={24} /></button>
                <button type="button" className="tap" aria-label="Chat" onClick={() => setChatOpen(true)}><ChatCircle size={24} /></button>
              </>
            )}
          </nav>
        </div>,
        document.body
      )}
    </div>
    {/* Ngoài vùng vuốt của Home: vuốt ngang các lối tắt trong khay không mở Chat */}
    <DatePickerSheet open={pickDate} value={date} allowPast
      onClose={picked => { setPickDate(false); if (picked) { setWeekOf(picked); goDay(picked); } }} />
    <BranchSheet open={pickBranch} branches={branches} value={branch?.id} onClose={() => setPickBranch(false)} onPick={setFilterBranch} />
    </>
  );
}
