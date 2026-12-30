import { Component, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { useUser } from '@clerk/clerk-react';
import { Bell, Plus, ChatCircle, CalendarDots, ArrowClockwise, Star, CaretDown, Check, DotsSixVertical } from '@phosphor-icons/react';
import { branchImage } from '../../components/BranchDropdown';
import BranchSheet from './BranchSheet';
import DatePickerSheet from '../bookings/DatePickerSheet';
import Roll from '../../components/motion/Roll';
import { installTapRipple } from '../../components/motion/tapRipple';
import { useAppUI } from '../../context/AppUIContext';
import { useExitConfirm } from '../../hooks/useBackClose';
import { guardRelease } from '../../utils/holdGuard';
import { getInitial } from '../../utils/format';
import { headerBranchName } from '../../utils/branchName';
import { toDateStr } from '../../utils/time';
import { staffTone } from '../bookings/editBooking';
import { getLogicalDate } from '../bookings/helpers';
import { isPlaceholder } from '../bookings/serviceList';
import { freeLabel, homeSections, lateParts, showEmptyCard } from './homeSections';
import { isOtherDay } from './weekSlots';
import WeekStrip from './WeekStrip';
import { Bars, DayHead, Section, tapProps } from './HomeFrame';
import { PullIcon, PullLine } from '../../components/PullRefresh';
import { usePullRefresh } from '../../hooks/usePullRefresh';
import { PULL } from '../../utils/pullRefresh';
import { FULL, QUICK, endBoot, tapAllowed } from './homeLoading';
import { shownAt, snapshot, toBars, toRows } from './homeReveal';
import { landing, mergeCheckedIn } from './checkInLanding';
import { playCheckIn } from './checkInFlight';
import { groupMoves } from './homeAssign';
import { draftOrder, queueAfterDrop } from './staffOrder';
import { useRowDrag } from '../../components/motion/useRowDrag';
import { moveList } from './listMotion';
import { ringEnd } from './ring';
import { createSwipe } from './homeSwipe';
import emptyArt from '../../assets/home/empty-state.png';
import errorArt from '../../assets/home/error-state.png';
import '../../styles/service-editor.css';
import './phoneHome.css';

// Home trên điện thoại (Figma H1–H5, #51): ngày + dải tuần, Chưa tới, Lịch chưa sắp xếp, Nhân viên, Đã hoàn thành,
// thanh nổi + / chat. Dữ liệu và các màn mở ra (Chỉnh lịch, Lịch nhóm, Lịch mới) vẫn ở Bookings.jsx.
const hmNow = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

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

// React chỉ cho đo màn hình ngay trước khi sửa DOM trong component dạng class: on đổi → gọi take()
class BeforeChange extends Component {
  getSnapshotBeforeUpdate(prev) { if (prev.on !== this.props.on) this.props.take(); return null; }
  componentDidUpdate() {}
  render() { return null; }
}

// Chạm giữ (#53): ~400 ms mở khay thao tác nhanh; ngón tay lệch quá 10 px = đang cuộn → không mở
const HOLD_MS = 400;
const HOLD_MOVE_PX = 10;

// Dòng bấm được, có thể kèm chạm giữ (onHold): bấm = onTap; giữ = onHold, nhấc tay ra không tính là bấm
function HoldRow({ className, label, onTap, onHold, children, ...rest }) {
  const press = useRef(null);
  const [held, setHeld] = useState(false);
  useEffect(() => () => clearTimeout(press.current?.timer), []); // đổi ngày lúc đang giữ tay → không mở khay của lịch cũ
  const open = () => {
    if (press.current?.fired) { press.current = null; return; } // vừa giữ xong → không mở lịch
    onTap();
  };
  const release = () => {
    const p = press.current;
    if (p && !p.fired) { clearTimeout(p.timer); press.current = null; }
    // Đã giữ: chỉ chặn cú click ngay sau khi nhấc tay; không có click thì xóa dấu, tránh nuốt Enter lần sau
    else if (p?.fired) setTimeout(() => { if (press.current === p) press.current = null; }, 400);
    setHeld(false);
  };
  const fire = () => { guardRelease(); onHold(); }; // cú nhấc tay không được bấm trúng khay vừa mở
  const hold = onHold ? {
    onPointerDown: e => {
      if (e.button) return;
      const p = { x: e.clientX, y: e.clientY, fired: false };
      p.timer = setTimeout(() => { p.fired = true; setHeld(true); navigator.vibrate?.(10); fire(); }, HOLD_MS);
      press.current = p;
    },
    onPointerMove: e => {
      const p = press.current;
      if (p && !p.fired && Math.hypot(e.clientX - p.x, e.clientY - p.y) > HOLD_MOVE_PX) release();
    },
    onPointerUp: release,
    onPointerCancel: release,
    // Chuột phải / Shift+F10 / giữ trên trình duyệt có menu riêng → cũng mở khay, không hiện menu hệ thống
    onContextMenu: e => { e.preventDefault(); if (!press.current?.fired) fire(); }
  } : {};
  return (
    <div className={`${className} tap${held ? ' held' : ''}`} {...rest} {...tapProps(open, label)} {...hold}>
      {children}
    </div>
  );
}

// sending: đã gửi check-in, chờ xong; waiting: chưa có trả lời của máy chủ
function BookingRow({ row, done, onOpen, onCheckIn, onHold, sending, waiting }) {
  const note = done ? (row.unpaid ? 'Chưa thanh toán' : '') : row.note;
  return (
    <HoldRow className={`ph-brow${note ? ' two' : ''}`} data-m={`br:${row.key}`} data-booking-ids={row.members.map(m => m.id).join(' ')} label={`${row.name} ${row.time}`}
      onTap={() => onOpen(row.booking, { groupMode: !!row.booking.group_booking_id })} onHold={onHold && !done ? () => onHold(row) : undefined}>
      {done
        ? <span className="ph-check done" aria-hidden="true"><Check size={16} color="#fff" /></span>
        : (
          // Ô check-in (#52): chạm ô = báo khách tới, không mở lịch; vùng chạm 40×40 quanh ô 24
          <button type="button" className="ph-ckbtn tap" aria-label={`Check-in ${row.name}`} aria-disabled={sending || undefined} aria-busy={waiting || undefined}
            onClick={e => { e.stopPropagation(); if (!sending) onCheckIn?.(row.booking, row.name); }}
            onPointerDown={e => e.stopPropagation()}
            onKeyDown={e => e.stopPropagation()}>
            <span className={`ph-check${waiting ? ' wait' : ''}`} aria-hidden="true" />
          </button>
        )}
      <div className="ph-bmain">
        <div className="ph-btitle">
          <span className="ph-bname">{row.name}{row.guests > 1 && <small>{row.guests}</small>}</span>
          <span className="ph-btime">{row.time}</span>
        </div>
        {note && <div className="ph-bnote">{note}</div>}
      </div>
    </HoldRow>
  );
}

// Danh sách lịch: cách nhau 8, giữa hai lịch là vạch chấm (Figma Divider 58703:799)
function BookingList({ rows, done, onOpen, onCheckIn, onHold, checkingIn = {} }) {
  const state = r => r.members.map(m => checkingIn[m.id]).find(Boolean);
  return (
    <div className="ph-blist">
      {rows.map((r, i) => (
        <div key={r.key} className="ph-bitem" data-m={`b:${r.key}`}>
          {i > 0 && <div className="ph-divider" data-m={`bd:${r.key}`} aria-hidden="true" />}
          <BookingRow row={r} done={done} onOpen={onOpen} onCheckIn={onCheckIn} onHold={onHold} sending={!!state(r)} waiting={state(r) === 'wait'} />
        </div>
      ))}
    </div>
  );
}

// Khóa của một nhóm khách trong mục: không đổi khi có thêm khách của nhóm đó tới
const groupKey = (g) => g.rows[0].booking.group_booking_id || g.rows[0].booking.id;

// Người ngoài giờ làm hoặc nghỉ: cả nhóm màu xám, bấm vẫn mở "Lịch mới" cho người đó
const GreyStaff = ({ id, title, rows, first, onCreate }) => rows.length > 0 && (
  <>
    {!first && <div className="ph-sep" data-m={`sep:${id}`} aria-hidden="true"><i /></div>}
    <div className="ph-group ph-grey" data-m={id}>
      <div className="ph-cust">{title}</div>
      {rows.map(r => (
        <div key={r.employee.id} className="ph-prow tap" data-m={`f:${r.employee.id}`} {...tapProps(() => onCreate(r.employee), `Tạo lịch cho ${r.employee.name}, ${r.label}`)}>
          <Avatar employee={r.employee} />
          <span className="ph-pname">{r.employee.name}</span>
          <span className="ph-pright">{r.label}</span>
        </div>
      ))}
    </div>
  </>
);

// Vùng thấy được của Home: dưới đầu trang dính, trên thanh nổi. Kéo tới gần hai mép này thì trang tự cuộn
const homeEdges = {
  edges: () => ({ top: document.querySelector('.ph-top')?.getBoundingClientRect().bottom || 0, bottom: document.querySelector('.ph-fbar')?.getBoundingClientRect().top || window.innerHeight })
};

// "Đang rảnh". onReorder có thì giữ một dòng để kéo đổi thứ tự (chủ 30/12), bấm vẫn mở "Lịch mới"
function FreeStaff({ free, today, onCreate, onReorder, onLift, onEnd }) {
  const ids = free.map(f => f.employee.id);
  const can = !!onReorder && ids.length > 1;
  const drag = useRowDrag({ ids, page: homeEdges, canLift: () => can, onLift, onEnd, onDrop: (next, { from, to }) => { if (from !== to) onReorder?.(next, to); } });
  return (
    <div {...drag.list}>
      {free.map(f => (
        <div key={f.employee.id} data-id={f.employee.id} className={`ph-prow tap${f.guest ? ' prep' : f.late ? ' prep late' : ''}${can ? ' drag' : ''}${drag.liftId === f.employee.id ? ' lifted' : ''}`} data-m={`f:${f.employee.id}`}
          {...tapProps(() => onCreate(f.employee), `Tạo lịch cho ${f.employee.name}`)} onPointerDown={can ? e => drag.down(e, f.employee.id) : undefined}>
          <Avatar employee={f.employee} />
          <span className="ph-pname">{f.employee.name}</span>
          <span className="ph-pright">{f.late && !f.guest ? lateParts(f.late).map((part, i) => <span key={i}>{part}</span>) : freeLabel(f, today)}</span>
          {can && <span className="ph-grip" aria-hidden="true"><DotsSixVertical size={24} color="#44403C" /></span>}
        </div>
      ))}
    </div>
  );
}

function StaffBody({ sections, today, onOpen, onCreate, onHold, ...order }) {
  const { serving, free, away, off } = sections;
  const working = serving.length + free.length;
  return (
    <>
      {serving.map(g => (
        <div key={groupKey(g)} className="ph-group" data-m={`sg:${groupKey(g)}`}>
          <div className="ph-cust">{g.customer}</div>
          {g.rows.map(r => (
            <HoldRow key={r.booking.id} className="ph-prow" data-m={`p:${r.booking.id}`} data-booking-ids={r.booking.id} label={`${r.employee.name} ${r.until}`}
              onTap={() => onOpen(r.booking)} onHold={onHold && (() => onHold({ booking: r.booking, name: r.guest }))}>
              <Avatar employee={r.employee} progress={r.progress} conflict={r.conflict} />
              <span className="ph-pname">{r.employee.name}{r.codes && <small>{r.codes}</small>}</span>
              <span className="ph-pright strong">{r.until}</span>
            </HoldRow>
          ))}
        </div>
      ))}
      {serving.length > 0 && free.length > 0 && <div className="ph-sep" data-m="sep" aria-hidden="true"><i /></div>}
      {free.length > 0 && (
        <div className="ph-group" data-m="free">
          <div className="ph-cust">{today ? 'Đang rảnh' : 'Có ca hôm đó'}</div>
          <FreeStaff free={free} today={today} onCreate={onCreate} {...order} />
        </div>
      )}
      <GreyStaff id="away" title="Ngoài giờ làm" rows={away} first={!working} onCreate={onCreate} />
      <GreyStaff id="off" title="Nghỉ" rows={off} first={!working && !away.length} onCreate={onCreate} />
    </>
  );
}

function StateCard({ art, title, text, icon, onTap, tone }) {
  return (
    <div className={`ph-card ph-card-${tone} tap`} data-m={`card:${tone}`} {...tapProps(onTap, `${title}. ${text}`)}>
      <div className="ph-card-txt"><b>{title}</b><span>{text}</span></div>
      <span className="ph-card-act" aria-hidden="true">{icon}</span>
      <img className="ph-card-art" src={art} alt="" />
    </div>
  );
}

export default function PhoneHome({
  branches, filterBranch, setFilterBranch, currentDate, setCurrentDate,
  bookings, employees, schedules, tourOrder, dayOrder, orderRev = null, onStaffOrder, services = [], loading, loadError, onRetry, onRefresh, now,
  onOpen, onOpenIntent, onCreate, onCheckIn, onHold, covered = false,
  glance = false, onGlanceTap, draft = false, // khay Lịch mới ở nấc 40%: Home chỉ để xem, cuộn được, chạm vào thì khay mở lại; draft: có nháp đang chờ
  checkingIn, arrivals = [], onArrivalSwap, onArrivalDone, moveRef
}) {
  const { user } = useUser();
  const { chatOpen, setChatOpen, phoneAction, phoneOverlay, phoneUnread } = useAppUI();
  // Thanh nổi chỉ hiện trên Home và màn Chat; có màn / sheet nào mở đè lên (Lịch mới, Chỉnh lịch, thông báo, menu…) thì ẩn
  const showBar = !covered && !phoneOverlay;
  useEffect(() => { installTapRipple(); }, []);
  useExitConfirm();

  const today = toDateStr(getLogicalDate());
  const date = toDateStr(currentDate);
  const other = isOtherDay(date, today);
  // Dải ngày cuộn tự do; showWeek đưa nó về tuần của một ngày (object mới mỗi lần → lần nào cũng đưa về)
  const [week, setWeek] = useState({ date });
  const showWeek = (d) => setWeek({ date: d });
  const goDay = (d) => setCurrentDate(new Date(`${d}T00:00:00`));
  const goToday = () => { showWeek(today); goDay(today); };
  const tapped = useRef(null);
  const tapDay = (d) => { tapped.current = d === date ? null : d; goDay(d); };

  // Ngày đổi từ ngoài (về hôm nay, thông báo…) → dải về tuần của ngày đó; bấm ngay trên dải thì dải đứng yên
  useLayoutEffect(() => {
    if (tapped.current !== date) showWeek(date);
    tapped.current = null;
  }, [date]);

  // Bấm số ngày lớn → khay Chọn ngày (Figma S6, 58819:1657); ngày đã qua bấm được như thường
  const [pickDate, setPickDate] = useState(false);
  // Bấm tên chi nhánh → khay Chọn chi nhánh (Figma B1, #54)
  const [pickBranch, setPickBranch] = useState(false);
  const barVisible = showBar && !pickDate && !pickBranch;
  const branch = branches.find(b => b.id === filterBranch) || branches[0];
  const branchName = branch ? headerBranchName(branch.name) : 'Chọn chi nhánh';
  const headerReady = !!branch || !loading; // chưa biết chi nhánh thì để trống, biết rồi mới mờ dần vào
  // Tên chi nhánh 20px như Figma; tên dài không vừa thì nhỏ dần (tới 15px) thay vì xuống dòng
  const branchBtn = useRef(null);
  useLayoutEffect(() => {
    const el = branchBtn.current?.querySelector('.ph-branch-name');
    if (!el) return;
    const fit = () => {
      let size = 20;
      el.style.fontSize = '';
      while (size > 15 && el.lastElementChild.scrollWidth > el.clientWidth + 1) el.style.fontSize = `${--size}px`;
    };
    fit();
    window.addEventListener('resize', fit);
    // Đo lúc font chưa tải xong là đo bằng font dự phòng (rộng hơn) → chữ bị thu nhỏ oan; tải xong thì đo lại
    document.fonts?.addEventListener?.('loadingdone', fit);
    return () => {
      window.removeEventListener('resize', fit);
      document.fonts?.removeEventListener?.('loadingdone', fit);
    };
  }, [branchName, headerReady]);

  // Rời Home sang Chat rồi quay lại → luôn mở hôm nay
  const wasChat = useRef(chatOpen);
  useEffect(() => {
    if (wasChat.current && !chatOpen) goToday();
    wasChat.current = chatOpen;
  }, [chatOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  const longest = Math.max(0, ...services.filter(s => s.is_active !== false && !isPlaceholder(s)).map(s => Number(s.duration_minutes) || 0));
  const sectionOpts = { employees, schedules, tourOrder, dayOrder, longest, now: other ? null : toDateStr(now) === today ? hmNow(now) : '00:00' };
  const live = useMemo(
    // Sau giờ chốt ngày (getLogicalDate), "hôm nay" của spa đã là ngày mai trong khi đồng hồ còn ở tối nay → coi như đầu ngày
    () => homeSections({ bookings, ...sectionOpts }),
    [bookings, employees, schedules, tourOrder, dayOrder, longest, now, other, today] // eslint-disable-line react-hooks/exhaustive-deps
  );
  // Đang kéo một người rảnh: Home đứng yên tới khi buông, dữ liệu mới và mèo check-in chờ
  const [still, setStill] = useState(null);
  useEffect(() => setStill(null), [date, filterBranch, loading, loadError]);
  const sections = still?.sections || live;
  const [flying, setFlying] = useState(0); // số lần check-in mèo còn đang bay
  const empty = showEmptyCard(sections, !other, flying > 0);

  // Check-in xong (arrivals từ Bookings): mèo mang dấu ✓ tới chỗ mới của khách. Mỗi lần check-in chạy đúng một lần,
  // vẽ lại hay tải lại dữ liệu giữa chừng không làm chạy lại. { id, ids, landed, updated }: ids = khách đang chờ kết quả, landed = khách thật sự được check-in lần này
  const homeRef = useRef(null);
  usePullRefresh(showBar && !chatOpen, homeRef, null, onRefresh, PULL.near); // khay hoặc màn khác đang mở đè lên thì không kéo Home
  const fxRef = useRef(null);
  const flights = useRef(new Map());
  const slide = useRef(null); // đổi danh sách và cho các phần trượt tới chỗ mới
  const blocked = covered || chatOpen || loading || !!loadError;
  useEffect(() => {
    if (still) return;
    for (const a of arrivals) {
      if (flights.current.has(a.id)) continue;
      flights.current.set(a.id, null);
      setFlying(n => n + 1);
      const landed = () => { flights.current.delete(a.id); setFlying(n => n - 1); };
      // Vừa đóng Lịch nhóm: chỉ khách đã đổi chỗ mới bay; không ai bay thì cả danh sách trượt tới chỗ mới
      const next = a.bookings && homeSections({ bookings: a.bookings, ...sectionOpts });
      const move = next && groupMoves(homeSections({ bookings, ...sectionOpts }), next, a.ids);
      if (move && !move.fly.length) {
        const settle = (change) => { cancelAnimationFrame(wait); if (flights.current.has(a.id)) { change(); landed(); onArrivalDone(a); } };
        const wait = requestAnimationFrame(() => settle(() => (move.moved ? slide.current(() => onArrivalSwap(a)) : onArrivalSwap(a))));
        flights.current.set(a.id, () => settle(() => onArrivalSwap(a)));
        continue;
      }
      const ids = move ? move.fly : a.landed;
      const stop = playCheckIn({
        root: homeRef.current, fx: fxRef.current, ids, still: blocked,
        land: landing(next || homeSections({ bookings: mergeCheckedIn(bookings, a.updated), ...sectionOpts }), ids),
        swap: now => (now ? flushSync(() => onArrivalSwap(a)) : onArrivalSwap(a)),
        done: () => onArrivalDone(a),
        end: quiet => (quiet ? landed() : slide.current(landed)) // khách cuối đã tới → thẻ "Trống lịch" hiện lúc này
      });
      if (flights.current.has(a.id)) flights.current.set(a.id, stop);
    }
  }, [arrivals, still]); // eslint-disable-line react-hooks/exhaustive-deps
  // Đổi ngày / chi nhánh, tải lại cả trang hoặc rời Home giữa chừng → dọn mèo, dữ liệu mới vào ngay
  const stopFlights = () => [...flights.current.values()].forEach(stop => stop?.());
  useEffect(() => stopFlights, [date, filterBranch, loading]); // eslint-disable-line react-hooks/exhaustive-deps
  // Khung chờ ↔ danh sách thật: chỉ khi vạch xám hiện ra hoặc hết chờ, không phải mỗi lần dữ liệu làm mới
  const before = useRef(null);
  const wasLoading = useRef(loading);
  const opened = useRef(false); // đã hiện danh sách lần đầu
  const swappedAt = useRef(0);
  useLayoutEffect(() => {
    if (!loading) endBoot();
    if (wasLoading.current === loading) return;
    wasLoading.current = loading;
    swappedAt.current = performance.now();
    if (loading) toBars(homeRef.current, fxRef.current, before.current);
    else toRows(homeRef.current, fxRef.current, before.current, opened.current ? QUICK : FULL);
    if (!loading) opened.current = true;
    before.current = null;
  }, [loading]);
  slide.current = (change) => {
    if (blocked || !homeRef.current || !homeRef.current.animate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) change();
    else moveList(homeRef.current, fxRef.current, () => flushSync(change));
  };
  if (moveRef) moveRef.current = slide.current; // hoàn tác check-in: dòng trượt về chỗ cũ

  // Vuốt trái trên Home = sang Chat, trừ dải ngày vì dải tự cuộn (homeSwipe.js).
  // Nghe ở pha capture: ô check-in chặn pointerdown của nó, nhưng mỗi lần đặt tay đều phải tính lại từ đầu (#60)
  const [swipe] = useState(createSwipe);
  const point = (e) => ({ x: e.clientX, y: e.clientY, id: e.pointerId, week: !!e.target.closest('.ph-week') });
  const onPointerUp = (e) => {
    if (!glance && swipe.up(point(e)) === 'chat') setChatOpen(true);
  };
  // Dòng mới nhận bấm ngay khi bắt đầu hiện, không sớm hơn: lúc đó ở cùng chỗ người dùng còn đang nhìn dòng cũ
  const pressAt = useRef(null);
  const onPointerDownCapture = (e) => {
    if (glance) { e.stopPropagation(); return; }
    swipe.down(point(e));
    pressAt.current = performance.now();
    if (pressAt.current < shownAt(e.target)) e.stopPropagation(); // khỏi tính là chạm giữ
  };
  const onClickCapture = (e) => {
    if (glance) { e.stopPropagation(); e.preventDefault(); onGlanceTap?.(); return; }
    const row = e.target.closest('.ph-bitem, .ph-prow, .ph-card, .ph-sec:not([data-m="sec:staff"]) .ph-sechead');
    const press = e.detail ? pressAt.current : null;
    if (row && !tapAllowed({ pressAt: press, now: performance.now(), swappedAt: swappedAt.current, showAt: shownAt(row) })) { e.stopPropagation(); e.preventDefault(); }
  };
  const swipeProps = { onPointerDownCapture, onClickCapture, onPointerUp, onPointerCancel: swipe.cancel };

  const reorderStaff = (ids, to) => onStaffOrder({ date, base: still ? still.rev : orderRev, ...draftOrder(queueAfterDrop({ ids, to, held: sections.held }), bookings) });

  // Mục nào cũng có key: đóng / mở của mục không phụ thuộc vị trí khi thẻ, khung chờ hay mục khác hiện thêm
  const staffSection = (
    <Section key="staff" id="staff" title="Nhân viên">
      {loading || loadError ? <Bars staff still={!loading} /> : <StaffBody sections={sections} today={!other} onOpen={onOpen} onCreate={onCreate} onHold={onHold}
        onReorder={onStaffOrder && !other && !flying ? reorderStaff : undefined} onLift={() => setStill({ sections, rev: orderRev })} onEnd={() => setStill(null)} />}
    </Section>
  );

  let content;
  if (loading) content = <><Bars />{staffSection}</>;
  else if (loadError) {
    content = <>
      <StateCard tone="error" art={errorArt} title="Lỗi không thể tải lịch" text="Nhấn để thử lại" icon={<ArrowClockwise size={18} />} onTap={onRetry} />
      {staffSection}
    </>;
  } else {
    content = <>
      {empty && <StateCard tone="empty" art={emptyArt} title="Trống lịch" text="Nhấn để thêm lịch hẹn" icon={<Plus size={18} />} onTap={() => onCreate()} />}
      {sections.upcoming.length > 0 && <div className="ph-upcoming" data-m="up"><BookingList rows={sections.upcoming} onOpen={onOpen} onCheckIn={onCheckIn} onHold={onHold} checkingIn={checkingIn} /></div>}
      {sections.unassigned.length > 0 && (
        <Section key="unassigned" id="unassigned" title="Lịch chưa sắp xếp">
          {sections.unassigned.map(g => (
            <div key={groupKey(g)} className="ph-group" data-m={`ug:${groupKey(g)}`}>
              <div className="ph-cust">{g.customer}</div>
              {g.rows.map(r => (
                <HoldRow key={r.booking.id} className="ph-prow svc" data-m={`p:${r.booking.id}`} data-booking-ids={r.booking.id} label={`${r.label} cho ${r.guest}`} aria-busy={!!checkingIn[r.booking.id] || undefined}
                  onTap={() => !checkingIn[r.booking.id] && onOpenIntent(r.booking, r.guest, g.customer)} onHold={onHold && (() => onHold({ booking: r.booking, name: r.guest }))}>
                  <span className={`ph-star${checkingIn[r.booking.id] === 'wait' ? ' wait' : ''}`}><Star size={16} weight="fill" color="#fff" /></span>
                  <span className="ph-pname">{r.label}</span>
                  <span className="ph-pright">{r.guest}</span>
                </HoldRow>
              ))}
            </div>
          ))}
        </Section>
      )}
      {staffSection}
      {sections.finished.length > 0 && (
        <Section key="finished" id="finished" title="Đã hoàn thành" count={sections.finished.length} startClosed>
          <BookingList rows={sections.finished} done onOpen={onOpen} />
        </Section>
      )}
    </>;
  }

  return (
    <>
    <BeforeChange on={loading} take={() => { before.current = snapshot(homeRef.current, fxRef.current); }} />
    <div className={`ph-home${glance ? ' glance' : ''}`} ref={homeRef} data-pull-frame {...swipeProps}>
      <header className="ph-top" data-pull="move" data-pull-sticky>
        <PullIcon /><PullLine />
        <div className="ph-account">
          {headerReady && (
            <button ref={branchBtn} type="button" className="ph-branch tap" aria-haspopup="dialog" onClick={() => setPickBranch(true)}>
              {branch && <span className="ph-branch-img"><img src={branchImage(branch, branches)} alt="" /></span>}
              <Roll className="ph-branch-name" text={branchName} />
              <span className="ph-caret-slot"><CaretDown size={16} color="#44403C" /></span>
            </button>
          )}
        </div>
        <div className="ph-icons">
          <button type="button" className="ph-icon tap" aria-label="Thông báo"
            onClick={e => { e.stopPropagation(); phoneAction('notifications'); }}>
            <Bell size={20} color="#292524" />{phoneUnread > 0 && <span className="ph-unread" aria-label={`${phoneUnread} chưa đọc`} />}
          </button>
          <button type="button" className="ph-icon ph-acct-btn" aria-label="Tài khoản" onClick={() => phoneAction('menu')}>
            <span className="ph-acct tap">{user?.imageUrl ? <img src={user.imageUrl} alt="" /> : getInitial(user?.fullName || 'T', 'T', { upper: true })}</span>
          </button>
        </div>
      </header>

      <div className="ph-sheet" data-pull="move">
        <DayHead date={date} other={other} onPick={() => setPickDate(true)} />
        <WeekStrip date={date} week={week} onPick={tapDay} />
        {content}
        <div className="ph-fx" ref={fxRef} aria-hidden="true" />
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
                <button type="button" className="tap on" aria-label={draft ? 'Lịch mới, có bản nháp' : 'Lịch mới'} onClick={() => onCreate()}><Plus size={24} />{draft && <span className="ph-draft" aria-hidden="true" />}</button>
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
      onClose={picked => { setPickDate(false); if (picked) { showWeek(picked); goDay(picked); } }} />
    <BranchSheet open={pickBranch} branches={branches} value={branch?.id} onClose={() => setPickBranch(false)} onPick={setFilterBranch} />
    </>
  );
}
