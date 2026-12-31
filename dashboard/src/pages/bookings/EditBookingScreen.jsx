import { noteToSend } from './noteEdit';
import { forgetTry, seenValues } from './resend';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  CaretLeft, CaretDown, PersonSimpleRun, CalendarDots, NoteBlank, Check,
  Warning, Users
} from '@phosphor-icons/react';
import { ActionsChevron, AddPlus, OpenCaret, StaffStar } from './figmaIcons';
import { getInitial } from '../../utils/format';
import { installTapRipple } from '../../components/motion/tapRipple';
import { usePhoneTopColor } from '../../hooks/usePhoneTopColor';
import { useKeyboardView } from '../../hooks/useKeyboardView';
import { TOP_LEVEL } from '../../utils/phoneTopColor';
import Collapse from '../../components/motion/Collapse';
import Roll from '../../components/motion/Roll';
import Sweep from '../../components/motion/Sweep';
import { calm } from '../../components/motion/sweepMotion';
import ServiceListEditor from './ServiceListEditor';
import ServicePickerSheet from './ServicePickerSheet';
import StaffPickerScreen from './StaffPickerScreen';
import TimePickerScreen from './TimePickerScreen';
import CustomerPickerScreen from './CustomerPickerScreen';
import CreateCustomerScreen from './CreateCustomerScreen';
import { carryName, searchStart } from './customerForm';
import { choose, isWalkIn, manyText, newGuest, newPhone, offersNew, phoneInName, phoneParts } from './phoneMatch';
import { guestRow } from '../home/quickSheet';
import PhoneChoices from './PhoneChoices';
import { answerAsk, applyCodes, extraText, openGuests, readCodes, savedWords, withCodes } from './nameCodes';
import { moveOff } from '../home/quickTitle';
import TitleField from '../home/TitleField';
import { useKeepIds } from '../../hooks/useKeepIds';
import { useSweep } from '../../hooks/useSweep';
import { fadeOut, leaving, runName, snapName } from './nameMorph';
import { useNameCaret } from './nameCaret';
import PhoneMark from '../../components/PhoneMark';
import { dropHeldUndo, phoneToast } from '../../components/phoneToast';
import { usePhoneMatch } from '../../hooks/usePhoneMatch';
import { GroupSections } from './GroupGuests';
import { leftParts, partActions, partLabel, partsText, placeParts, readingOf, sameLine } from './groupParts';
import { customerLineTap, groupAction, groupStatus, groupGuests, groupTotal, shareActions, shareOf } from './groupView';
import EditSheet, { SheetLine } from './EditSheet';
import { useBackClose } from '../../hooks/useBackClose';
import { LEVEL } from '../../utils/backLayers';
import { applyPicks, initialServiceIds, resetToPlaceholder, serviceLookup, summarize } from './serviceList';
import { SLIDE_MS, openWork } from './openWork';
import { PAY_LOCK_MS, createPayLock } from './payLock';
import { bottomAction } from './serviceEnd';
import { useServiceEnded } from '../../hooks/useServiceEnded';
import {
  STATUS_OPTIONS, busyStaffSheet, conflictSheet, contactName, dateLabel, guestLine, hm12, primaryAction,
  screenStatus, staffAvailability, statusChange, statusMeta
} from './editBooking';
import heroBooked from '../../assets/edit-booking/hero-booked.webp';
import heroCancelled from '../../assets/edit-booking/hero-cancelled.webp';
import heroArrived from '../../assets/edit-booking/hero-arrived.webp';
import heroCompleted from '../../assets/edit-booking/hero-completed.webp';
import heroGroup from '../../assets/edit-booking/hero-group.webp';
import '../../styles/edit-booking.css';

// Hình đầu trang theo trạng thái: bản dựng sẵn từ Figma (shader "Hatching" cần WebGPU, điện thoại chưa chạy được)
const HERO = { booked: heroBooked, cancelled: heroCancelled, arrived: heroArrived, completed: heroCompleted };
const hhmm = t => String(t || '').slice(0, 5);
const toMinutes = t => { const [h, m] = hhmm(t).split(':').map(Number); return (h || 0) * 60 + (m || 0); };
const toHHMM = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

// Màn "Chỉnh lịch" trên điện thoại (Figma Edit Booking 58731:840). Desktop vẫn dùng BookingDetailModal.
// Không có nút Lưu: mỗi lần chọn xong (giờ, nhân viên, dịch vụ, kéo đổi thứ tự) là tự lưu, kèm thông báo có "Hoàn tác".
// Trạng thái đổi qua viên thuốc trên hình hoặc nút dưới cùng. Mọi việc lưu đi qua onSave / onStatus
// (Bookings.jsx) với các khay hỏi (nhóm, vướng mắc) ở đây.
const wait = ms => new Promise(go => setTimeout(go, ms));
const two = n => String(n).padStart(2, '0');
const rightNow = () => { const d = new Date(); return { today: `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`, now: d.getHours() * 60 + d.getMinutes() }; };
const customerOf = b => (b.customers && !isWalkIn(b.customers.name) ? b.customers : null);
const LEAVE_WAIT = 1500; // bấm quay lại khi còn đang tìm khách theo số: đợi nhiều nhất chừng này

