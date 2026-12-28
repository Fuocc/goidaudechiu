import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Bed, CalendarDots, Clock, PersonSimpleRun, SpinnerGap, User, Warning } from '@phosphor-icons/react';
import CreateCustomerScreen from '../bookings/CreateCustomerScreen';
import CustomerPickerScreen, { findCustomers } from '../bookings/CustomerPickerScreen';
import DatePickerSheet from '../bookings/DatePickerSheet';
import EditSheet from '../bookings/EditSheet';
import ServicePickerSheet from '../bookings/ServicePickerSheet';
import StaffPickerScreen from '../bookings/StaffPickerScreen';
import TimePickerScreen from '../bookings/TimePickerScreen';
import { dateLabel, hm12, staffAvailability } from '../bookings/editBooking';
import { isPlaceholder, summarize } from '../bookings/serviceList';
import { useBackClose } from '../../hooks/useBackClose';
import { LEVEL } from '../../utils/backLayers';
import Roll from '../../components/motion/Roll';
import { rubber, runSpring } from '../../components/motion/spring';
import { fullHeight, isKeyboardOpen } from '../../utils/keyboardView';
import TitleField from './TitleField';
import { arrivedGuests, bothTitles, clearCode, exactTime, fullTitle, keepIds, keptParts, moveOff, nowMark, pickWord, pillsOf, readTitle, withWord, shortDate, shortTime } from './quickTitle';
import { choose, manyText } from '../bookings/phoneMatch';
import { usePhoneMatch } from '../../hooks/usePhoneMatch';
import PhoneMark from '../../components/PhoneMark';
import { MAX_GUESTS, guestRow, peekAt, restAt, startDay } from './quickSheet';
import './quickCreate.css';

const EMPTY = { customer: null, date: null, time: null, staff: null, service: [], byPhone: null }; // byPhone: đã trả lời "khách nào có số này" { digits, customer }, customer null = khách mới
const BLANK = { text: '', caret: 0, off: [], keep: keepIds({ list: [], ids: [], next: 0 }, '') };
const toMin = t => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; };
const hhmm = m => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const addDay = (d, n) => { const [y, m, x] = d.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1, x + n)); return t.toISOString().slice(0, 10); };
const COUNT = ['', 'Một', 'Hai', 'Ba', 'Bốn', 'Năm'];
const dmy = d => d.split('-').reverse().map(Number).join('/'); // '2027-12-25' → '25/12/2027'
const dayNow = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
// Tìm khách theo cả "Chị Thuỷ" lẫn "C Thuỷ" (hồ sơ cũ)
const findBoth = q => Promise.all(bothTitles(q).map(findCustomers)).then(lists => [...new Map(lists.flat().map(c => [c.id, c])).values()]);
const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// Ghi chú: ô tự cao theo chữ
function NoteField({ value, inputRef, onChange }) {
  return (
    <div className="qc-grow qc-note">
      <span aria-hidden="true">{(value || 'Thêm ghi chú') + '\u200b'}</span>
      <textarea ref={inputRef} rows={1} value={value} placeholder="Thêm ghi chú" aria-label="Ghi chú" autoComplete="off" spellCheck={false} enterKeyHint="done"
        onChange={e => onChange(e.target.value.replace(/\n/g, ' '))}
        onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.blur(); } }} />
    </div>
  );
}

/**
 * "Lịch mới" mở từ + ở Home (#55, Figma A1–A3). init: { date, employee }: ngày đang xem, nhân viên nếu mở từ một dòng đang rảnh.
 * Tiêu đề là một dòng chữ thường (TitleField): gõ tắt hiểu được thì sáng lên tại chỗ, bấm vào thì tắt / bật. Chọn ở các dòng dưới = sửa đúng chữ đó.
 * Bàn phím mở: khay đứng yên, các dòng nhường chỗ cho một hàng biểu tượng ngay trên bàn phím (chủ 26/12), "Tạo lịch" ở đáy khuất sau bàn phím nên có nút "Tạo" ở trên.
 * Cả khay chỉ có một vùng cuộn (.qc-main), không hiện thanh cuộn.
 * today = ngày thật ("hôm nay", "Bây giờ"); homeDay = ngày Home coi là hôm nay, sau giờ chốt là ngày mai.
 * stage: 'full' | 'peek' (còn 40% màn để liếc Home), đổi qua onStage. init.draft: nháp mở lại. onClose(nháp hoặc null).
 * onCreate(form) → true khi đã tạo xong. loadDay(date, fresh) như màn Chọn giờ (S5).
 */