export default function EditBookingScreen({
  booking, edit: editing, members, services, lookup, employees, schedules, dayBookings, loadedDate,
  isModified, busy, onEditChange, onDateTime, onServiceIds, onSave, onStatus, onClose, loadDay, onRefreshDay, onRefreshServices,
  group = false, onOpenGuest, onOpenGroup, onAddGuest, intent = null, onIntentUsed, onAutoSave = async () => true, onLookAgain = async b => b, searchCustomers, saveCustomer,
  onGuestServices = async () => true,
  onGuestStaff = async () => true,
  onGuestCodes = async () => true,
  onLeaveGroup = async () => true,
  hoursOf = () => null, onLineSaved
}) {
  const name = booking.temporary_name || booking.customers?.name || 'Khách';
  // Tên / khách đặt sửa ở đâu: Lịch nhóm → khách đầu (khách đặt) cho cả nhóm; Chỉnh lịch → lịch này
  const listed = useMemo(() => (group ? groupGuests(members, services) : []), [group, members, services]);
  const contact = contactName(members) || name;
  const contactBooking = group ? (listed[0]?.booking || booking) : booking;
  const shownName = group ? (listed[0]?.name || contact) : name;
  // Khách nhận mã gõ ở Lịch nhóm. Đang có câu hỏi về dòng vừa Enter (atEnter): giữ đúng các khách lúc Enter, để tên trên nút, phần hiện trước và lần lưu là cùng một người
  const [atEnter, setAtEnter] = useState(null);
  const open = useMemo(() => atEnter || (group ? openGuests(members) : []), [atEnter, group, members]);
  // Gõ tắt ngay trên dòng tên ("Chị Huỳnh 0361 yvn yvv", nameCodes.js), Chỉnh lịch và Lịch nhóm như nhau
  const [nameDraft, setNameDraft] = useState(null); // tên đang gõ (null = không sửa)
  const [said, setSaid] = useState(null); // { draft, text } đang lưu dòng có sửa cả tên: ô vẫn hiện chữ vừa gõ (text), còn draft là chữ sẽ lưu, mang tên cũ
  const saying = said && said.draft === nameDraft ? said.text : null;
  const [nameBase, setNameBase] = useState(null); // chữ không đọc như gõ tắt: null = tên đang lưu; '' = đã xóa hết rồi gõ lại
  const [nameOff, setNameOff] = useState([]); // chữ sáng đã bấm để tắt, và câu đã trả lời
  const [caret, setCaret] = useState(undefined);
  const [lineBusy, setLineBusy] = useState(false); // dòng có mã đang lưu, kể cả lúc còn tìm khách theo số
  const [sending, setSending] = useState(null); // mã vừa rời dòng, đang lưu: các dòng dưới giữ nguyên
  const sweep = useSweep(); // màu chạy qua các dòng vừa được điền (Sweep.jsx)
  const hushed = useRef(false); // có câu hỏi hiện lên lúc đang lưu: màu dừng, trả lời xong mà lưu được thì mới chạy
  const readLine = (text, opts) => {
    const day = editing.booking_date, h = hoursOf(day) || {};
    return readCodes({ text, saved: shownName, linked: !!customerOf(contactBooking), base: nameBase ?? shownName, guests: open.length || undefined, services, staff: employees, off: nameOff, ...rightNow(), viewDate: day, open: h.open, close: h.close, ...opts });
  };
  // Dòng Lịch nhóm lưu chưa hết đã trở về ô (groupParts.js): { text, reading, jobs: phần còn lại, ids: khách lúc Enter, miss, bound, some: đã có khách lưu }.
  // Còn đúng dòng đó thì mỗi phần theo khách của nó; nhóm không đổi khách thì gửi lại như thường
  const [owed, setOwed] = useState(null);
  const idsOf = list => list.map(b => b.id).join();
  const mem = owed && nameDraft !== null && sameLine(nameDraft, owed.text) && (owed.miss || owed.bound || idsOf(open) !== owed.ids) && readingOf(readLine(nameDraft)) === owed.reading ? owed : null;
  const codesNow = useMemo(() => (nameDraft === null ? null : readLine(nameDraft, { caret })),
    [nameDraft, nameBase, shownName, contactBooking.customers, open.length, nameOff, caret, services, employees, editing.booking_date]); // eslint-disable-line react-hooks/exhaustive-deps
  // Các dòng dưới nói luôn điều sắp lưu: phần đang sửa cộng mã đã gõ xong
  const edit = useMemo(() => [sending, codesNow].reduce((e, codes) => (codes ? applyCodes(e, group ? { ids: [], time: open.length ? codes.time : null } : codes, { lookup, staff: employees }) : e), editing), [editing, sending, codesNow, lookup, employees, group, open.length]);
  // Lịch nhóm: mỗi khách với phần mã của mình, hiện trước như các dòng của Chỉnh lịch
  const guestName = b => listed.find(g => g.id === b.id)?.name || 'Khách';
  const jobsOf = codes => open.map((b, i) => ({ id: b.id, name: guestName(b), codes: { time: codes.time, ...codes.each[i] } }));
  const guests = useMemo(() => {
    // Đang lưu thì theo đúng các khách lúc Enter (jobs): máy khác vừa thêm khách, hay có khách vừa xong, thì không chia lại
    const jobs = [sending, mem || codesNow].filter(c => c?.jobs || c?.each).flatMap(c => c.jobs || jobsOf(c));
    return jobs.length ? groupGuests(jobs.reduce((list, j) => list.map(b => (b.id === j.id && openGuests([b]).length ? withCodes(b, j.codes, { services, staff: employees }) : b)), members), services) : listed;
  }, [listed, sending, codesNow, mem, members, services, employees, open]); // eslint-disable-line react-hooks/exhaustive-deps
  const guestsShown = useRef(guests);
  guestsShown.current = guests;
  const editNow = useRef(edit);
  editNow.current = edit;
  // Mở kèm một việc (intent, từ khay thao tác nhanh hoặc "Lịch chưa sắp xếp"): màn chọn mở sẵn ngay từ đầu và trượt vào
  // cùng màn này, nên người dùng thấy thẳng màn chọn, không thấy Chỉnh lịch lướt qua trước (#53)
  const [picker, setPicker] = useState({ open: intent === 'service' || intent === 'service+staff', focusId: null });
  const [guestPicker, setGuestPicker] = useState({ open: false, member: null, focusId: null }); // Lịch nhóm: dịch vụ của một khách
  const [guestStaff, setGuestStaff] = useState({ open: false, member: null }); // Lịch nhóm: nhân viên của một khách
  const [staffPicker, setStaffPicker] = useState(intent === 'staff'); // 'confirm' = hỏi tiếp sau khi chọn dịch vụ (service+staff)
  const staffNextRef = useRef(intent === 'service+staff'); // chọn dịch vụ xong thì hỏi luôn nhân viên, lưu một lần
  const [timePicker, setTimePicker] = useState(intent === 'time');
  const [custPicker, setCustPicker] = useState(false);
  const [newCust, setNewCust] = useState({ open: false, query: '' }); // C1, mở đè lên màn chọn khách, hoặc từ "+ Khách mới" dưới dòng khách
  const [sheet, setSheet] = useState(null); // { type, data, closing }
  const answerRef = useRef(null); // resolve của khay đang mở
  const wantTimeRef = useRef(false); // bấm "Chọn giờ khác" trong khay vướng mắc
  const [pick, setPick] = useState(null); // lựa chọn đang chọn trong khay (trạng thái / nhân viên)
  const [staffOpen, setStaffOpen] = useState(true);
  const [noteFocus, setNoteFocus] = useState(false);
  const noteRef = useRef(null);
  const staffBodyId = useId();
  // Tự lưu: đánh dấu sau mỗi lần chọn, lưu ở lần vẽ kế tiếp (khi các ô sửa đã cập nhật)
  const pendingRef = useRef(false);
  const [saveTick, setSaveTick] = useState(0);
  const markSave = () => { pendingRef.current = true; setSaveTick(t => t + 1); };

  const heroRef = useRef(null);
  usePhoneTopColor(true, heroRef, TOP_LEVEL.edit);

  // Gõ tên / ghi chú: nút dưới cùng nằm sau bàn phím, ô đang gõ cuộn lên trên bàn phím
  const frameRef = useRef(null);
  const scrollRef = useRef(null);
  useKeyboardView(true, frameRef, scrollRef);

  useEffect(() => { installTapRipple(); }, []);

  // Thanh dưới cùng: cuộn xuống thì ẩn; cuộn lên, hoặc dừng cuộn quá 3.5s, thì hiện lại
  const [barAway, setBarAway] = useState(false);
  const lastYRef = useRef(0);
  const idleRef = useRef(null);
  const onScroll = (e) => {
    const y = e.currentTarget.scrollTop;
    const dy = y - lastYRef.current;
    lastYRef.current = y;
    // Màn tự cuộn khi đang gõ: thanh đứng yên sau bàn phím, để đóng bàn phím là thấy lại ngay
    if (e.currentTarget.contains(document.activeElement) && document.activeElement.matches('textarea')) { setBarAway(false); return; }
    if (dy > 2 && y > 8) setBarAway(true);
    else if (dy < -2) setBarAway(false);
    clearTimeout(idleRef.current);
    idleRef.current = setTimeout(() => setBarAway(false), 3500);
  };
  useEffect(() => () => clearTimeout(idleRef.current), []);

  const status = group ? groupStatus(booking, members) : screenStatus(booking.status);
  const meta = statusMeta(status);
  const isGroup = members.length > 1;
  const ids = edit.service_ids || [];
  const total = summarize(ids, lookup).price;
  // Lịch nhóm (Figma G1): mỗi khách một khối; sửa ngày giờ / ghi chú / trạng thái áp cho cả nhóm
  // Đã tới: "Đóng" tới khi hết giờ dịch vụ (cả nhóm: tới khi người cuối cùng xong), rồi mới "Thanh toán" (chủ chốt 27/12)
  // Giờ xong lấy theo danh sách trong ngày: máy khác vừa đổi dịch vụ / giờ thì nút theo luôn
  const live = dayBookings?.find(b => b.id === booking.id && b.status === booking.status) || booking;
  const ended = useServiceEnded(group ? members : [live]);
  const action = bottomAction(group ? groupAction(status, groupTotal(guests)) : primaryAction(status, total), ended);
  const pickerQuery = searchStart({ shownName, savedName: customerOf(contactBooking)?.name });
  const employee = employees.find(e => e.id === edit.employee_id) || (edit.employee_id && booking.employees?.id === edit.employee_id ? booking.employees : null);
  const employeeName = id => employees.find(e => e.id === id)?.name || (booking.employees?.id === id ? booking.employees.name : '');

  // Nhân viên rảnh chỉ tính được cho ngày đang tải trên lịch
  const staffRows = useMemo(() => (
    edit.booking_date === loadedDate
      ? staffAvailability({ employees, schedules, bookings: dayBookings, bookingId: booking.id, start: edit.start_time, end: edit.end_time })
      : employees.map(e => ({ id: e.id, name: e.name, free: true, label: '' }))
  ), [employees, schedules, dayBookings, booking.id, edit.start_time, edit.end_time, edit.booking_date, loadedDate]);
  // Lịch nhóm: người rảnh theo giờ của riêng khách đang chọn nhân viên
  const gm = guestStaff.member;
  const guestStaffRows = useMemo(() => (
    gm && gm.booking_date === loadedDate
      ? staffAvailability({ employees, schedules, bookings: dayBookings, bookingId: gm.id, start: gm.start_time, end: gm.end_time })
      : employees.map(e => ({ id: e.id, name: e.name, free: true, label: '' }))
  ), [gm, employees, schedules, dayBookings, loadedDate]);

  // --- Khay hỏi: trả Promise, đóng khay = null ---
  // Màn đã rời đi (quay lại, xoay ngang) thì không còn chỗ để hỏi: trả lời "không", để việc đang lưu kết thúc chứ không treo
  const ask = (type, data = {}, initialPick = null) => new Promise(resolve => {
    if (!mounted.current) { resolve(null); return; }
    hushed.current = true;
    sweep.stop();
    answerRef.current?.(null);
    answerRef.current = resolve;
    setPick(initialPick);
    setSheet({ type, data, closing: false });
  });
  // Đóng khay nhưng giữ nội dung tới khi trượt xuống xong
  const answer = (value) => {
    const resolve = answerRef.current;
    answerRef.current = null;
    setSheet(s => (s ? { ...s, closing: true } : s));
    resolve?.(value);
  };

  const askers = {
    // Tự lưu không hỏi phạm vi (docs/booking-rules.md): Lịch nhóm = cả nhóm, lịch một khách = chỉ khách này. Hủy vẫn hỏi.
    scope: (groupSize, kind = 'save') => (group ? Promise.resolve('group')
      : kind === 'save' ? Promise.resolve('booking') : ask('group', { groupSize, kind })),
    conflict: async (conflicts, payload, opts = {}) => {
      const r = await ask('conflict', {
        ...conflictSheet(conflicts, { name: shownName, start: hhmm(editNow.current.start_time), end: hhmm(editNow.current.end_time), ...opts.guest, ...opts.times }),
        canPickStaff: opts.canPickStaff !== false, checkIn: !!opts.times
      });
      if (r === 'pick_time') { wantTimeRef.current = true; opts.onTime?.(); return null; }
      return r;
    }
  };

  // Sau khi bấm "Chọn giờ khác" → mở khay đổi ngày giờ
  const afterPrompts = () => {
    if (!wantTimeRef.current) return;
    wantTimeRef.current = false;
    openDateSheet();
  };

  // Lưu các thay đổi đang sửa. Trả true khi đã lưu (hoặc không có gì để lưu).
  const saveEdits = async () => {
    if (!isModified) return true;
    const ok = await onSave(askers);
    afterPrompts();
    return ok === true;
  };

  useEffect(() => {
    if (!pendingRef.current || busy) return;
    pendingRef.current = false;
    if (isModified) saveEdits();
  }, [saveTick, busy]); // eslint-disable-line react-hooks/exhaustive-deps

  // Rời màn này (quay lại, hoặc mở lịch một khách trong nhóm). Thay đổi đã tự lưu; còn sót thì lưu nốt rồi mới đi.
  const leave = async (then) => {
    if (busy && !sentName.current?.placed) return; // mã trên dòng tên đang lưu: đợi nó rồi đi, không bắt bấm lần nữa
    const naming = commitName(); // chữ lưu chưa được lần trước (lỗi mạng) → gửi lại trước khi rời màn
    if (sheetOpen && sheet.type === 'swap') return; // đang hỏi đổi khách
    const line = sentName.current, placing = line?.placed;
    if (placing && !(await placing)) return; // còn câu phải trả lời, hoặc chưa lưu được: ở lại màn này
    if (line?.again) { await line.job; if (sentName.current?.placed && !(await sentName.current.placed)) return; } // gõ thêm một dòng trong lúc dòng trước còn đang lưu
    if (linked && typedPhone) {
      const before = swaps.current;
      const slow = await Promise.race([naming, new Promise(go => setTimeout(() => go('slow'), LEAVE_WAIT))]) === 'slow';
      if (swaps.current !== before) return; // vừa hỏi đổi khách: ở lại màn này
      if (slow) { lookTurn.current++; tellKept(`Chưa tìm xong khách có số ${typedPhone.digits}`); } // không đợi nữa, và không đổi gì sau khi đã rời màn
    }
    commitNote();
    if (placing || !isModified || await saveEdits()) then();
  };
  const goBack = () => leave(onClose);
  useBackClose(true, goBack, LEVEL.edit);
  const openGuest = (member, intentKey) => leave(() => onOpenGuest?.(member, intentKey));

  // ready: màn đã trượt vào xong; việc gửi ngay lúc mở thì đợi tới đó mới hiện kết quả hoặc câu hỏi
  const changeStatus = async (to, ready) => {
    if (busy || !to || statusChange(status, to).kind === 'none') return;
    // Đã đóng câu hỏi ("tbc" là dịch vụ nào?): chữ còn trong ô, chưa lưu gì mà nút đã tính cả mã đó → hỏi lại, không thanh toán hay check-in thiếu dịch vụ
    if (codesNow && !sentName.current && (codesNow.lit.length || codesNow.hold)) { commitName(); return; }
    if (sentName.current?.placed) return; // bấm nút khi mã trên dòng tên vừa bắt đầu lưu: tổng tiền và chính nút này sắp đổi, không thanh toán theo số cũ
    if (!(await saveEdits())) return;
    await onStatus(to, ready ? { ...askers, ready } : askers);
    afterPrompts();
  };

  const openStatusSheet = async () => {
    if (busy || lineBusy) return;
    const to = await ask('status', {}, status);
    if (to) changeStatus(to);
  };

  // Mở màn Chọn nhân viên (Figma S2)
  const openStaffSheet = () => { if (!busy) setStaffPicker(true); };
  const closeStaffPicker = (chosen) => {
    setStaffPicker(false);
    const changed = chosen !== undefined && chosen !== (edit.employee_id || '');
    if (changed) onEditChange({ employee_id: chosen, employee_search: employeeName(chosen) });
    // Dịch vụ vừa chọn ở bước trước (service+staff) còn chờ lưu → đóng không chọn nhân viên vẫn lưu dịch vụ
    if (changed || isModified) markSave();
  };

  // Màn Chọn ngày và giờ (Figma S5)
  const duration = summarize(ids, lookup).minutes || (toMinutes(edit.end_time) - toMinutes(edit.start_time));
  const openDateSheet = () => { if (!busy) setTimePicker(true); };
  const closeTimePicker = (res) => {
    setTimePicker(false);
    if (!res) return;
    let changed = false;
    if (res.date !== edit.booking_date || res.start !== hhmm(edit.start_time)) { onDateTime(res.date, res.start); changed = true; }
    if (!group && res.employee_id !== undefined && res.employee_id !== (edit.employee_id || '')) {
      onEditChange({ employee_id: res.employee_id, employee_search: employeeName(res.employee_id) });
      changed = true;
    }
    if (changed) markSave();
  };
  // Giờ có chấm vàng: nhân viên đang chọn không rảnh → khay D6 (đổi sang người rảnh hoặc vẫn giữ)
  const askBusyStaff = ({ date, start, employeeId, data }) => {
    const end = toHHMM(toMinutes(start) + duration);
    const d = busyStaffSheet({ employees, schedules: data.schedules, bookings: data.bookings, bookingId: booking.id, employeeId, start, end });
    return ask('conflict', d).then(r => (r && typeof r === 'object' ? r : null));
  };

  const toggleStaff = () => setStaffOpen(o => !o);

  // Tên khách: sửa tại chỗ, rời ô (hoặc Enter) thì tự lưu kèm thông báo. Bỏ trống → trả lại tên cũ.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; answerRef.current?.(null); answerRef.current = null; };
  }, []);
  const nameTry = useRef({}); // lần lưu chưa thành của ô này: giá trị lúc bắt đầu gõ (resend.js)
  const noteTry = useRef({});
  // Bắt đầu gõ: nhớ giá trị đang hiện (cả nhóm: của mọi khách), để tải lại giữa chừng không làm quên là chữ này thay bản nào
  const startTry = (ref, kind) => {
    forgetTry(ref.current);
    ref.current.start = seenValues(group ? members : [kind === 'contact' ? contactBooking : booking], kind);
  };
  const draftNow = useRef(null);
  const drawn = useRef(null);
  if (drawn.current !== nameDraft) { drawn.current = nameDraft; draftNow.current = nameDraft; } // chỉ nhận chữ mới vẽ: lần vẽ chen ngang còn cầm chữ cũ không được đè chữ vừa đổi
  const sentName = useRef(null); // { draft, job } tên đang gửi: rời ô hai lần liền thì chỉ gửi một
  const saidNow = useRef(null);
  const sayAs = (x) => { saidNow.current = x; setSaid(x); };
  const seenAs = draft => (saidNow.current?.draft === draft ? saidNow.current.text : draft); // chữ đang thấy trong ô
  const done = draft => setNameDraft(now => (now === draft ? null : now)); // đã gõ tiếp → giữ chữ trong ô
  const saveName = async (draft, digits = false, line = undefined) => {
    const ok = await onAutoSave({ name: draft, digits }, contactNow.current, {
      kept: () => mounted.current && draftNow.current !== null, now: () => draftNow.current, attempt: nameTry.current
    }, line);
    if (ok === 'other_customer') setNameDraft(null); // lịch đã gắn khách khác: chữ đang gõ không còn là tên của khách này
    else if (ok) done(draft); // lưu lỗi → giữ chữ trong ô
    return ok === true;
  };

  // Vài số điện thoại gõ kèm tên → khách đã lưu có số đó, cùng luật với "Lịch mới" (phoneMatch.js, docs/booking-rules.md).
  // Số đã có sẵn trong tên đang lưu thì đã trả lời rồi, không tìm lại
  const digitsOf = text => newPhone(text, shownName);
  const linked = customerOf(contactBooking);
  const contactNow = useRef(null); // lịch đang giữ khách, mới nhất: trong lúc tìm, máy khác có thể đã gắn khách
  contactNow.current = contactBooking;
  const [finding, setFinding] = useState(null); // dòng có mã đang lưu: { rest, name }, name = tên đã dùng để tìm khách (chữ trong ô lúc này là tên đang lưu)
  const ownPhone = codesNow?.phone;
  const typedPhone = nameDraft === null ? null : !codesNow ? digitsOf(nameDraft) : ownPhone && finding?.rest === nameDraft ? { ...ownPhone, name: finding.name } : ownPhone; // mã không phải là tên khách
  const { found, look } = usePhoneMatch(typedPhone);
  const [choices, setChoices] = useState(null); // danh sách khách còn lại dưới dòng khách sau khi rời ô: { digits, rows, say, again }
  const offered = useRef(new Set()); // số đã tự chọn: "Hoàn tác" rồi gõ lại thì hỏi, không tự chọn nữa
  const refused = useRef(new Set()); // số đã trả lời "Khách mới"
  const chosen = useRef(null); // { digits, customer } vừa bấm trong danh sách mà dòng còn mã chưa lưu: lưu cả dòng, rồi gắn đúng khách đó
  const decide = (typed, list) => {
    const owned = customerOf(contactNow.current);
    if (chosen.current?.digits === typed.digits) return { kind: 'pick', customer: chosen.current.customer };
    if (!owned && refused.current.has(typed.digits)) return { kind: 'none' };
    const c = choose(typed, list);
    if (c.kind !== 'pick' || owned || !offered.current.has(typed.digits)) return c;
    return { kind: 'ask', rows: [c.customer], count: 1 };
  };
  const linking = useRef(null); // khách đang được gắn: vẽ lại giữa chừng thì không hỏi lại số vừa tự chọn
  const hit = !typedPhone || !found || linked ? null : linking.current?.digits === typedPhone.digits ? { kind: 'pick', customer: linking.current.customer } : decide(typedPhone, found);
  const picked = hit?.kind === 'pick' ? hit.customer : null;
  // Có danh sách dưới dòng khách không: cần hỏi là ai, hoặc số mới tinh của lịch chưa có khách (chỉ một dòng "+ Khách mới")
  const offers = (c, typed) => c.kind === 'ask' || (offersNew(c, typed.digits) && !refused.current.has(typed.digits) && !customerOf(contactNow.current));
  const offerOf = (c, typed) => ({ rows: [], ...c, typed, digits: typed.digits, say: c.why === 'crowd' ? 'Có nhiều khách. Gõ thêm số cho rõ.' : null });
  const offering = hit && offers(hit, typedPhone) ? offerOf(hit, typedPhone) : null;
  const asked = hit?.kind === 'ask' ? offering : null;
  const offer = nameDraft === null ? choices : offering;
  // Chuyển động khi gắn khách theo số (nameMorph.js, useSweep)
  const [landed, setMarked] = useState(null); // giảm chuyển động: mấy số vừa khớp chỉ sáng nền một lúc trong dòng khách
  const setLanded = ({ digits, id }) => { if (!sweep.light([{ key: 'customer', value: id, digits }])) setMarked({ digits }); }; // khách vừa được gắn
  const morph = useRef(null);
  useLayoutEffect(() => {
    const snap = morph.current;
    if (!snap || nameDraft !== null || saying !== null) return undefined;
    morph.current = null;
    return runName(nameRef.current, shownName, snap);
  }, [nameDraft, shownName, said]);
  useEffect(() => {
    if (!landed) return undefined;
    const t = setTimeout(() => setMarked(null), 3300);
    return () => clearTimeout(t);
  }, [landed]);
  // Lịch đã gắn khách mà số vừa gõ không dùng được: nói rõ là chưa đổi gì. Chữ đã gõ ở lại trong ô để sửa
  const told = useRef(null); // chỉ giữ thông báo mới nhất
  const tell = (text) => { if (told.current) phoneToast.dismiss(told.current); told.current = phoneToast(text, { autoClose: 6000 }); };
  const tellKept = (why) => { const c = customerOf(contactNow.current); tell(c ? `${why}. Vẫn là ${c.name}` : why); };
  const lookTurn = useRef(0);
  const swaps = useRef(0); // số lần đã hỏi đổi khách
  // Đổi khách thì phải hỏi. → khách đã chọn, hoặc null
  const askSwap = async (rows, digits, from) => {
    swaps.current++;
    const key = await ask('swap', { rows, digits, from: from.name });
    return rows.find(x => String(x.id) === key) || null;
  };
  // knew = khách của lịch mà người dùng đang thấy. Trước khi lưu thì xem lại lịch: máy khác vừa gắn khách khác thì hỏi, không đè
  // still = còn đúng lần "Tìm lại" đó không: vừa chọn khách khác, "Khách mới" hay "Khách lạ" trong lúc xem lại lịch thì thôi. Chỉ "Tìm lại" truyền vào
  const linkTo = async (customer, digits, knew = customerOf(contactNow.current), still = () => true, line = undefined) => {
    const draft = draftNow.current;
    // Đã rời màn mà chưa gắn được khách: lưu tên như đã gõ để không mất chữ. Lưu tên cũng lỗi thì Bookings.jsx đưa chữ ra thông báo, có nút sao chép
    const keepText = async () => {
      if (mounted.current || draft === null || customerOf(contactNow.current)) return false;
      if (await saveName(draft, true, line)) tell(`Chưa gắn được khách ${customer.name}. Đã lưu tên như bạn gõ`);
      return true;
    };
    let row;
    try { row = await onLookAgain(contactNow.current); } catch { if (!(await keepText())) tellKept('Chưa lưu được, mạng chậm hoặc mất mạng'); return; } // chữ còn trong ô, danh sách còn mở
    if (!still() || (mounted.current && draftNow.current !== draft)) return;
    const now = customerOf(row);
    if (now && now.id !== customer.id && now.id !== knew?.id) {
      setChoices(null);
      if (!mounted.current) { tell(`Lịch này vừa được gắn khách ${now.name}. Chưa đổi gì`); return; }
      const to = await askSwap([customer], digits, now);
      if (!to) { done(draft); return; }
    }
    const before = offered.current.has(digits);
    offered.current.add(digits);
    setChoices(null);
    if (!(await onAutoSave({ customer }, contactNow.current, undefined, line))) { // lưu lỗi → chữ còn trong ô
      if (!before) offered.current.delete(digits); // chưa gắn được lần nào: Enter lần nữa thì gắn, không hỏi
      await keepText();
      return;
    }
    const spot = draft === null ? null : phoneInName(draft);
    if (mounted.current && draftNow.current === draft) {
      setLanded({ digits, id: customer.id });
      if (spot && document.activeElement !== nameRef.current) {
        const text = seenAs(draft), at = phoneInName(text) || spot;
        morph.current = snapName(nameRef.current, text, at);
        fadeOut(nameRef.current, [at]);
      }
    }
    done(draft);
    return true;
  };
  const chooseCustomer = (c) => {
    if (c) { linkTo(c, offer.digits); return; }
    refused.current.add(offer.digits); // "Khách mới": danh sách không mở lại
    closeOffer();
    setNewCust({ open: true, query: newGuest(offer.typed) }); // mở form với tên và số đã gõ (chủ 29/12). Quay lại không lưu thì lịch giữ tên như đã gõ
    nameRef.current?.blur();
  };
  // Trên dòng còn mã, hoặc dòng đó đang lưu: bấm khách cũng như bấm Enter, nếu không thì mã mất theo chữ trong ô
  const pickOffered = async (c) => {
    chosen.current = null;
    if (!c || (!sentName.current && !(codesNow?.lit.length || codesNow?.growing))) { chooseCustomer(c); return; }
    const mine = chosen.current = { digits: offer.digits, customer: c };
    if (!sentName.current) { if (document.activeElement === nameRef.current) nameRef.current.blur(); else commitNow.current(); }
    await sentName.current?.job;
    await redrawn();
    if (chosen.current !== mine || !mounted.current || draftNow.current !== null) return; // đã gắn; hoặc dòng chưa lưu được, Enter lần nữa thì gắn khách này
    chosen.current = null;
    if (customerOf(contactNow.current)?.id !== c.id) linkTo(c, mine.digits); // dòng lưu xong trước khi kịp bấm
  };
  // Rời ô khi tên có số điện thoại mới gõ. Không tìm được khách nào thì chỉ lịch chưa gắn khách mới lưu tên đã gõ
  const commitPhone = async (draft, typed, line) => {
    const link = async (customer, knew) => {
      const mine = { digits: typed.digits, customer };
      linking.current = mine;
      mine.job = linkTo(customer, typed.digits, knew, undefined, line);
      try { await mine.job; } finally { if (linking.current === mine) linking.current = null; }
    };
    // Dòng chỉ có số còn đang gắn khách mà đã gõ thêm mã vào ("0361" → "0361 em"): vẫn là khách đó, đợi gắn xong rồi thôi. Chưa gắn được thì tìm lại từ đầu
    const same = line && linking.current;
    if (same?.digits === typed.digits && await same.job) { done(draft); return; }
    const turn = ++lookTurn.current, knew = customerOf(contactNow.current);
    const seen = found && (!line || (found.digits === typed.digits && (!found.byName || found.name === typed.name))); // dòng có mã: tên để tìm có thể vừa đổi lúc rời ô
    const list = seen ? found : await look(typed).catch(() => null);
    if (turn !== lookTurn.current || (mounted.current && draftNow.current !== draft)) return; // đã rời màn, hoặc đã gõ tiếp
    const { digits } = typed, from = customerOf(contactNow.current); // có thể vừa được gắn ở máy khác
    if (carried.current === digits) { done(draft); return; } // gõ thêm vào dòng vừa gắn khách bằng chính số này: không phải đổi khách hay đổi tên
    const c = list ? decide(typed, list) : { kind: 'lost' };
    if (from) {
      if (c.kind === 'pick' && c.customer.id === from.id) { await link(c.customer); return; }
      const rows = (c.rows || (c.customer ? [c.customer] : [])).filter(x => x.id !== from.id);
      if (!rows.length) {
        tellKept(c.kind === 'lost' ? `Chưa tìm được khách có số ${digits}, mạng chậm hoặc mất mạng` : c.kind === 'none' ? `Không có khách nào có số ${digits}`
          : c.why === 'crowd' ? `Có nhiều khách có số ${digits}, gõ thêm số cho rõ` : `Số ${digits} là của ${from.name}. Đổi tên thì gõ tên thôi, không kèm số`);
        return;
      }
      if (!mounted.current) { tellKept(`Chưa đổi sang khách có số ${digits}`); return; }
      const to = await askSwap(rows, digits, from);
      if (to) await link(to, from); else done(draft);
      return;
    }
    if (c.kind === 'pick') { await link(c.customer, knew); return; }
    // Lưu tên như đã gõ để không mất chữ; chọn trong danh sách, hoặc tìm lại, thì thay sau
    if (offers(c, typed)) setChoices(offerOf(c, typed));
    if (c.kind === 'lost') setChoices(lostOf(typed));
    const saved = await saveName(draft, true, line);
    if (saved && c.kind === 'lost' && !mounted.current) tell(`Chưa tìm được khách có số ${digits}. Đã lưu tên như bạn gõ`);
  };
  // typed đi kèm để "Tìm lại" vẫn chạy khi tên trên màn đã đổi (Hoàn tác, hoặc máy khác vừa gắn khách)
  const lostOf = typed => ({ digits: typed.digits, typed, rows: [], again: true, say: `Chưa tìm được khách có số ${typed.digits}. Mạng chậm hoặc mất mạng.` });
  // Khách hoặc tên vừa đổi: đóng "Tìm lại" / danh sách của chữ cũ, và bỏ lần tìm đang chạy cho chữ đó
  const closeOffer = () => { lookTurn.current++; setChoices(null); };
  // "Tìm lại" sau khi mạng lỗi: tìm khách cho đúng số và tên đã gõ. Lịch vừa có khách khác thì hỏi, không đè
  const searchAgain = async () => {
    const typed = choices?.typed;
    if (!typed) { setChoices(null); return; }
    const { digits } = typed, turn = ++lookTurn.current;
    setChoices({ digits, typed, rows: [], say: `Đang tìm khách có số ${digits}...` });
    const list = await look(typed).catch(() => null);
    if (!mounted.current || turn !== lookTurn.current) return;
    if (draftNow.current !== null) { setChoices(lostOf(typed)); return; } // đang gõ: tên có đổi hay không thì lúc rời ô mới biết
    const c = list ? decide(typed, list) : { kind: 'lost' };
    if (c.kind === 'pick') {
      await linkTo(c.customer, digits, null, () => turn === lookTurn.current);
      setChoices(o => (o?.typed === typed ? lostOf(typed) : o)); // chưa gắn được: trả lại "Tìm lại"
      return;
    }
    const from = customerOf(contactNow.current);
    const others = from && c.kind === 'ask' ? c.rows.filter(x => x.id !== from.id) : [];
    if (others.length) {
      setChoices(null);
      const to = await askSwap(others, digits, from);
      if (to) await linkTo(to, digits, from);
      return;
    }
    if (c.kind === 'none') tell(`Không có khách nào có số ${digits}`);
    setChoices(offers(c, typed) ? offerOf(c, typed) : c.kind === 'lost' ? lostOf(typed) : null);
  };
  // Lưu phần đặt lịch theo mã vừa gõ, như mọi lần chọn khác. Lần lưu khác còn chạy thì đợi. → đã lưu chưa; null = đợi quá 12 giây, chưa gửi
  const busyNow = useRef(false), saveNow = useRef(onSave), guestsNow = useRef(onGuestCodes);
  busyNow.current = !!busy;
  saveNow.current = onSave;
  guestsNow.current = onGuestCodes;
  const place = async (codes, line) => {
    setSending(codes);
    let ok;
    for (let n = 0; ok === undefined && n < 200; n++) { // undefined = lần lưu khác đang giữ chỗ
      if (busyNow.current && mounted.current) { await wait(60); continue; }
      ok = await (codes.jobs ? guestsNow.current(codes.jobs, askers, line) : saveNow.current(askers, { change: e => applyCodes(e, codes, { lookup, staff: employees }), line }));
      if (ok === undefined) await wait(60);
    }
    setSending(null);
    if (ok === undefined) return null; // lần lưu khác giữ chỗ quá lâu: chưa gửi gì
    if (codes.jobs && codes.time) wantTimeRef.current = false; // cả dòng đã về ô, giờ nằm ngay trong đó: sửa ở đó, không mở khay giờ
    afterPrompts();
    return ok === true;
  };
  // Xong một dòng có gõ tắt: hỏi chỗ chưa rõ, mã rời dòng và lưu, rồi tới tên hoặc khách. mine.placed: phần đặt lịch đã xong chưa
  // Chưa gửi được: trả chữ đã gõ về ô, trừ khi đã gõ chữ khác vào đó
  // told: lỗi mạng đã báo rồi, chữ về được ô thì không báo thêm
  const giveBack = ({ rest, back }, keep, told) => {
    const free = mounted.current && draftNow.current === (rest === shownName ? null : rest);
    sayAs(null);
    if (free) { setNameBase(back.base); keep(back.text, back.off); }
    if (!(free && told)) phoneToast(free ? 'Chưa lưu được, chữ vẫn còn ở dòng tên. Vui lòng thử lại' : `Chưa lưu được "${back.text.trim()}". Vui lòng thử lại`);
    return free;
  };
  // Từ lúc Enter tới lúc lưu xong cả dòng: chữ ở các dòng dưới có đổi thì đổi êm tại chỗ, không cuộn
  const [entered, setEntered] = useState(false);
  const settle = () => setTimeout(() => { if (!sentName.current) setEntered(false); }, 100); // sau lần vẽ cuối của lần lưu này
  // Đợi lần vẽ kế tiếp, có đủ mọi thứ vừa đổi. Màn đã rời đi, hay rời đi trong lúc đợi, thì đi tiếp luôn để không mất chữ
  const [redraw, setRedraw] = useState(null);
  const carried = useRef(null); // số mà dòng ngay trước đó vừa dùng để gắn khách, chỉ trong lúc lưu dòng gõ thêm
  // Màn đóng đúng lúc vừa bắt đầu đợi thì React bỏ luôn lần vẽ đó, không chạy effect nào: phải tự xem màn còn không
  const redrawn = async () => {
    let drawn = !mounted.current;
    if (!drawn) setRedraw({ go: () => { drawn = true; } });
    while (!drawn && mounted.current) await wait(20);
  };
  useEffect(() => { redraw?.go(); return () => redraw?.go(); }, [redraw]);
  // Dòng có sửa cả tên đã lưu xong. Chưa gắn được khách thì chữ vừa gõ ở lại thật trong ô, Enter lần nữa là tìm lại.
  // Không có số thì tên không đổi (docs/booking-rules.md): tên cũ trở lại cùng lúc với câu báo
  const unsay = async (reading) => {
    const now = saidNow.current;
    if (!now || !mounted.current || draftNow.current !== now.draft) return;
    const { back } = await reading;
    if (now.draft !== null) {
      setNameBase(back.base);
      setNameOff(moveOff(back.off, back.text, now.text));
      setNameDraft(cur => (cur === now.draft ? now.text : cur)); // vừa gắn xong thì ô đã hết chữ gõ, chỉ là chưa kịp vẽ
    } else if (document.activeElement !== nameRef.current) morph.current = snapName(nameRef.current, now.text, { start: 0, end: 0 });
    sayAs(null);
  };
  // Các khách lúc nhân viên rời ô với dòng này ("1ydc 1yvn" chia theo thứ tự). Dòng có thể được gửi sau đó: gõ thêm lúc dòng trước còn đang lưu,
  // hay lưu lỗi rồi bấm quay lại. Nhóm đã đổi thì phần của khách này sẽ sang khách khác, nên không tự gửi, đợi Enter
  const lineCrew = useRef(null); // { text, ids }
  const leaveName = () => {
    if (group && lineCrew.current?.text !== nameDraft) lineCrew.current = { text: nameDraft, ids: idsOf(open) };
    commitName();
  };
  useEffect(() => { if (owed && (nameDraft === null || !codesNow?.lit.length)) setOwed(null); }, [owed, nameDraft, codesNow]);
  const commitCodes = (draft) => {
    const crew = lineCrew.current, own = () => readLine(draft).each?.some(x => x.own);
    // Đã lưu một phần, nhóm đổi khách, rồi dòng bị sửa: chia lại từ đầu thì phần đã lưu có thể sang khách khác
    if (group && owed?.some && !owed.miss && !mem && (owed.bound || owed.ids !== idsOf(open)) && own() !== false) {
      settle();
      phoneToast('Một phần dòng này đã lưu và nhóm đã đổi khách. Xóa hết mã rồi gõ lại phần còn thiếu');
      return undefined;
    }
    if (group && crew?.text === draft && crew.ids !== idsOf(open) && (mem || own())) {
      settle();
      phoneToast(`Nhóm vừa đổi khách, chưa lưu "${draft.trim()}". Xem lại rồi Enter`);
      return undefined;
    }
    const mine = { draft, line: {} };
    const keep = (text, off) => { mine.draft = text; draftNow.current = text; setNameDraft(text); if (off) setNameOff(off); };
    sentName.current = mine;
    setCaret(undefined);
    let text = draft, off = nameOff, had = { ...edit, guests }; // had: các dòng dưới đang hiện gì, để biết dòng nào là mới
    const read = async () => {
      let r = readLine(text, { off });
      if (mem) {
        const near = open.map(b => ({ id: b.id, name: guestName(b) }));
        const jobs = await placeParts(mem.jobs, near, (part, list) => {
          setAtEnter(open);
          return ask('share', { part, actions: partActions(list, mem.served) });
        });
        if (!jobs || draftNow.current !== text) return null;
        const all = jobs.map(j => j.codes);
        return { ...r, each: null, ask: null, jobs, ids: all.flatMap(c => c.ids), time: all.find(c => c.time)?.time || null, staffId: all.find(c => c.staffId)?.staffId || null };
      }
      while (r.ask) {
        if (group) setAtEnter(open);
        const key = await ask(r.ask.kind === 'share' ? 'share' : 'code', r.ask.kind === 'share' ? { ...r.ask, guests: open.map(b => ({ id: b.id, name: guestName(b) })) } : r.ask);
        if (key === null || draftNow.current !== text) return null; // đóng khay: chữ ở lại trong ô, chưa lưu gì
        if (r.ask.kind === 'share') { r = readLine(text, { off, share: shareOf(key, open.map(b => b.id)) }); continue; }
        ({ text, off } = answerAsk({ text, off, ask: r.ask, key, services }));
        keep(text, off);
        had = { ...editNow.current, guests: guestsShown.current };
        r = readLine(text, { off });
      }
      return r;
    };
    // Dòng chưa lưu hết trở về ô. Có khách vừa xong hay vừa hủy thì chỉ còn chữ của phần chưa lưu, để phần đã lưu không được gửi lần nữa
    const takeBack = (x) => {
      const { settled = [], miss = false, unsent } = mine.line, { jobs } = x.codes;
      const left = jobs ? leftParts(jobs, settled, miss) : [], got = (jobs || []).filter(j => j.codes.own && settled.includes(j.id)).map(j => j.id), some = got.length > 0 || !!mem?.some;
      let back = x.back;
      if (miss && settled.length && left.length) {
        const bare = `${x.codes.bare} ${partsText(left, { services, staff: employees })}`.trim(), moved = { text: bare, off: moveOff(back.off, back.text, bare), base: back.base };
        const r = readLine(bare, { off: moved.off, base: back.base ?? shownName }), want = new Set(left.flatMap(j => j.codes.ids));
        // Đọc lại phải ra đúng các phần đó và đúng tên cũ; không thì để nguyên cả dòng, phần nào của ai vẫn nhớ
        if ((!r.ask || r.ask.kind === 'share') && r.rest === x.codes.rest && r.ids.length === want.size && r.ids.every(id => want.has(id)) && !!r.staffId === left.some(j => j.codes.staffId)) back = moved;
      }
      if (!giveBack({ ...x, back }, keep, unsent)) return;
      const bound = miss || !!mem, keeps = left.some(j => j.codes.own);
      lineCrew.current = { text: back.text, ids: bound && keeps ? 'owed' : idsOf(open) };
      setOwed(keeps ? { text: back.text, reading: readingOf(readLine(back.text, { off: back.off, base: back.base ?? shownName })), jobs: left, ids: idsOf(open), miss: miss && back !== x.back, bound, some, served: [...(mem?.served || []), ...got] } : null);
    };
    const reading = read().then((r) => {
      setAtEnter(null);
      if (!r) return null;
      const rest = r.rest || shownName;
      const back = { text, off, base: nameBase };
      setLineBusy(true);
      // Mã mờ dần tại chỗ, rồi màu chạy qua đúng những dòng vừa được điền
      if (r.each) r.jobs = jobsOf(r);
      else if (group && !r.jobs && r.fills.length) { // không còn khách nào nhận mã: không lưu gì vào lịch đã xong hay đã hủy
        r = { ...r, ids: [], time: null, staffId: null };
        tell('Cả nhóm đã xong hoặc đã hủy, chưa đổi dịch vụ, giờ hay nhân viên');
      }
      const rows = r.jobs ? [...(r.time ? [{ key: 'time', value: dateLabel(editing.booking_date, r.time) }] : []), ...r.jobs.flatMap(({ id, codes }) => [
        ...codes.ids.map(value => ({ key: `${id}:service:${value}`, value, fresh: !had.guests.find(g => g.id === id)?.rows.some(x => x.id === value) })),
        ...(codes.staffId ? [{ key: `${id}:staff`, value: codes.staffId }] : [])])] : group ? [] : r.fills.flatMap(({ type, value }) => (type === 'service' ? value.map(id => ({ key: `service:${id}`, value: id, fresh: !had.service_ids?.includes(id) }))
        : [{ key: type, value: type === 'time' ? dateLabel(editing.booking_date, value) : value, fresh: type === 'staff' && had.employee_id !== value }]));
      mine.light = () => sweep.light(rows.map(row => (hushed.current ? { ...row, fresh: false } : row)));
      if (mounted.current && draftNow.current === text && document.activeElement !== nameRef.current) fadeOut(nameRef.current, leaving(text, r.typed, r.lit));
      hushed.current = false;
      if (r.ids.length || r.time || r.staffId) setSending(r); // cùng một lần vẽ với lúc mã rời dòng: các dòng dưới không trở về giá trị cũ rồi đổi lại
      mine.light();
      setNameBase(rest); // chữ còn lại là tên: lưu lỗi mà còn trong ô thì cũng không đọc lại
      setFinding(r.phone && { rest, name: r.phone.name });
      const left = rest === shownName ? null : rest;
      sayAs(r.typed === rest ? null : { draft: left, text: r.typed });
      keep(left, []);
      return { rest, codes: r, back };
    });
    mine.placed = reading.then(async (x) => {
      if (!x || !(x.codes.ids.length || x.codes.time || x.codes.staffId)) return !!x;
      const ok = await place(x.codes, mine.line);
      const { unsent } = mine.line;
      if (ok !== true) sweep.stop(); // không lưu được: các dòng đó không sáng
      else if (hushed.current && draftNow.current === mine.draft) mine.light(); // đã gõ tiếp thì thôi
      if (ok === null || unsent) { mine.lost = true; takeBack(x); } // chữ không về ô được: ô đang là dòng khác, giữ các khách của dòng đó
      return ok === true;
    });
    mine.job = mine.placed.then(async () => {
      try {
        const x = await reading;
        if (!x || mine.lost) return;
        const { hold, phone, changed } = x.codes;
        if (hold) mine.line.note = extraText(x.codes);
        if (x.rest === shownName) return;
        closeOffer();
        const typed = phone || digitsOf(x.rest);
        mine.digits = typed?.digits;
        await (typed ? commitPhone(x.rest, typed, mine.line) : saveName(x.rest, false, mine.line));
        if (mine.line.contact?.fields.customer_id) chosen.current = null;
        if (changed && phone && mine.line.contact?.fields.customer_id) delete mine.line.note; // tên vừa gõ đã giúp tìm ra khách
      } finally { await unsay(reading); }
    }).finally(async () => {
      settle();
      setFinding(null);
      setLineBusy(false);
      onLineSaved?.(mine.line);
      const more = mine.again && draftNow.current !== mine.draft;
      if (more) await redrawn(); // khách vừa gắn có trên màn rồi mới đọc dòng gõ thêm, nếu không thì tưởng lịch chưa có khách và gỡ khách đó ra
      if (sentName.current === mine) sentName.current = null;
      if (!more) return;
      carried.current = mine.line.contact?.fields.customer_id ? mine.digits : null;
      try { await commitNow.current(); } finally { carried.current = null; }
    });
    return mine.job;
  };
  const commitNow = useRef(null);
  const commitName = commitNow.current = () => {
    const draft = nameDraft;
    if (draft !== null && sentName.current && [draft, draftNow.current].includes(sentName.current.draft)) return sentName.current.job; // đang gửi: đợi đúng lần đó, kể cả khi màn chưa kịp vẽ lại chữ còn lại
    if (draft === null || nameTry.current.held) return undefined;
    if (!draft.trim() || draft.trim() === shownName) { setNameDraft(null); return undefined; }
    if (sentName.current?.placed) { sentName.current.again = true; return sentName.current.job; } // dòng trước còn đang lưu: xong thì tới dòng này
    const r = readLine(draft);
    setEntered(true);
    if (r.lit.length || r.hold) return commitCodes(draft);
    closeOffer();
    const typed = digitsOf(draft), mine = { draft };
    sentName.current = mine;
    mine.job = (typed ? commitPhone(draft, typed) : saveName(draft)).finally(() => { settle(); if (sentName.current === mine) sentName.current = null; });
    return mine.job;
  };
  // Ghi chú: rời ô thì tự lưu kèm thông báo
  // So với ghi chú đang gửi (nếu còn đang lưu), để sửa lại như cũ ngay lúc đó cũng được lưu.
  // Chỉ lưu khi đã gõ (noteEdit.js); lưu lỗi thì chữ đã gõ vẫn còn để lưu lại.
  const sentNote = useRef(null);
  const typedNote = useRef(null);
  const shownNote = useRef('');
  shownNote.current = edit.notes || '';
  const commitNote = () => {
    setNoteFocus(false);
    const text = noteToSend({ typed: typedNote.current, shown: edit.notes || '', saved: booking.notes || '', sending: sentNote.current?.text, held: noteTry.current.held });
    if (text === null) return;
    const sent = { text };
    sentNote.current = sent;
    onAutoSave({ notes: text }, booking, {
      kept: () => mounted.current && typedNote.current === shownNote.current, now: () => shownNote.current, attempt: noteTry.current
    }).then(ok => {
      if (sentNote.current === sent) sentNote.current = null;
      if (ok && typedNote.current === text) typedNote.current = null;
    });
  };
  // Dòng khách → màn Chọn khách hàng (S1), điền sẵn tên đang có
  const openCustPicker = () => { if (!busy) setCustPicker(true); };
  // "Nhóm của …" → Lịch nhóm của nhóm đó; chữ đang gõ và thay đổi còn sót được lưu trước như khi quay lại
  const tapCustomerLine = () => (customerLineTap(group, members) === 'group' ? leave(() => onOpenGroup?.()) : openCustPicker());
  // Chọn khách khác rồi: chữ kèm số còn trong ô không còn dùng. Còn mã chưa lưu (đã đóng câu hỏi) thì chỉ bỏ số, mã ở lại
  const dropDigits = () => {
    closeOffer();
    chosen.current = null;
    if (!typedPhone) return;
    if (!codesNow?.lit.length || sentName.current) { setNameDraft(null); return; }
    const text = nameDraft.slice(0, typedPhone.start) + nameDraft.slice(typedPhone.end);
    setNameOff(moveOff(nameOff, nameDraft, text));
    setNameDraft(text);
  };
  const pickCustomer = (c) => { setCustPicker(false); dropDigits(); onAutoSave({ customer: c }, contactBooking); };
  const pickWalkIn = () => { setCustPicker(false); dropDigits(); onAutoSave({ walkIn: true }, contactBooking); };

  const typeName = (text, at) => {
    const first = nameDraft === null;
    sweep.stop();
    setMarked(null);
    setEntered(false);
    if (first) startTry(nameTry, 'contact');
    nameTry.current.held = false;
    const base = saying ?? (first ? null : nameBase);
    sayAs(null);
    setNameBase(savedWords(text, base ?? shownName).length ? base : ''); // tên cũ đã bị xóa hết: chữ gõ từ đây là chữ mới
    setNameOff(first ? [] : moveOff(nameOff, nameDraft, text));
    setCaret(at);
    setNameDraft(text);
  };
  // Bấm lại đúng chữ sáng đó (TitleField lo lần bấm đầu) thì nó thành chữ thường, bấm nữa thì sáng lại. Số điện thoại thì không tắt được
  const toggleName = (n) => {
    const over = m => n >= m.start && n < m.end;
    const off = nameOff.find(over), lit = [...(codesNow?.lit || []), ...(codesNow?.extra || [])].find(over);
    if (off || lit) setNameOff(off ? nameOff.filter(o => o !== off) : [...nameOff, { start: lit.start, end: lit.end, as: { type: 'name' } }]);
  };

  const nameRef = useRef(null);

  // Ghi chú: bấm dòng thì sửa ngay tại chỗ
  useEffect(() => {
    const el = noteRef.current;
    if (!el) return;
    el.style.height = '0px';
    el.style.height = `${el.scrollHeight}px`;
  }, [edit.notes, noteFocus]);

  // Ghi chú và trạng thái sửa ngay trên màn này → làm sau khi màn trượt vào (các màn chọn đã mở sẵn từ đầu, xem intent ở trên)
  useEffect(() => {
    const work = openWork(intent);
    if (!work) return undefined;
    // Chỉ làm một lần: màn dựng lại (xoay ngang rồi xoay về) thì không gửi lần nữa
    const go = () => {
      onIntentUsed?.();
      if (work.note) noteRef.current?.focus();
      else changeStatus(work.to, work.wait ? undefined : new Promise(resolve => setTimeout(resolve, SLIDE_MS)));
    };
    if (!work.wait) { go(); return undefined; }
    const t = setTimeout(go, work.wait);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Nút vừa đổi thành "Đóng" (check-in xong: sáng dần lên) hoặc "Thanh toán" → chưa nhận bấm (payLock.js).
  // Đặt trước khi vẽ nên không có khe hở. settling: số thứ tự của lần khóa đang chạy, 0 = không khóa
  const [payLock] = useState(createPayLock);
  const [settling, setSettling] = useState(0);
  const button = action.close ? 'close' : action.to;
  useLayoutEffect(() => {
    if (payLock.see({ busy: !!busy, button })) setSettling(n => n + 1);
    else if (button !== 'close' && button !== 'completed') setSettling(0);
  }, [busy, button, payLock]);
  useEffect(() => {
    if (!settling) return undefined;
    const t = setTimeout(() => setSettling(0), PAY_LOCK_MS);
    return () => clearTimeout(t);
  }, [settling]);

  // Cảm ứng: nhấc tay ở ngoài nút vẫn báo cho nút, nên phải so chỗ nhấc tay với khung nút
  const pressCta = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    payLock.press();
    window.addEventListener('pointerup', (up) => {
      if (up.clientX < box.left || up.clientX > box.right || up.clientY < box.top || up.clientY > box.bottom) payLock.drop();
    }, { once: true });
  };

  const showStaffButton = !employee && !['arrived', 'completed'].includes(status);
  const sheetOpen = !!sheet && !sheet.closing;
  // Dòng khách: số khách khớp, khách vừa khớp (chưa lưu), hoặc khách của lịch
  const matchLine = (c, digits) => ({ text: guestRow({ customer: c }).join(' · '), node: <>{c.name} · <PhoneMark phone={c.phone} digits={digits} /></> });
  const custGlow = linked && sweep.of('customer', linked.id);
  const sweepLine = (glow) => {
    const text = guestRow({ customer: linked }).join(' · '), [before, hit] = phoneParts(linked.phone, glow.digits), at = text.length - String(linked.phone || '').trim().length + before.length;
    return { text, node: <Sweep key={glow.run} text={text} delay={glow.delay} hit={hit ? [at, at + hit.length] : undefined} /> };
  };
  const groupLine = `${shownName} (${members.length} người)`;
  const customerLine = asked ? { text: manyText(asked, asked.digits) }
    : isGroup && !group ? { text: guestLine(booking, members) }
      : picked ? matchLine(picked, typedPhone.digits)
        : group ? { text: groupLine, node: custGlow && <Sweep key={custGlow.run} text={groupLine} delay={custGlow.delay} /> }
        : custGlow ? sweepLine(custGlow)
        : landed && linked ? matchLine(linked, landed.digits)
        : linked && nameDraft !== null && linking.current?.customer.id === linked.id ? matchLine(linked, linking.current.digits) // vừa gắn xong, chữ còn trong ô: dòng đứng yên
          : { text: guestLine(booking, members) };

  // Chữ sáng trong ô tên: mấy số khớp khách, và các mã đã hiểu
  const lit = nameDraft === null ? [] : [...(codesNow?.lit || []), ...(codesNow?.extra || []).map(x => ({ ...x, vague: true })), ...(hit && hit.kind !== 'none' ? [saying === null ? typedPhone : newPhone(saying, shownName)] : [])].filter(Boolean).sort((a, b) => a.start - b.start);
  const nameText = saying ?? nameDraft ?? shownName;
  useNameCaret(nameRef, nameText); // khách vừa gắn xong lúc đang chọn hay đang sửa giữa tên
  const nameKeep = useKeepIds(nameText);
  // Mã rời ô mà tên từ hai dòng về một: chiều cao đổi êm, các dòng dưới không nhảy. Đang gõ thì đổi ngay như "Lịch mới"
  const nameBox = useRef(null), nameHigh = useRef({});
  useLayoutEffect(() => {
    const el = nameBox.current, last = nameHigh.current;
    if (!el) return;
    const was = last.run?.playState === 'running' ? el.offsetHeight : last.h;
    last.run?.cancel();
    last.h = el.offsetHeight;
    last.run = was && was !== last.h && document.activeElement !== nameRef.current && !calm()
      ? el.animate?.({ height: [`${was}px`, `${last.h}px`] }, { duration: 420, easing: 'cubic-bezier(.3,.75,.1,1)' }) : null;
  }, [nameText]);
  // Gõ tắt làm giờ xong đổi: chữ đổi êm tại chỗ
  const endRef = useRef(null), endSeen = useRef(edit.end_time);
  useLayoutEffect(() => {
    if (endSeen.current !== edit.end_time && (nameDraft !== null || sending) && !calm()) endRef.current?.animate?.({ opacity: [0.35, 1] }, { duration: 450, easing: 'ease-out' });
    endSeen.current = edit.end_time;
  }, [edit.end_time]); // eslint-disable-line react-hooks/exhaustive-deps
  const dateText = dateLabel(edit.booking_date, edit.start_time);
  const timeGlow = sweep.of('time', dateText), staffGlow = employee && sweep.of('staff', employee.id);
  const onNameKey = { enter: () => { lineCrew.current = null; nameRef.current?.blur(); }, escape: () => { sayAs(null); setNameDraft(null); nameRef.current?.blur(); } };

  return (
    <div className="eb" ref={frameRef} role="dialog" aria-modal="true" aria-label={group ? 'Lịch nhóm' : 'Chỉnh lịch'}>
      <div className="eb-hero" ref={heroRef}>
        <img className="eb-hero-img" src={group && status === 'booked' ? heroGroup : HERO[status]} alt="" aria-hidden="true" />
        <div className="eb-top">
          <button type="button" className="eb-back tap" aria-label="Quay lại" onClick={goBack}>
            <CaretLeft size={24} />
          </button>
          <h2 className="eb-title">{group ? 'Lịch nhóm' : 'Chỉnh lịch'}</h2>
        </div>
        <button type="button" className="eb-pill tap" onClick={openStatusSheet} aria-label={`Trạng thái: ${meta.label}`}>
          <span className="eb-dot" style={{ background: meta.dot }} />
          <span className="eb-pill-l"><Roll text={meta.label} /></span>
          <CaretDown size={20} color="#44403C" />
        </button>
      </div>

      <div className="eb-body">
      <div className="eb-scroll" ref={scrollRef} onScroll={onScroll}>
        <div className="eb-sheet" data-keyboard-pad>
          <div className="eb-details">
            {/* Cùng ô với "Lịch mới", cho cả Chỉnh lịch và Lịch nhóm. Chạm vào phần đệm quanh chữ cũng là chạm vào ô, và không làm đóng bàn phím */}
            <div className="eb-name line tap" data-field ref={nameBox}
              onMouseDown={e => { if (e.target === e.currentTarget) e.preventDefault(); }}
              onClick={e => { if (e.target === e.currentTarget) nameRef.current.focus(); }}>
              <TitleField inputRef={nameRef} label="Tên khách" enterKeyHint="done" text={nameText} keep={nameKeep}
                pills={lit.map(m => ({ start: m.start, end: m.end, marks: [m] }))} off={nameDraft === null ? [] : nameOff}
                onChange={typeName} onToggle={nameDraft === null ? undefined : toggleName}
                onEnter={onNameKey.enter} onEscape={onNameKey.escape} onBlur={leaveName} />
            </div>
            <div className="eb-field tap" role="button" tabIndex={0} onClick={tapCustomerLine}
              onKeyDown={e => { if (e.key === 'Enter') tapCustomerLine(); }}>
              {group ? <Users size={20} /> : <PersonSimpleRun size={20} />}
              <span className={`sweep-text${!group && booking.customers?.phone ? ' copyable' : ''}`}><Roll {...customerLine} soft={entered} /></span>
            </div>
            <PhoneChoices offer={offer} onPick={pickOffered} onAgain={searchAgain} />
            <div className="eb-field tap" role="button" tabIndex={0} onClick={openDateSheet}
              onKeyDown={e => { if (e.key === 'Enter') openDateSheet(); }}>
              <CalendarDots size={20} />
              <span className="sweep-text"><Roll text={dateText} soft={entered} node={timeGlow && <Sweep key={timeGlow.run} text={dateText} delay={timeGlow.delay} />} /></span>
            </div>
            <label className="eb-field eb-note tap" data-field>
              <NoteBlank size={20} />
              <textarea ref={noteRef} rows={1} value={edit.notes || ''} placeholder="Thêm ghi chú"
                onFocus={() => setNoteFocus(true)} onBlur={commitNote}
                onChange={e => {
                  if (typedNote.current !== shownNote.current) startTry(noteTry, 'notes'); // bắt đầu gõ từ giá trị đang hiện
                  noteTry.current.held = false;
                  typedNote.current = e.target.value; onEditChange({ notes: e.target.value });
                }} />
            </label>
          </div>

          {group ? (
            <GroupSections guests={guests} sweepOf={sweep.of} onOpenGuest={openGuest} onAddGuest={onAddGuest}
              onPickServices={(m, focusId = null) => { if (!busy) setGuestPicker({ open: true, member: m, focusId }); }}
              onPickStaff={m => { if (!busy) setGuestStaff({ open: true, member: m }); }}
              onSaveServices={(m, next) => (busy ? undefined : onGuestServices(m, next, askers).then(afterPrompts))}
              onLeaveGroup={(m, name) => { if (!busy) onLeaveGroup(m, name); }} />
          ) : (<>
          <div className="eb-sec">
            <ServiceListEditor
              ids={ids}
              byId={lookup}
              startTime={hhmm(edit.start_time)}
              onChange={next => { onServiceIds(next); markSave(); }}
              onOpenPicker={focusId => setPicker({ open: true, focusId })}
              showTimes={status === 'completed'}
              sweepOf={id => sweep.of(`service:${id}`, id)}
            />
          </div>

          <div className="eb-sec">
            <div className="se-head tap" role="button" tabIndex={0} aria-expanded={staffOpen} aria-controls={staffBodyId}
              onClick={e => { if (!e.target.closest('.se-title')) toggleStaff(); }}
              onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleStaff(); } }}>
              <button type="button" className="se-title tap" onClick={openStaffSheet}>
                Nhân viên <OpenCaret />
              </button>
              <span className={`se-chev ${staffOpen ? '' : 'shut'}`}><ActionsChevron /></span>
            </div>
            <Collapse id={staffBodyId} open={staffOpen} innerClass="eb-staff-body">
              <div className={`eb-staff tap ${staffGlow?.fresh ? 'sweep-new' : ''}`} role="button" tabIndex={0} onClick={openStaffSheet}
                onKeyDown={e => { if (e.key === 'Enter') openStaffSheet(); }}>
                {employee ? (
                  <>
                    <span className="eb-av ring"><span>{getInitial(employee.name, '?', { upper: true })}</span></span>
                    <span className="eb-staff-nm sweep-text">{staffGlow ? <Sweep key={staffGlow.run} text={employee.name} delay={staffGlow.delay} /> : employee.name}</span>
                    <span className="eb-staff-t">{hm12(edit.start_time)} — <b ref={endRef}>{hm12(edit.end_time)}</b></span>
                  </>
                ) : (
                  <>
                    <StaffStar />
                    <span className="eb-staff-nm">Nhân viên trống</span>
                    <span className="eb-staff-def">Mặc định</span>
                  </>
                )}
              </div>
              {showStaffButton && (
                <div className="eb-add-wrap">
                  <button type="button" className="eb-add tap" onClick={openStaffSheet}>
                    <AddPlus /> Chọn nhân viên
                  </button>
                </div>
              )}
            </Collapse>
          </div>
          </>)}
        </div>
      </div>
      </div>

      <div className={`eb-bar ${barAway ? 'away' : ''}`}>
        <button type="button" className={`eb-cta tap tap-light ${settling ? 'settling' : ''}`} disabled={action.disabled || ((busy || lineBusy) && !(action.close && (sending || lineBusy)))} aria-disabled={settling ? true : undefined}
          onPointerDown={pressCta} onPointerCancel={() => payLock.drop()}
          onClick={() => { if (payLock.tap()) { if (action.close) goBack(); else changeStatus(action.to); } }}>
          <Roll text={busy || (lineBusy && !action.close) ? 'Đang lưu…' : action.label} />
        </button>
      </div>

      <CustomerPickerScreen
        open={custPicker}
        query={pickerQuery}
        currentId={contactBooking.temporary_name ? null : (contactBooking.customer_id || contactBooking.customers?.id || null)}
        onClose={() => setCustPicker(false)}
        onPick={pickCustomer}
        onWalkIn={pickWalkIn}
        onNew={q => setNewCust({ open: true, query: carryName(q, { shownName, ownName: contactBooking.temporary_name, savedName: customerOf(contactBooking)?.name }) })}
        search={searchCustomers}
      />
      <CreateCustomerScreen
        open={newCust.open}
        query={newCust.query}
        onClose={() => setNewCust(s => ({ ...s, open: false }))}
        onSaved={c => { dropHeldUndo(); setNewCust(s => ({ ...s, open: false })); pickCustomer(c); }}
        save={saveCustomer}
      />

      <ServicePickerSheet
        open={picker.open}
        focusId={picker.focusId}
        services={services}
        onRefresh={onRefreshServices}
        initial={ids}
        onClose={picked => {
          setPicker(p => ({ ...p, open: false }));
          const next = picked && applyPicks(ids, picked, lookup);
          const askStaff = !!next && staffNextRef.current;
          staffNextRef.current = false;
          if (next) onServiceIds(next);
          if (askStaff) setStaffPicker('confirm');
          else if (next) markSave();
        }}
        onPlaceholder={() => {
          setPicker(p => ({ ...p, open: false }));
          staffNextRef.current = false;
          const hold = resetToPlaceholder(services);
          if (hold) { onServiceIds(hold); markSave(); }
        }}
      />

      {/* Lịch nhóm: chọn dịch vụ cho một khách, lưu ngay cho khách đó */}
      {group && (
        <ServicePickerSheet
          open={guestPicker.open}
          focusId={guestPicker.focusId}
          services={services}
          onRefresh={onRefreshServices}
          initial={guestPicker.member ? initialServiceIds(guestPicker.member) : []}
          onClose={picked => {
            const m = guestPicker.member;
            setGuestPicker(p => ({ ...p, open: false }));
            if (!m || !picked) return;
            const own = initialServiceIds(m);
            const next = applyPicks(own, picked, serviceLookup(services, m));
            if (next) onGuestServices(m, next, askers).then(afterPrompts);
          }}
          onPlaceholder={() => {
            const m = guestPicker.member;
            setGuestPicker(p => ({ ...p, open: false }));
            const hold = resetToPlaceholder(services);
            if (m && hold) onGuestServices(m, hold, askers).then(afterPrompts);
          }}
        />
      )}

      {/* Chọn trạng thái */}
      <EditSheet open={sheetOpen && sheet.type === 'status'} onClose={() => answer(null)}
        title="Chọn trạng thái cho lịch hẹn này"
        actions={[{ key: 'go', label: pick && pick !== status ? 'Cập nhật trạng thái' : 'Giữ nguyên', primary: true, round: true }]}
        onAction={() => answer(pick && pick !== status ? pick : null)}>
        <div className="ebs-body ebs-opts" role="radiogroup">
          {STATUS_OPTIONS.map(o => {
            const blocked = statusChange(status, o.key).kind === 'blocked';
            return (
              <button key={o.key} type="button" role="radio" aria-checked={pick === o.key} disabled={blocked}
                className={`ebs-opt tap ${pick === o.key ? 'on' : ''}`} onClick={() => setPick(o.key)}>
                <span className="eb-dot" style={{ background: o.dot }} />
                <span className="ebs-opt-l">{o.label}</span>
                <span className="ebs-ck"><Check size={20} color="#25836B" /></span>
              </button>
            );
          })}
        </div>
      </EditSheet>

      {/* Chọn nhân viên (Figma S2) */}
      <StaffPickerScreen open={!!staffPicker} confirm={staffPicker === 'confirm'} rows={staffRows} current={edit.employee_id || ''} onRefresh={onRefreshDay} onClose={closeStaffPicker} />
      {/* Lịch nhóm: chọn nhân viên cho một khách, lưu ngay cho khách đó */}
      {group && (
        <StaffPickerScreen open={guestStaff.open} rows={guestStaffRows} current={gm?.employee_id || ''} onRefresh={onRefreshDay}
          onClose={chosen => {
            setGuestStaff(p => ({ ...p, open: false }));
            if (gm && chosen !== undefined && chosen !== (gm.employee_id || '')) onGuestStaff(gm, chosen, askers).then(afterPrompts);
          }} />
      )}

      {/* Chọn ngày và giờ (Figma S5) */}
      <TimePickerScreen open={timePicker} date={edit.booking_date} start={edit.start_time} duration={duration}
        employeeId={group ? '' : edit.employee_id || ''} employees={employees} loadDay={loadDay}
        onDot={askBusyStaff} onClose={closeTimePicker} allowPast={status === 'completed' || status === 'cancelled'} />

      {/* Lịch đã gắn khách khác mà gõ số của khách này */}
      <EditSheet open={sheetOpen && sheet.type === 'swap'} onClose={() => answer(null)} icon={<Warning size={24} color="#E6A02A" />}
        title="Đổi sang khách khác?" subtitle={sheet?.type === 'swap' ? `Lịch này đang là của ${sheet.data.from}.` : ''}
        actions={sheet?.type === 'swap' ? [...sheet.data.rows.map(c => ({ key: String(c.id), label: <span>{c.name} <span className="pm-opt">· <PhoneMark phone={c.phone} digits={sheet.data.digits} /></span></span> })), { key: 'keep', label: `Giữ ${sheet.data.from}` }] : []}
        onAction={answer} />

      {/* Lịch nhóm: "1ydc" cho nhóm 2 khách, số phần không khớp số khách */}
      <EditSheet open={sheetOpen && sheet.type === 'share'} onClose={() => answer(null)} icon={<Users size={24} />}
        title="Làm cho khách nào?" subtitle={sheet?.type !== 'share' ? '' : sheet.data.part ? `Phần của ${sheet.data.part.name} chưa lưu: ${partLabel(sheet.data.part, { services, staff: employees })}.` : `Bạn gõ ${sheet.data.parts} phần dịch vụ, nhóm có ${sheet.data.guests.length} khách.`}
        actions={sheet?.type === 'share' ? sheet.data.actions || shareActions(sheet.data.parts, sheet.data.guests) : []}
        onAction={answer} />

      {/* Gõ tắt trên dòng tên có hai nghĩa */}
      <EditSheet open={sheetOpen && sheet.type === 'code'} onClose={() => answer(null)} icon={<Warning size={24} color="#E6A02A" />}
        title={sheet?.type !== 'code' ? '' : sheet.data.kind === 'service' ? `"${sheet.data.word}" là dịch vụ nào?` : sheet.data.kind === 'time' ? 'Đặt lúc mấy giờ?' : sheet.data.options.length > 1 ? 'Nhân viên nào làm?' : `"${sheet.data.word}" là ai?`}
        actions={sheet?.type !== 'code' ? [] : [
          ...sheet.data.options.map(o => ({ key: o.key, label: sheet.data.kind === 'time' ? hm12(o.key) : sheet.data.kind === 'staff' ? `Nhân viên ${o.label}` : o.label })),
          sheet.data.kind === 'staff' ? { key: 'name', label: 'Để trong tên khách' } : { key: 'drop', label: sheet.data.kind === 'time' ? 'Không đổi giờ' : `Bỏ "${sheet.data.word}"` }
        ]}
        onAction={answer} />

      {/* Lịch nhóm: cả nhóm hay chỉ lịch này */}
      <EditSheet open={sheetOpen && sheet.type === 'group'} onClose={() => answer(null)}
        icon={<Users size={24} />}
        title={sheet?.data.kind === 'cancel' ? `Hủy lịch cho cả nhóm của ${contact}?` : `Lưu thay đổi này cho cả nhóm của ${contact}?`}
        actions={sheet?.type === 'group' ? [
          { key: 'group', label: `${sheet.data.kind === 'cancel' ? 'Hủy cả nhóm' : 'Lưu cho cả nhóm'} (${sheet.data.groupSize} người)`, primary: true },
          { key: 'booking', label: sheet.data.kind === 'cancel' ? 'Chỉ hủy lịch hẹn này' : 'Chỉ cập nhật lịch hẹn này' }
        ] : []}
        onAction={answer} />

      {/* Vướng mắc khi lưu */}
      {sheet?.type === 'conflict' && (
        <ConflictSheet open={sheetOpen} data={sheet.data} staffRows={staffRows} pick={pick} setPick={setPick}
          onAnswer={answer} employeeName={employeeName} />
      )}
    </div>
  );
}

function StaffRow({ id, name, label, on, onPick, empty }) {
  return (
    <button type="button" className={`ebs-staff-row tap ${on ? 'on' : ''}`} role="radio" aria-checked={on}
      onClick={() => onPick(id)}>
      {empty
        ? <StaffStar />
        : <span className="eb-av"><span>{getInitial(name, '?', { upper: true })}</span></span>}
      <span className="ebs-staff-nm">{name}</span>
      <span className="ebs-staff-l">{label}</span>
    </button>
  );
}

// Khay vướng mắc theo Figma: một NV bận (chọn NV trống), không còn NV trống, nhiều vấn đề, nhóm.
// Trả lời: null = không lưu (chọn giờ khác / bỏ thay đổi), { allow, employee_id } = lưu.
function ConflictSheet({ open, data, staffRows, pick, setPick, onAnswer, employeeName }) {
  const { variant } = data;
  const canPick = data.canPickStaff && (variant === 'staff_busy' || variant === 'no_staff');
  const rows = data.rows ? data.rows.filter(r => r.free && r.id !== data.busyEmployeeId)
    : variant === 'staff_busy'
    ? staffRows.filter(r => r.free && r.id !== data.busyEmployeeId && r.name !== data.busyEmployee)
    : staffRows;
  const picked = canPick && pick ? employeeName(pick) : '';

  let actions;
  if (data.checkIn) {
    // Check-in: như khay ở Home. Giờ là lúc này nên không có "Chọn giờ khác"
    actions = [{ key: 'save', label: 'Vẫn lưu', primary: true }, { key: 'back', label: 'Không lưu' }];
  } else if (variant === 'group') {
    actions = [{ key: 'save', label: 'Lưu thay đổi', primary: true }, { key: 'back', label: 'Bỏ thay đổi' }];
  } else if (picked) {
    actions = [
      { key: 'with', label: `Lưu với ${picked}`, primary: true },
      variant === 'no_staff'
        ? { key: 'later', label: 'Vẫn lưu, chọn nhân viên sau' }
        : { key: 'save', label: `Vẫn lưu cho ${data.busyEmployee}` }
    ];
  } else {
    actions = [
      { key: 'time', label: 'Chọn giờ khác', primary: true },
      variant === 'no_staff' && data.canPickStaff
        ? { key: 'later', label: 'Vẫn lưu, chọn nhân viên sau' }
        : { key: 'save', label: 'Vẫn lưu' }
    ];
  }

  const onAction = (key) => {
    if (key === 'save') onAnswer({ allow: true });
    else if (key === 'with') onAnswer({ allow: variant === 'no_staff', employee_id: pick });
    else if (key === 'later') onAnswer({ allow: true, employee_id: null });
    else onAnswer(key === 'time' ? 'pick_time' : null);
  };

  return (
    <EditSheet open={open} onClose={() => onAnswer(null)} icon={<Warning size={24} color="#E6A02A" />}
      title={data.title}
      subtitle={data.subtitle ? <span className="ebs-bullet">• {data.subtitle}</span> : null}
      actions={actions} onAction={onAction}>
      {variant === 'issues' && (
        <div className="ebs-body ebs-text"><ul>{data.lines.map((l, i) => <SheetLine key={i} {...l} />)}</ul></div>
      )}
      {variant === 'group' && (
        <div className="ebs-body ebs-text">
          {data.groups.map(g => (
            <div key={g.guest} className="ebs-guest">
              <p className="ebs-guest-h">{g.guest}</p>
              <ul>{g.lines.map((l, i) => <SheetLine key={i} {...l} />)}</ul>
            </div>
          ))}
        </div>
      )}
      {canPick && rows.length > 0 && (
        <div className="ebs-body ebs-free">
          <p className="ebs-free-h">{variant === 'staff_busy' ? 'Chọn nhân viên trống:' : 'Nhân viên rảnh sớm nhất:'}</p>
          <div className="ebs-staff">
            {rows.map(r => <StaffRow key={r.id} {...r} on={pick === r.id} onPick={id => setPick(p => (p === id ? null : id))} />)}
          </div>
        </div>
      )}
    </EditSheet>
  );
}