export default function QuickCreateSheet({ open, init, today, homeDay = today, services = [], employees = [], hoursOf, loadDay, onRefreshServices, busy, stage = 'full', onStage, onCreate, onKeep, onClose }) {
  const [shown, setShown] = useState(false);
  const [title, setTitle] = useState(BLANK);
  const [note, setNote] = useState('');
  const [set, setSet] = useState(EMPTY); // khách có hồ sơ, và những gì chọn ở các màn chọn mà không viết được thành chữ
  const [typing, setTyping] = useState(false);
  const [picker, setPicker] = useState(null); // guests | date | time | staff | service
  const [newCust, setNewCust] = useState({ open: false, query: '' }); // C1, mở đè lên màn chọn khách
  const [staffRows, setStaffRows] = useState(null); // null = đang tải
  const [now, setNow] = useState(nowMin);
  const parked = useRef(null);
  const [ask, setAsk] = useState({ open: false }); // khay hỏi lại ngày đã qua: { open, date, was }
  const [agreed, setAgreed] = useState(null); // ngày của năm sau đã được đồng ý, hoặc tự chọn trên lịch
  const nameRef = useRef(null);
  const noteRef = useRef(null);
  const sheetRef = useRef(null);
  const drag = useRef(null);
  const ate = useRef(-1e9); // lần kéo khay gần nhất
  const bodyRef = useRef(null);
  const waitDay = useRef(false); // bấm Tạo lịch khi chưa hiểu ngày → chọn ngày xong thì tạo tiếp
  const waitGuest = useRef(false); // bấm Tạo lịch khi chưa có khách → chọn khách xong thì tạo tiếp
  const waiting = useRef(false); // bấm Tạo lịch khi chưa có giờ → chọn giờ xong thì tạo luôn
  const toEnd = useRef(false); // vừa đổi chữ hộ người dùng → con trỏ về cuối

  const filling = useRef(false); // khay vừa mở: lượt vẽ đầu còn chữ của lần mở trước
  useLayoutEffect(() => {
    if (!open) return;
    filling.current = true;
    const d = init?.draft;
    setTitle(d?.title || BLANK); setNote(d?.note || ''); setTyping(false); setPicker(null); setNow(nowMin());
    // Nháp gõ lúc đang xem ngày khác: giữ đúng ngày đó
    setSet(d ? { ...d.set, date: d.set.date ?? (d.viewDate === (init?.date || today) ? null : d.viewDate) } : { ...EMPTY, staff: init?.employee?.id || null });
    toEnd.current = !!d;
    setNewCust({ open: false, query: '' });
    setAsk(a => ({ ...a, open: false })); setAgreed(d?.agreed || null); setHeld(null);
    waiting.current = false; waitDay.current = false; waitGuest.current = false;
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  // "Bây giờ" tự nhích khi khay mở qua một mốc mới
  useEffect(() => {
    if (!open) return undefined;
    let id = 0;
    const next = () => { id = setTimeout(() => { setNow(nowMin()); next(); }, 60050 - (Date.now() % 60000)); };
    next();
    return () => clearTimeout(id);
  }, [open]);
  // Khay lên / xuống bằng lò xo, bắt lại được giữa chừng khi kéo
  const [mounted, setMounted] = useState(open);
  // Các màn chọn nặng: dựng sau khi khay đã đứng yên (hoặc khi bấm sớm hơn), để lúc trượt lên không khựng
  const [built, setBuilt] = useState(false);
  const y = useRef(null);
  const stop = useRef(null);
  const movedAt = useRef(0); // lần cuối khay còn chạy: câu mẫu chỉ đổi khi khay đã đứng yên 5 giây
  const place = (v) => { y.current = v; movedAt.current = performance.now(); if (sheetRef.current) sheetRef.current.style.transform = v ? `translateY(${v}px)` : ''; };
  const travel = (to, v = 0, onDone) => {
    stop.current?.();
    stop.current = null;
    if (reduced()) { place(to); onDone?.(); return; }
    stop.current = runSpring({ from: y.current ?? to, v, to, onFrame: place, onDone: () => { stop.current = null; onDone?.(); } });
  };
  const speed = useRef(0); // đà lúc thả tay, dùng cho lúc đóng
  useLayoutEffect(() => { if (open) setMounted(true); }, [open]);
  useLayoutEffect(() => {
    if (!mounted) return undefined;
    const h = sheetRef.current.offsetHeight + 112; // kể cả hai nút tròn phía trên
    if (open) {
      if (y.current === null) place(h);
      setShown(true);
      travel(0, 0, () => setBuilt(true));
    } else {
      setShown(false);
      travel(h, Math.max(600, speed.current), () => { y.current = null; setMounted(false); setBuilt(false); });
    }
    speed.current = 0;
    return undefined;
  }, [open, mounted]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { stop.current?.(); }, []);
  // Hai nấc của khay
  const full = useRef(0); // chiều cao màn khi không có bàn phím
  const spot = to => (to === 'peek' ? peekAt(sheetRef.current.offsetHeight, full.current || window.innerHeight) : 0);
  const placed = useRef(stage);
  useLayoutEffect(() => {
    if (!open || !mounted || placed.current === stage) { placed.current = stage; return; }
    placed.current = stage;
    if (stage === 'peek' && sheetRef.current.contains(document.activeElement)) document.activeElement.blur(); // cất bàn phím
    travel(spot(stage), speed.current);
    speed.current = 0;
  }, [stage, open, mounted]); // eslint-disable-line react-hooks/exhaustive-deps

  // Không có gì để cuộn → kéo quanh tiêu đề là kéo khay
  const settle = useCallback(() => { const el = bodyRef.current; el?.classList.toggle('still', el.scrollHeight <= el.clientHeight + 1); }, []);
  useLayoutEffect(() => { if (open) settle(); });

  // Bàn phím: mở / đóng theo chiều cao thật của màn, cho cả hai kiểu trình duyệt (cả trang thấp đi, hoặc chỉ visualViewport)
  useEffect(() => {
    if (!open || !mounted) return undefined;
    const vv = window.visualViewport;
    let screen = null, pad = 0, timer = 0;
    const fit = (e) => {
      const seen = vv ? vv.height * (vv.scale || 1) : window.innerHeight;
      const view = Math.min(window.innerHeight, seen);
      screen = fullHeight(screen, { width: window.innerWidth, view, typing: true });
      full.current = screen.full;
      const isOpen = isKeyboardOpen({ typing: true, full: screen.full, view });
      clearTimeout(timer);
      // Bàn phím hạ dần từng nấc: hàng biểu tượng đứng yên tới khi nó đóng hẳn hoặc thôi hạ, để không giật theo từng nấc
      if (e && isOpen && pad && screen.full - view < pad) { timer = setTimeout(fit, 160); return; }
      pad = isOpen ? Math.round(screen.full - view) : 0;
      const css = sheetRef.current?.style;
      css?.setProperty('--full', `${Math.round(screen.full)}px`);
      css?.setProperty('--pad', `${pad}px`);
      css?.setProperty('--up', `${Math.round(vv?.offsetTop || 0)}px`);
      setTyping(isOpen);
      settle();
    };
    fit();
    window.addEventListener('resize', fit);
    vv?.addEventListener('resize', fit);
    vv?.addEventListener('scroll', fit);
    return () => { clearTimeout(timer); window.removeEventListener('resize', fit); vv?.removeEventListener('resize', fit); vv?.removeEventListener('scroll', fit); };
  }, [open, mounted, settle]);

  // Bấm Tạo lịch rồi còn câu hỏi: đọc theo đúng lúc bấm cho tới khi trả lời xong. "9h" bấm lúc 9:00, trả lời lúc 9:01 vẫn là 9 giờ sáng (người kiểm thử 26/12)
  const [held, setHeld] = useState(null);
  const viewDate = init?.date || today;
  const clock = held || { now, today, homeDay };
  const read = (text, off = title.off, extra = {}) => {
    const run = (day) => {
      const h = hoursOf?.(day) || {};
      return readTitle(text, services, employees, { today: clock.today, doubt: title.doubt, viewDate: set.date || viewDate, now: clock.now, open: h.open, close: h.close, off, customer: set.customer?.name, ...extra });
    };
    const r = run(set.date || viewDate);
    return r.date && r.date !== (set.date || viewDate) ? run(r.date) : r; // giờ mở cửa theo đúng ngày đã gõ
  };
  // Đọc ngay theo từng chữ: nền sáng, các dòng và biểu tượng đổi cùng lúc
  const live = useMemo(() => read(title.text, title.off, { caret: title.caret }), [title, set, services, employees, today, viewDate, now, held]); // eslint-disable-line react-hooks/exhaustive-deps
  // Vài số điện thoại gõ kèm tên → khách đã lưu (docs/booking-rules.md). Dòng chữ giữ nguyên, chỉ dòng Khách đổi
  const { found, look } = usePhoneMatch(set.customer ? null : live.phone, open);
  const byPhone = (r, s, list) => {
    if (s.customer || !r.phone) return { customer: s.customer };
    if (s.byPhone?.digits === r.phone.digits) return { customer: s.byPhone.customer };
    const c = choose(r.phone, list || {});
    return { customer: c.kind === 'pick' ? c.customer : null, ask: c.kind === 'ask' ? c : null };
  };
  const match = byPhone(live, set, found), guest = match.customer;
  const lit = live.phone && (guest || match.ask) ? { type: 'phone', value: live.phone.digits, start: live.phone.start, end: live.phone.end } : null;
  const marks = useMemo(() => (lit ? [...live.marks, lit].sort((a, b) => a.start - b.start) : live.marks), [live, lit?.start, lit?.end]); // eslint-disable-line react-hooks/exhaustive-deps
  const pills = useMemo(() => pillsOf(marks, title.text), [marks, title.text]);

  // Mọi thứ sẽ lưu, theo một lần đọc r (và những gì chỉ giữ ở dòng: s)
  const byId = id => services.find(s => s.id === id);
  const view = (r, s = set) => {
    const serviceIds = r.serviceIds.length ? r.serviceIds : s.service;
    const mine = r.perGuest ? r.perGuest[0] : serviceIds; // khách đầu: nhân viên đã chọn làm cho khách này
    const time = r.time ?? (r.odd ? null : s.time);
    const day = r.date ?? s.date ?? startDay({ here: r.here && !r.odd && !r.oddDate, time, viewDate, homeDay: clock.homeDay, today: clock.today, now: held ? held.now : nowMin() });
    return { guests: r.guests ?? 1, date: day, time, staffId: r.staffId ?? s.staff, serviceIds, mine,
      minutes: summarize(mine.length ? mine : services.filter(isPlaceholder).slice(0, 1).map(x => x.id), byId).minutes || 60 };
  };
  const hasGuest = (r, s = set) => !!(r.guest || r.guests || s.customer);
  const { guests, date, time, staffId, serviceIds, minutes } = view(live);
  const unsure = !!live.dateWas && agreed !== date; // ngày không kèm năm đã qua năm nay: đang hiểu là năm sau, chưa hỏi
  const gone = !!live.date && live.date < today; // gõ hẳn một ngày đã qua (có năm)
  const odd = !!live.odd && !live.odd.typing; // giống giờ mà không hiểu: nói ra, và hỏi giờ khi bấm Tạo lịch
  // Gõ hai ngày khác nhau, hoặc chỉ có ngày trong lời dặn ("mai về sớm") mà khác ngày đang hiện: phải hỏi
  const asksDay = (r, day) => !!r.dayAsk && (r.dayAsk.typed || !r.dayAsk.options.length || r.dayAsk.options.some(o => o.value !== day));
  const unsureNote = asksDay(live, date) && !live.dayAsk.typing, unsureTime = !!live.timeAsk && !live.timeAsk.typing;
  const oddDay = !!live.oddDate && !live.oddDate.typing;
  const unsureDay = !!live.unclear?.options.includes('date'), unsureStaff = !!live.unclear?.options.includes('staff') && !unsureDay;
  const strayNow = !!live.stray && !live.stray.typing;
  const ready = hasGuest(live);
  const given = init?.employee?.id || init?.draft?.given; // nhân viên có sẵn vì mở từ dòng đang rảnh, không phải người dùng nhập
  // Đã nhập gì đó: đóng khay thì giữ làm nháp
  const dirty = ready || !!(title.text.trim() || note.trim() || set.date || set.time || set.service.length || (set.staff && set.staff !== given));
  // Chưa có tên khách: nói ở dòng Khách, và "Tạo lịch" mở màn chọn khách thay vì tắt không lý do
  const noGuest = !ready && dirty;
  const start = time || (date === today && !odd && !live.needTime ? hhmm(nowMark(now)) : null);
  const real = ids => ids.filter(id => byId(id) && !isPlaceholder(byId(id)));
  const arrivedOf = (r, v, clock) => arrivedGuests({ here: r.here && !r.odd && !r.oddDate && !r.needTime, date: v.date, today, time: v.time, now: clock, staffId: v.staffId, serviceIds: real(v.mine) });
  const arrived = arrivedOf(live, view(live), now);
  // Giờ hôm nay đã qua: vẫn lưu được (ghi lại khách đã làm), nhưng nói rõ. Giờ xếp theo mốc 5 phút nên mốc hiện tại chưa tính là qua
  const past = !!time && date === today && toMin(time) < Math.floor(now / 5) * 5 && !arrived;

  const onTitle = (text, caret) => {
    setHeld(null);
    stopLooking();
    if (set.customer && read(text).linked === false) setSet(s => ({ ...s, customer: null })); // sửa chính cái tên = không còn là khách đã chọn
    setTitle(t => ({ text, caret, off: moveOff(t.off, t.text, text), keep: keepIds(t.keep, text), doubt: t.doubt }));
  };
  // Bấm vào một chữ: tắt thì nó là chữ thường, bấm lại thì sáng lên
  const toggle = (at) => setTitle((t) => {
    const was = t.off.find(o => at >= o.start && at < o.end);
    const mark = marks.find(m => at >= m.start && at < m.end);
    if (!was && !mark) return t;
    if (was?.as && was.as.type !== 'name') return { ...t, off: t.off.map(o => (o === was ? { start: o.start, end: o.end } : o)) };
    return { ...t, off: was ? t.off.filter(o => o !== was) : [...t.off, { start: mark.start, end: mark.end }] };
  });

  // Đổi chữ hộ người dùng: con trỏ về cuối, sau một dấu cách để gõ tiếp
  const fill = (line, off = []) => {
    const text = line.trim() ? `${line.trim()} ` : '';
    toEnd.current = true;
    setTitle(t => ({ text, caret: text.length, off: moveOff(off, line, text), keep: keepIds(t.keep, text), doubt: t.doubt }));
  };
  useLayoutEffect(() => {
    if (!toEnd.current) return;
    toEnd.current = false;
    const el = nameRef.current;
    el?.setSelectionRange(el.value.length, el.value.length);
  }, [title]);
  // Chọn ở một dòng: đổi hoặc thêm đúng chữ đó. Chữ không diễn tả được (tên trùng, chưa có tên khách…) thì chỉ giữ ở dòng
  const put = (want) => {
    let text = title.text, off = title.off;
    const next = { ...set };
    if (want.now && live.needTime && live.marks.some(m => m.type === 'date' && m.as?.part)) want = { ...want, date: today }; // "tối nay" rồi chọn "ngay bây giờ" → "hôm nay"
    // Chọn hẳn ngày / giờ ở dòng bên dưới: các chữ còn phân vân thành ghi chú
    if (want.time !== undefined) off = off.filter(o => o.as?.type !== 'time');
    if (want.date && live.dayAsk) off = [...off, ...live.dayAsk.rest];
    if (want.time !== undefined && live.timeAsk) off = [...off, ...live.timeAsk.rest];
    if (want.date && want.date !== date) setAgreed(want.date);
    const step = (t) => { off = moveOff(off, text, t); text = t; };
    if (want.now && live.needTime) step(withWord(text, live.marks, 'part', ''));
    const spanNow = (t, key) => read(t, moveOff(off, text, t))[key] || {}; // chữ giờ vừa thay xong thì chỗ của chữ ngày có thể đã dời
    if (want.time !== undefined && live.odd) step(withWord(text, [{ type: 'odd', ...live.odd }], 'odd', want.time ? shortTime(want.time) : '')); // giờ vừa chọn thay đúng chỗ chữ không hiểu
    if (want.date && live.oddDate) step(withWord(text, [{ type: 'odd', ...live.oddDate, ...(want.time !== undefined && live.odd ? spanNow(text, 'oddDate') : {}) }], 'odd', shortDate(want.date, today)));
    const readNow = t => read(t, moveOff(off, text, t));
    const change = (type, value) => {
      const has = readNow(text).marks.some(m => m.type === type);
      const empty = value === null || value.length === 0;
      if (!has && (empty || (type === 'date' && value === viewDate && homeDay <= today))) { next[type] = empty ? EMPTY[type] : null; return; }
      const t = empty ? null : pickWord(text, type, value, readNow);
      if (t === null) step(withWord(text, readNow(text).marks, type, type === 'service' && live.counted && guests > 1 ? `${guests}ng` : '')); // bỏ "2ydc" thì vẫn là 2 khách
      else step(t);
      next[type] = t === null && !empty ? value : EMPTY[type];
    };
    for (const type of ['date', 'time', 'staff', 'service']) if (want[type] !== undefined) change(type, want[type]);
    if (want.time === undefined && live.time && readNow(text).time !== live.time) change('time', live.time); // đổi ngày không làm "8h" thành giờ khác
    setSet(next);
    if (text !== title.text) fill(text, off);
    asking.current = text;
    return { r: read(text, off), s: next };
  };
  const guestPicked = (customer, first, rest) => {
    const go = waitGuest.current;
    waitGuest.current = false;
    const s = { ...set, customer };
    // "Lan Anh mai 5h" rồi chọn khách từ danh sách: chữ "mai" vẫn chưa rõ, vẫn phải hỏi
    const doubt = live.unclear && !live.unclear.team ? title.text.slice(live.unclear.start, live.unclear.end) : null;
    const line = `${first} ${rest.text}`;
    const off = rest.off.map(x => ({ ...x, start: x.start + first.length + 1, end: x.end + first.length + 1 }));
    setSet(s);
    fill(line, off);
    setTitle(t => ({ ...t, doubt }));
    setPicker(null);
    asking.current = `${line.trim()} `;
    if (go) submit({ r: read(asking.current, off, { customer: customer?.name, doubt }), s });
  };
  const pickCustomer = (c) => {
    let rest = keptParts(title.text, live);
    if (live.linked) { // các chữ sau tên khách cũ giữ nguyên
      const from = title.text.indexOf(set.customer.name) + set.customer.name.length, tail = title.text.slice(from), lead = tail.length - tail.trimStart().length;
      rest = { text: tail.trim(), off: title.off.filter(x => x.start >= from).map(x => ({ ...x, start: x.start - from - lead, end: x.end - from - lead })) };
    }
    guestPicked(c, c.name, rest);
  };
  // "Không hẹn trước" = gõ "kl": bỏ tên, giữ các chữ khác
  const pickWalkIn = () => guestPicked(null, guests > 1 ? `${guests}kl` : 'kl', keptParts(title.text, live, ['guests']));
  const asked = useRef(0); // lần tải người rảnh gần nhất: trả lời trễ của lần trước thì bỏ
  const freeStaff = async (fresh = false) => {
    const s = start || '09:00', day = await loadDay(date, fresh);
    return staffAvailability({ employees, schedules: day.schedules, bookings: day.bookings, start: s, end: hhmm(toMin(s) + minutes) });
  };
  const refreshStaff = async () => { // kéo để tải lại
    const n = ++asked.current, rows = await freeStaff(true);
    if (n === asked.current) setStaffRows(rows);
  };
  const openPicker = async (kind) => {
    if (stage !== 'full') onStage('full');
    if (sheetRef.current?.contains(document.activeElement)) document.activeElement.blur(); // đóng bàn phím
    const n = ++asked.current;
    if (!built) { setBuilt(true); await new Promise(go => requestAnimationFrame(() => requestAnimationFrame(go))); if (n !== asked.current) return; } // có màn rồi mới trượt vào
    if (kind === 'staff') setStaffRows(null);
    setPicker(kind);
    if (kind !== 'staff') return;
    let rows;
    try {
      rows = await freeStaff();
    } catch {
      rows = employees.map(e => ({ id: e.id, name: e.name, free: false, label: 'Chưa rõ lịch' })); // vẫn chọn được, trùng giờ thì lúc lưu sẽ hỏi
    }
    if (n === asked.current) setStaffRows(rows);
  };

  const askedAt = useRef(0); // câu hỏi vừa hiện hoặc vừa thay câu trước: bấm đúp không trả lời luôn câu sau
  const askNow = (want) => {
    askedAt.current = performance.now();
    if (sheetRef.current?.contains(document.activeElement)) document.activeElement.blur();
    setAsk({ open: true, ...want });
  };
  // Hỏi lần lượt khi còn chỗ chưa rõ: khách, số khách, ngày, giờ. Giờ và "Đã tới" tính lúc bấm; hỏi trùng lịch hay mạng chậm thì vẫn gửi đúng giờ đó
  const asking = useRef(''); // dòng chữ vừa đổi hộ, trước khi React vẽ lại
  const looking = useRef(null); // đang tìm khách theo số trước khi lưu; sửa chữ hoặc đóng khay thì thôi
  const [finding, setFinding] = useState(false);
  const stopLooking = () => { looking.current = null; setFinding(false); };
  const submit = async ({ r, s = set, dateOk = false, timeOk = false } = {}) => {
    if (busy || looking.current || !open) return; // khay đang trượt đi sau khi lưu mà nút vẫn bấm được
    if (!r) { r = read(title.text, title.off); asking.current = title.text; setHeld(clock); }
    const line = asking.current;
    setTitle(t => (t.caret === undefined ? t : { ...t, caret: undefined })); // bấm Tạo lịch = đã gõ xong: chữ cuối không còn là chữ gõ dở, câu trả lời cũng đọc như vậy
    if (r.unclear) { askNow({ kind: 'unclear', word: line.slice(r.unclear.start, r.unclear.end), options: r.unclear.options, day: r.unclear.date, staffId: r.unclear.staffId, team: r.unclear.team, alt: r.unclear.alt, titled: r.unclear.titled }); return; }
    if (r.stray?.number) { askNow({ kind: 'number', word: line.slice(r.stray.start, r.stray.end), ...r.stray.number }); return; }
    if (!hasGuest(r, s)) { if (noGuest) { waitGuest.current = true; openPicker('guests'); } return; }
    if (r.dup) { const crew = r.team || [r.staffId]; askNow({ kind: 'dup', word: line.slice(r.dup.start, r.dup.end), others: employees.filter(e => !crew.includes(e.id)).slice(0, 6).map(e => e.id) }); return; }
    if (!dateOk && asksDay(r, view(r, s).date)) { askNow({ kind: 'day', line, word: r.dayAsk.word || line.slice(r.dayAsk.start, r.dayAsk.end), typed: r.dayAsk.typed, days: [...(r.dayAsk.typed ? [] : [view(r, s).date]), ...r.dayAsk.options.map(o => o.value).filter(d => r.dayAsk.typed || d !== view(r, s).date)] }); return; }
    if (!timeOk && r.timeAsk) { askNow({ kind: 'time', line, word: r.timeAsk.word, times: r.timeAsk.options.map(o => o.value) }); return; }
    if (r.stray) { askNow({ kind: 'stray', word: line.slice(r.stray.start, r.stray.end) }); return; }
    let list = found;
    if (r.phone && !s.customer && s.byPhone?.digits !== r.phone.digits && (list?.digits !== r.phone.digits || (list.byName && list.name !== r.phone.name))) {
      const turn = {};
      looking.current = turn;
      setFinding(true);
      try { list = await look(r.phone); } catch { list = null; }
      if (looking.current !== turn) return;
      stopLooking();
      if (!list) { askNow({ kind: 'lost', digits: r.phone.digits }); return; }
    }
    const { customer, ask: which } = byPhone(r, s, list);
    if (which) { askNow({ kind: 'phone', digits: r.phone.digits, name: fullTitle(r.phone.name), people: which.rows, why: which.why, count: which.count, more: which.more }); return; }
    if (r.either) { askNow({ kind: 'either', options: r.either.options }); return; }
    if (r.team && r.team.length > (r.guests ?? 1)) { askNow({ kind: 'team', picked: r.team.length, said: r.guests, names: r.team.map(id => employees.find(e => e.id === id)?.name).join(', ') }); return; }
    if (r.crowd) { askNow({ kind: 'crowd', ...r.crowd, same: !r.perGuest }); return; }
    if (r.vague) { askNow({ kind: 'service', options: r.vague.options, word: line.slice(r.vague.start, r.vague.end) }); return; }
    const v = view(r, s);
    if (v.guests > MAX_GUESTS) { askNow({ kind: 'many', picked: v.guests }); return; }
    if (r.oddDate) { waitDay.current = true; openPicker('date'); return; }
    // held: câu hỏi để qua đêm, ngày lúc bấm đã qua thì hỏi lại ngày
    if (!dateOk && ((r.dateWas && agreed !== v.date) || (r.date && r.date < today) || (held && v.date < dayNow()))) { askNow({ kind: 'date', date: v.date, was: r.dateWas }); return; }
    const minute = nowMin();
    const at = v.time || (v.date === today && !r.needTime ? hhmm(nowMark(minute)) : null);
    if (!at || (r.odd && !timeOk)) { waiting.current = true; openPicker('time'); return; }
    await onCreate({
      customer, name: customer ? r.name : fullTitle(r.name), guests: v.guests, date: v.date, start: at, end: hhmm(toMin(at) + v.minutes), staffId: v.staffId || '',
      serviceIds: r.perGuest ? v.mine : v.serviceIds, perGuest: r.perGuest, team: r.team,
      notes: [note.trim(), r.note, r.extra].filter(Boolean).join(', '), // chữ thừa sau tên khách đã chọn: vào ghi chú, không mất và không đổi khách
      arrived: arrivedOf(r, v, minute)
    });
    setHeld(null);
  };
  // Trả lời "mấy khách?": sửa đúng chữ trong ô rồi lưu tiếp
  const setPeople = (n) => {
    const last = live.marks.findLast(m => m.type === 'guests');
    const text = n > ask.said ? title.text.slice(0, last.start) + title.text.slice(last.start, last.end).replace(/^\d+/, n) + title.text.slice(last.end)
      : pickWord(title.text, 'service', live.serviceIds, t => read(t, moveOff(title.off, title.text, t)));
    if (!text) return;
    const off = moveOff(title.off, title.text, text);
    fill(text, off);
    asking.current = text;
    submit({ r: read(text, off) });
  };

  // "mai" sau "Lan Anh": ngày mai, nhân viên hay tên khách. Viết lại cho rõ rồi lưu tiếp
  const setUnclear = (key) => {
    const u = live.unclear;
    if (!u) return;
    let text = title.text, off = title.off, s = set;
    const doubted = !!title.doubt; // chữ thừa của tên đã gõ trước khi chọn khách
    // Giữ đúng câu trả lời ở chữ đó (as), chữ trong ô không đổi và không bị đọc lại
    if (key === 'name' && doubted) { text = `${title.text.slice(0, u.start)}${title.text.slice(u.end).trimStart()}`; off = moveOff(off, title.text, text); }
    else off = [...off, { start: u.start, end: u.end, as: key === 'date' ? { type: 'date', value: u.date } : key === 'both' ? { type: 'staff', value: u.team[0], team: u.team } : key === 'staff' ? (u.team ? { type: 'staff', value: u.alt[0], ...(u.alt.length > 1 ? { team: u.alt } : {}) } : { type: 'staff', value: u.staffId }) : { type: 'name' } }];
    if (key === 'name' && !doubted && set.customer) s = { ...set, customer: null }; // "Lan Anh mai" là một khách khác "Lan Anh"
    setSet(s);
    fill(text, off);
    setTitle(t => ({ ...t, doubt: null }));
    asking.current = text;
    submit({ r: read(text, off, { customer: s.customer?.name, doubt: null }), s });
  };

  // Chữ lạ sau giờ / số khách: tên khách hay ghi chú
  // "930": số điện thoại, giờ, ngày hay ghi chú
  const setStray = (type) => {
    if (!live.stray) return;
    const [kind, value] = type.split('|');
    const off = [...title.off, { start: live.stray.start, end: live.stray.end, as: { type: kind, ...(kind === 'time' ? { value: exactTime(value) } : value ? { value } : {}) } }];
    fill(title.text, off);
    asking.current = title.text;
    submit({ r: read(title.text, off) });
  };

  // Nhiều khách có số đó, hoặc tên khác: nhớ câu trả lời cho đúng số này, không hỏi và không tự chọn lại
  const setPhone = (key) => {
    const s = { ...set, byPhone: { digits: ask.digits, customer: ask.people?.find(c => String(c.id) === key) || null } };
    setSet(s);
    asking.current = title.text;
    submit({ r: read(title.text), s });
  };

  // Hai ngày / hai giờ: chữ được chọn là ngày / giờ của lịch, chữ còn lại vào ghi chú. Chọn ngày / giờ khác thì đọc lại lúc chọn xong (put)
  const setWhen = (kind, key) => {
    const w = kind === 'day' ? live.dayAsk : live.timeAsk;
    if (!w) return; // câu hỏi không còn: không tự lưu
    if (key === 'pick') { if (kind === 'day') waitDay.current = true; else waiting.current = true; openPicker(kind === 'day' ? 'date' : 'time'); return; }
    // Câu hỏi để lâu: "8h" đã đổi nghĩa, hoặc dòng chữ đã khác → hỏi lại, không tự lấy giờ khác
    const picked = w.options.find(o => o.value === key)?.off || (kind === 'day' && !w.typed && key === date ? w.rest : null);
    if (!picked || ask.line.trim() !== title.text.trim()) { submit(); return; }
    const off = [...title.off, ...picked];
    fill(title.text, off);
    asking.current = title.text;
    submit({ r: read(title.text, off) });
  };

  // Một người gõ hai lần: thay lần thứ hai bằng người khác, hoặc bỏ
  const setDup = (id) => {
    if (!live.dup) return;
    const before = title.text.slice(0, live.dup.start), after = title.text.slice(live.dup.end);
    const text = id === 'none' ? `${before.trimEnd().replace(/\s*([-–—+&/,]|\svà)$/i, '')}${after}` : `${before}${staffName(id)}${after}`;
    let off = moveOff(title.off, title.text, text);
    if (id !== 'none') off = [...off, { start: before.length, end: before.length + staffName(id).length, as: { type: 'staff', value: id } }];
    fill(text, off);
    asking.current = text;
    submit({ r: read(text, off) });
  };

  // Hai nhân viên mà chưa đủ hai khách: sửa hoặc thêm số khách rồi lưu tiếp
  const setTeam = () => {
    const people = live.marks.findLast(m => m.type === 'guests');
    const text = people && /^\d/.test(title.text.slice(people.start)) ? title.text.slice(0, people.start) + title.text.slice(people.start, people.end).replace(/^\d+/, ask.picked) + title.text.slice(people.end) : `${title.text.trimEnd()} ${ask.picked}ng`;
    const off = moveOff(title.off, title.text, text);
    fill(text, off);
    asking.current = text;
    submit({ r: read(text, off) });
  };

  // "3-4 khách": số vừa chọn thay đúng chỗ đó rồi lưu tiếp
  const setEither = (n) => {
    if (!live.either) return;
    const { start: from, end: to } = live.either;
    const text = title.text.slice(0, from) + title.text.slice(from, to).replace(/^\d+.*?\d+/, n) + (/\d$/.test(title.text.slice(from, to)) ? 'ng' : '') + title.text.slice(to);
    const off = moveOff(title.off, title.text, text);
    fill(text, off);
    asking.current = text;
    submit({ r: read(text, off) });
  };

  // "tbc" là da đầu hay da mặt: thay đúng chữ đó bằng mã rõ rồi lưu tiếp
  const setService = (id) => {
    if (!live.vague) return;
    const text = title.text.slice(0, live.vague.start) + clearCode(services, id) + title.text.slice(live.vague.end);
    const off = moveOff(title.off, title.text, text);
    fill(text, off);
    asking.current = text;
    submit({ r: read(text, off) });
  };

  // Trang tải lại giữa chừng (bản mới, máy dọn bộ nhớ) thì chữ đang nhập vẫn còn làm nháp
  useEffect(() => { if (filling.current) { filling.current = false; return; } if (open) onKeep?.(dirty ? { title, note, set, agreed, viewDate, given } : null); }, [open, title, note, set, agreed]); // eslint-disable-line react-hooks/exhaustive-deps

  // Đóng: không hỏi, chữ đang nhập giữ làm nháp
  const close = () => {
    stopLooking();
    if (busy) { travel(spot(stage)); return; }
    onClose(dirty ? { title, note, set, agreed, viewDate, given } : null);
  };
  useBackClose(open, close, LEVEL.edit);

  if (!mounted) return null;

  // Kéo khay: bằng tay kéo, chỗ trống quanh tiêu đề, hoặc cả khay khi đang ở nấc 40%. Lệch 8px mới tính là kéo
  const grab = (e, d) => {
    stop.current?.(); // bắt khay ngay tại chỗ đang chạy
    stop.current = null;
    d.live = true;
    d.at = e.clientY;
    d.from = y.current || 0;
    d.moves = [[performance.now(), e.clientY]];
    try { sheetRef.current.setPointerCapture(e.pointerId); } catch { /* không sao */ }
  };
  const onDown = (e) => {
    if (e.button || busy) return;
    const grip = e.target.closest('.qc-grip');
    if (!grip && stage !== 'peek' && !e.target.closest('.still .qc-body')) return;
    if (e.pointerType === 'mouse' && e.target.closest('.qc-grow')) return; // đang chọn chữ bằng chuột
    drag.current = { x: e.clientX, at: e.clientY, moves: [] };
    if (grip) grab(e, drag.current);
  };
  const onMove = (e) => {
    const d = drag.current;
    if (!d) return;
    if (!d.live) {
      const dx = Math.abs(e.clientX - d.x), dy = e.clientY - d.at;
      if (Math.max(dx, Math.abs(dy)) < 8) return;
      if (dx > Math.abs(dy) || (dy < 0 && stage === 'full')) { drag.current = null; return; }
      grab(e, d);
    }
    d.moves = [...d.moves.slice(-5), [performance.now(), e.clientY]];
    place(rubber(d.from + e.clientY - d.at));
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d?.live) return;
    const [t0, y0] = d.moves[0], [t1, y1] = d.moves.at(-1);
    if (Math.abs(y1 - y0) > 3 || y.current !== d.from) ate.current = performance.now();
    const v = performance.now() - t1 > 80 || t1 === t0 ? 0 : ((y1 - y0) / (t1 - t0)) * 1000;
    const next = restAt({ stage, y: y.current, v, peek: spot('peek'), sheet: sheetRef.current.offsetHeight });
    speed.current = v;
    if (next === 'close') close();
    else if (next !== stage) onStage(next);
    else { speed.current = 0; travel(spot(stage), v); }
  };
  const eat = (e) => { if (performance.now() - ate.current < 350 && e.detail) { e.stopPropagation(); e.preventDefault(); } }; // vừa kéo xong thì không tính là bấm
  const wake = (e) => { if (stage === 'peek' && e.target.matches('textarea')) onStage('full'); };

  const names = serviceIds.map(id => byId(id)?.name).filter(Boolean).join(', ');
  // Mỗi khách một phần: "1 ydc + yvn, 1 yvv, 1 chưa chọn"
  const shares = (each) => {
    const parts = each.map(ids => ids.map(id => clearCode(services, id)).join(' + ') || 'chưa chọn');
    return [...new Set(parts)].map(x => `${parts.filter(y => y === x).length} ${x}`).join(', ');
  };
  const dayName = d => (d === today ? 'Hôm nay' : d === addDay(today, 1) ? 'Ngày mai' : `${dateLabel(d)}${d.slice(0, 4) === today.slice(0, 4) ? '' : `, ${d.slice(0, 4)}`}`);
  const staffName = id => employees.find(e => e.id === id)?.name || '';
  const say = text => (text.length > 30 ? text : <Roll text={text} />); // chữ dài thì xuống dòng, không cuộn
  // Dòng Khách nói tên sẽ lưu ("C Thuỷ" → "Chị Thuỷ"), khách mới hay khách cũ. Tên đang gõ thì không cuộn từng chữ
  const who = guestRow({ customer: guest, name: fullTitle(live.guest) }).map((part, i, all) => <Fragment key={i}>{i > 0 && <> <span className="dot">·</span> </>}{i && lit ? <PhoneMark phone={part} digits={lit.value} /> : all.length > 1 ? part : say(part)}</Fragment>);
  const button = { disabled: !dirty || busy || finding, onClick: () => submit() };
  const rows = [
    { key: 'guests', icon: PersonSimpleRun, set: !!guest || guests > 1, past: !!match.ask || (noGuest && !typing) || !!live.either || strayNow || guests > MAX_GUESTS, label: match.ask ? 'Khách, chưa rõ khách nào' : live.either ? 'Khách, chưa rõ mấy khách' : noGuest ? 'Khách, chưa có tên' : 'Khách',
      text: strayNow ? say(`Chưa rõ "${title.text.slice(live.stray.start, live.stray.end)}"`) : live.either ? say(`Chưa rõ ${live.either.options.join(' hay ')} khách`) : noGuest && !typing ? say('Chưa có tên khách') : match.ask ? say(manyText(match.ask, live.phone.digits)) : guests > MAX_GUESTS ? say(`${guests} khách, tối đa ${MAX_GUESTS}`) : guests > 1 ? <>{who} <span className="dot">·</span> <Roll text={String(guests)} /></> : who },
    { key: 'date', icon: CalendarDots, set: date !== today, label: oddDay ? 'Ngày, chưa hiểu ngày' : unsureDay || unsureNote ? 'Ngày, chưa rõ' : 'Ngày', past: gone || oddDay || unsureDay || unsureNote, text: unsureNote ? say(`Chưa rõ "${title.text.slice(live.dayAsk.start, live.dayAsk.end)}"`) : unsureDay ? say(`Chưa rõ "${title.text.slice(live.unclear.start, live.unclear.end)}"`) : oddDay ? say('Chưa hiểu ngày') : <>{say(date === today ? 'Hôm nay' : `${dateLabel(date)}${date.slice(0, 4) === today.slice(0, 4) ? '' : `, ${date.slice(0, 4)}`}`)}{gone && <> <span className="dot">·</span> Đã qua</>}</> },
    { key: 'time', icon: Clock, set: !!time, past: past || odd || unsureTime, label: odd ? 'Giờ, chưa hiểu giờ' : unsureTime ? 'Giờ, chưa rõ' : past ? 'Giờ, đã qua giờ này' : 'Giờ',
      text: odd ? say('Chưa hiểu giờ') : unsureTime ? say(live.timeAsk.options.length > 1 ? `Chưa rõ ${live.timeAsk.options.slice(0, 2).map(o => hm12(o.value)).join(' hay ')}` : `Chưa rõ "${live.timeAsk.word}"`) : !start ? say('Chọn giờ') : <>
        {!time && <>Bây giờ <span className="dot">·</span> </>}{say(hm12(start))}
        {past && <> <span className="dot">·</span> Đã qua giờ này</>}
        {!!arrived && <> <span className="dot">·</span> <b>{guests > 1 ? `${arrived} khách đã tới` : 'Đã tới'}</b></>}
      </> },
    { key: 'staff', icon: User, set: !!staffId, past: unsureStaff || !!live.dup, label: unsureStaff ? 'Nhân viên, chưa rõ' : 'Nhân viên', text: unsureStaff ? say(`Chưa rõ "${title.text.slice(live.unclear.start, live.unclear.end)}"`) : say((live.team || [staffId]).map(id => employees.find(e => e.id === id)?.name).filter(Boolean).join(', ') || 'Nhân viên trống') },
    { key: 'service', icon: Bed, set: serviceIds.length > 0, past: !!live.vague, label: live.vague ? 'Dịch vụ, chưa rõ' : 'Dịch vụ', text: live.vague ? say(`Chưa rõ "${title.text.slice(live.vague.start, live.vague.end)}" là dịch vụ nào`) : say(live.perGuest ? shares(live.perGuest) : names || 'Giữ chỗ') }
  ];

  const renderPickers = () => (
    <>
      <CustomerPickerScreen open={picker === 'guests'} query={guest?.name || (match.ask ? live.phone.digits : fullTitle(live.phone ? live.phone.name : live.guest))} search={findBoth} currentId={guest?.id}
        onClose={() => { waitGuest.current = false; setPicker(null); setHeld(null); }}
        onPick={pickCustomer}
        onWalkIn={pickWalkIn}
        onNew={q => setNewCust({ open: true, query: q })} />
      <CreateCustomerScreen open={newCust.open} query={newCust.query}
        onClose={() => setNewCust(s => ({ ...s, open: false }))}
        onSaved={c => { setNewCust(s => ({ ...s, open: false })); pickCustomer(c); }} />
      <DatePickerSheet open={picker === 'date'} value={unsure || gone || date.slice(0, 4) - today.slice(0, 4) > 1 ? today : date} onClose={d => {
        setPicker(null);
        const go = waitDay.current;
        waitDay.current = false;
        if (!go || !d) setHeld(null);
        if (!d) return;
        const said = put({ date: d });
        setAgreed(d);
        if (go) submit({ ...said, dateOk: true });
      }} />
      <TimePickerScreen open={picker === 'time'} date={date} start={time || ''} from={live.partFrom || ''} duration={minutes} employeeId="" employees={employees} loadDay={loadDay} onDot={async () => null} nowRoundsUp
        onClose={r => {
          setPicker(null);
          const go = waiting.current;
          waiting.current = false;
          if (!go || !r) setHeld(null);
          if (!r) return;
          const said = put({ ...(r.date !== date ? { date: r.date } : {}), time: r.now ? null : r.start, now: r.now });
          if (go) submit({ ...said, dateOk: true, timeOk: true });
        }} />
      <StaffPickerScreen open={picker === 'staff'} rows={staffRows} current={staffId || ''} onRefresh={staffRows ? refreshStaff : undefined} onClose={id => { setPicker(null); if (id !== undefined) put({ staff: id || null }); }} />
      <ServicePickerSheet open={picker === 'service'} services={services} initial={serviceIds} onRefresh={onRefreshServices} onClose={ids => { setPicker(null); if (ids && JSON.stringify(ids) !== JSON.stringify(serviceIds)) put({ service: ids }); }}
        onPlaceholder={() => { setPicker(null); put({ service: [] }); }} />
    </>
  );
  // Đang gõ thì các màn chọn (đang đóng) giữ nguyên, không vẽ lại theo từng chữ
  const calm = !picker && !newCust.open;
  if (!(calm && parked.current?.calm && parked.current.built === built)) parked.current = { calm, built, el: built && renderPickers() };

  return (
    <>
      <div className={`qc-ov${shown ? ' open' : ''}${stage === 'peek' ? ' peek' : ''}`} onClick={close}>
        <div ref={sheetRef} className={`qc${typing ? ' typing' : ''}`} role="dialog" aria-modal={stage === 'full'} aria-label="Lịch mới" onClick={e => e.stopPropagation()}
          onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onClickCapture={eat} onFocus={wake}>
          {/* Nút "Tạo" chỉ có khi bàn phím mở (che mất "Tạo lịch"). Viền 12 quanh nút không tính là bấm ra nền */}
          <div className="qc-near" inert={!typing}>
            <button type="button" className="qc-go tap tap-light" aria-label="Tạo lịch" aria-busy={busy || finding} onPointerDown={e => e.preventDefault()} {...button}>
              {busy || finding ? <SpinnerGap size={22} className="icon-spin" /> : 'Tạo'}
            </button>
          </div>
          <div className="qc-grip"><span /></div>
          <div className="qc-main" ref={bodyRef}>
          <div className="qc-body">
            <TitleField inputRef={nameRef} text={title.text} keep={title.keep} pills={pills} off={title.off} past={past}
              onChange={onTitle} onToggle={typing ? toggle : undefined} onEnter={() => noteRef.current?.focus()}
              examples={open && !picker} movedAt={movedAt} moving={() => !!(stop.current || drag.current)} />
            <NoteField inputRef={noteRef} value={note} onChange={setNote} />
          </div>
            <div className="qc-rows" inert={typing}>
                {rows.map(r => (
                  <button key={r.key} type="button" className={`qc-row tap${r.set ? ' set' : ''}${r.past ? ' past' : ''}`} onClick={() => openPicker(r.key)}>
                    <r.icon size={20} /><span>{r.text}</span>
                  </button>
                ))}
            </div>
          </div>
          <div className="qc-act" inert={typing}>
            <button type="button" className="qc-btn tap tap-light" {...button}>{busy ? 'Đang tạo...' : finding ? 'Đang tìm khách...' : 'Tạo lịch'}</button>
          </div>
          <div className="qc-keys" inert={!typing}>
            {rows.map(r => (
              <button key={r.key} type="button" className={`tap${r.set ? ' set' : ''}${r.past ? ' past' : ''}`} aria-label={r.label}
                onPointerDown={e => e.preventDefault()} onClick={() => openPicker(r.key)}><r.icon size={20} /></button>
            ))}
          </div>
        </div>
      </div>
      {parked.current.el}
      <EditSheet open={ask.open} onClose={() => { setAsk(a => ({ ...a, open: false })); setHeld(null); }} icon={<Warning size={24} color="#E6A02A" />}
        title={ask.kind === 'phone' ? (ask.why === 'crowd' ? `Có nhiều khách có số ${ask.digits}` : ask.why === 'other' ? 'Có phải khách này không?' : `Khách nào có số ${ask.digits}?`) : ask.kind === 'lost' ? `Chưa tìm được khách có số ${ask.digits}` : ask.kind === 'number' ? `"${ask.word}" là gì?` : ask.kind === 'day' ? 'Đặt cho ngày nào?' : ask.kind === 'time' ? 'Đặt lúc mấy giờ?' : ask.kind === 'many' ? `Mỗi lần lưu tối đa ${MAX_GUESTS} khách` : ask.kind === 'dup' ? 'Khách thứ hai ai làm?' : ask.kind === 'stray' ? `"${ask.word}" là gì?` : ask.kind === 'team' ? `${ask.picked} khách?` : ask.kind === 'unclear' ? `"${ask.word}" là ${ask.team ? 'ai' : 'gì'}?` : ask.kind === 'either' ? 'Mấy khách?' : ask.kind === 'service' ? 'Dịch vụ nào?' : ask.kind === 'crowd' ? `${ask.picked} khách hay ${ask.said} khách?` : !ask.date ? '' : ask.was ? `Đặt cho ${dateLabel(ask.date).split(',')[0]}, ${dmy(ask.date)}?` : 'Ngày này đã qua'}
        subtitle={ask.kind === 'phone' ? (ask.why === 'crowd' ? 'Gõ thêm số cho rõ, hoặc chọn ở dòng Khách.' : ask.why === 'other' ? `Số ${ask.digits} khớp, nhưng bạn gõ tên "${ask.name}".` : ask.more ? 'Còn khách khác nữa. Gõ thêm số cho rõ, hoặc chọn ở dòng Khách.' : ask.name ? `Bạn gõ tên "${ask.name}".` : null) : ask.kind === 'lost' ? 'Mạng chậm hoặc mất mạng.' : ask.kind === 'number' ? 'Có thể hiểu theo nhiều cách.' : ask.kind === 'time' ? (ask.times.length > 1 ? 'Dòng bạn gõ có thể hiểu là nhiều giờ khác nhau.' : `Chưa hiểu "${ask.word}".`) : ask.kind === 'day' && ask.typed ? (ask.days.length > 1 ? 'Bạn gõ nhiều ngày khác nhau.' : `Chưa hiểu "${ask.word}".`) : ask.kind === 'day' ? `Bạn gõ "${ask.word}" mà chưa gõ ngày.` : ask.kind === 'many' ? `Bạn đang đặt cho ${ask.picked} khách. Chia thành hai lịch nhé.` : ask.kind === 'dup' ? `Bạn gõ "${ask.word}" hai lần. Một người không làm hai khách cùng lúc.` : ask.kind === 'stray' ? 'Không có nhân viên hay dịch vụ nào tên như vậy.' : ask.kind === 'team' ? `Bạn gõ ${ask.picked} nhân viên (${ask.names}) ${ask.said ? `nhưng ${ask.said} khách` : 'mà chưa gõ số khách'}. Mỗi khách một nhân viên.` : ask.kind === 'unclear' ? (ask.team ? '"Chi" có thể là nhân viên Chi, hay là "chị".' : 'Chữ này đứng ngay sau tên khách.') : ask.kind === 'either' ? `Bạn gõ ${ask.options.join(' hay ')} khách.` : ask.kind === 'service' ? `"${ask.word}" là mã chung của ${ask.options.length} dịch vụ.` : ask.kind === 'crowd' ? `Bạn gõ ${ask.said} khách nhưng có dịch vụ cho ${ask.picked} khách.` : !ask.date ? null : ask.was ? `Ngày ${dmy(ask.was)} đã qua.` : `Bạn đã gõ ${dmy(ask.date)}.`}
        actions={ask.kind === 'phone' ? [...(ask.why === 'crowd' ? [{ key: 'back', label: 'Sửa lại', primary: true }] : []), ...ask.people.map(c => ({ key: String(c.id), label: <span>{c.name} <span className="pm-opt">· <PhoneMark phone={c.phone} digits={ask.digits} /></span></span> })), { key: 'new', label: 'Khách mới' }]
          : ask.kind === 'lost' ? [{ key: 'again', label: 'Tìm lại', primary: true }, { key: 'new', label: 'Lưu là khách mới' }]
          : ask.kind === 'number' ? [{ key: 'phone', label: 'Số điện thoại' }, ...ask.times.map(t => ({ key: `time|${t}`, label: `Giờ, ${hm12(t)}` })), ...ask.dates.map(d => ({ key: `date|${d}`, label: `Ngày, ${dateLabel(d)}` })), { key: 'note', label: 'Ghi chú' }] : ask.kind === 'day' ? [...ask.days.map(d => ({ key: d, label: dayName(d) })), { key: 'pick', label: 'Chọn ngày khác' }] : ask.kind === 'time' ? [...ask.times.map(t => ({ key: t, label: hm12(t) })), { key: 'pick', label: 'Chọn giờ khác' }] : ask.kind === 'many' ? [{ key: 'back', label: 'Sửa lại', primary: true }] : ask.kind === 'dup' ? [...ask.others.map(id => ({ key: id, label: staffName(id) })), { key: 'none', label: 'Nhân viên trống' }] : ask.kind === 'stray' ? [{ key: 'name', label: 'Tên khách' }, { key: 'note', label: 'Ghi chú' }] : ask.kind === 'team' ? [{ key: 'team', label: `Đúng, ${ask.picked} khách`, primary: true }, { key: 'back', label: 'Sửa lại' }] : ask.kind === 'unclear' && ask.team ? [{ key: 'both', label: `${COUNT[ask.team.length] || ask.team.length} người: ${ask.team.map(staffName).join(', ')}` }, { key: 'staff', label: `${COUNT[ask.alt.length] || ask.alt.length} người: ${ask.alt.map(id => (ask.titled.includes(id) ? `chị ${staffName(id)}` : staffName(id))).join(', ')}` }] : ask.kind === 'unclear' ? [...ask.options.map(k => (k === 'date' ? { key: k, label: ask.day === addDay(today, 1) ? 'Ngày mai' : 'Ngày mốt' } : { key: k, label: `Nhân viên ${employees.find(e => e.id === ask.staffId)?.name}` })), { key: 'name', label: 'Tên khách' }] : ask.kind === 'either' ? ask.options.map(n => ({ key: String(n), label: `${n} khách` })) : ask.kind === 'service' ? ask.options.map(id => ({ key: id, label: byId(id)?.name })) : ask.kind === 'crowd'
          ? [{ key: 'more', label: `${ask.picked} khách`, primary: true }, ask.same ? { key: 'less', label: `${ask.said} khách` } : { key: 'back', label: 'Sửa lại' }]
          : !ask.date ? [] : [...(ask.was ? [{ key: 'yes', label: `Đúng, năm ${ask.date.slice(0, 4)}`, primary: true }] : []), { key: 'other', label: 'Chọn ngày khác', primary: !ask.was }]}
        onAction={(key) => {
          if (performance.now() - askedAt.current < 400) return;
          setAsk(a => ({ ...a, open: false }));
          if (key === 'back') setHeld(null); // "Sửa lại": không giữ giờ lúc bấm nữa
          if (ask.kind === 'day' || ask.kind === 'time') setWhen(ask.kind, key);
          else if (ask.kind === 'dup') setDup(key);
          else if (ask.kind === 'stray' || ask.kind === 'number') setStray(key);
          else if (key === 'again') submit();
          else if (ask.kind === 'phone' || ask.kind === 'lost') { if (key !== 'back') setPhone(key); }
          else if (key === 'team') setTeam();
          else if (ask.kind === 'unclear') setUnclear(key);
          else if (ask.kind === 'either') setEither(Number(key));
          else if (ask.kind === 'service') setService(key);
          else if (key === 'yes') { setAgreed(ask.date); submit({ dateOk: true }); }
          else if (key === 'more') setPeople(ask.picked);
          else if (key === 'less') setPeople(ask.said);
          else if (key === 'other') openPicker('date');
        }} />
    </>
  );
}
