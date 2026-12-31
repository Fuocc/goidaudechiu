import { useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { toast } from '../components/appToast';

import {
  getBooking, getBookingsRange, createBooking, updateBooking, updateBookingStatus, cancelBooking, checkInBooking,
  getBranches, getServices, getEmployees, getCustomers, getEmployeeSchedules,
  getSettings, saveStaffOrder, getBeds, leaveGroup, undoBookingActions, findCustomers, createCustomer, getCustomer
} from '../api';

import { subscribeRealtime, REALTIME_RECONNECTED } from '../realtime';
import { menuAtOpen } from './bookings/serviceEnd';
import { shortBranchName } from '../utils/format';
import { isHoldBooking, isSpamWarningBooking } from '../utils/booking';
import { describeError } from '../utils/notify';
import { useConfirm } from '../components/ConfirmDialog';
import { useModalA11y } from '../hooks/useModalA11y';
import { useAppUI } from '../context/AppUIContext';
import { WALK_IN_CUSTOMER_NAME, TIME_PICKER_MIN_HOUR } from '../config/business';
import { useBusy } from '../hooks/useBusy';
import { useIsMobile, MOBILE_BREAKPOINT } from '../hooks/useIsMobile';
import {
  OPEN_HOUR, ROW_HEIGHT, UNASSIGNED_COLUMN_ID, toDateStr, timeToMinutes, normalize, normalizeName,
  WALK_IN_NORMALIZED, PLACEHOLDER_NORMALIZED, formatTime,
  getLogicalDate, convertYToTime, calculateEndTime
} from './bookings/helpers';
import { initialServiceIds, sameList, serviceLookup, summarize, serviceNames as serviceNamesOf } from './bookings/serviceList';
import { groupGuests, groupOrder, groupStatus, leaveToast } from './bookings/groupView';
import BookingToolbar from './bookings/BookingToolbar';
import CalendarView from './bookings/CalendarView';
import { serviceColor } from '../utils/serviceColor';
import BookingListView from './bookings/BookingListView';
import BookingDetailModal from './bookings/BookingDetailModal';
import EditBookingScreen from './bookings/EditBookingScreen';
import { holdScreen, dropHeldScreen } from './bookings/holdScreen';
import { createSaveQueue } from './bookings/saveQueue';
import { autoSaveChanged, autoSaveGroupChanged, autoSaveNewer, autoSaveProblem, guestsUndone, undoProblem } from './bookings/autoSaveProblem';
import { createOwnSaves } from './bookings/ownSaves';
import { forgetTry, groupDiff, mergeSaved, movedOn, seenFrom, seenOf, resendState, seenList, seenValues, undoSeen } from './bookings/resend';
import { signedInUser } from '../authUser';
import { within } from '../utils/timeLimit';
import { createSaver } from './bookings/customerSave';
import { customerFields, fillCustomer, hasTime, linkNewCustomer, missingFields } from './bookings/detailCustomer';
import { contactName, runWithPrompts, screenStatus, statusChange, staffAvailability, conflictSheet } from './bookings/editBooking';
import { contactSave, savedPayload } from './bookings/contactSave';
import { openGuests, withCodes } from './bookings/nameCodes';
import { createSeenBase } from './bookings/seenBase';
import { againGuests, guestsToast, joinText, placementDiffers, placementOnto, placementToast, savedChange, statusToast, undoneToast, joinSaves, undoBase, undoPayload } from './bookings/autoSave';
import { phoneToast, undoToast } from '../components/phoneToast';
import { cannotOpen } from '../utils/pushOpen';
import { dayHours } from './bookings/timeOptions';
import { pickNewServices } from './bookings/createServices';
import CreateBookingModal from './bookings/CreateBookingModal';
import { formWithViewBranch } from './bookings/bookingBranch';
import { copiedStaffName } from './bookings/staffField';
import DragConfirmDialog from './bookings/DragConfirmDialog';
import PhoneHome from './home/PhoneHome';
import { DRAFT_MS, draftAlive, guestServices, keepDraft, keptDrafts, putDraft, savedAsAsked, sentMemo, signOuts, tabStore, withoutDraft } from './home/quickSheet';
import { canRetry, createBookingSender, newBookingProblem } from './home/quickSend';
import { createDayLoader } from './bookings/dayLoader';
import { assignPayload, assignText, holdGroup, latestWithin, newestRow, placedIds, sameGroup, stillUnassigned, stillWaiting } from './home/homeAssign';
import { changedBy, checkInText, dayKey, freezeRows, mergeCheckedIn } from './home/checkInLanding';
import { homeWaiting } from './home/homeLoading';
import QuickCreateSheet from './home/QuickCreateSheet';
import HomeCheckIn from './home/HomeCheckIn';
import { checkInGuests, checkInSteps, checkInWindow, opensGroup, seenDates, waitingGuests } from './home/checkInSteps';
import QuickActionsSheet from './home/QuickActionsSheet';
import { pendingCheckIns } from './home/checkInPending';
import { checkInProblem, createProblems, createSender, needsReload } from './home/checkInSend';
import { quickActions } from './home/quickActions';
import { createOrderSaver, dayOrderOf, orderKey } from './home/staffOrder';
import { usePhoneTopColor } from '../hooks/usePhoneTopColor';
import { TOP_LEVEL } from '../utils/phoneTopColor';
import '../styles/bookings.css';

// Ngoài trang: rời Home rồi quay lại vẫn nhớ lần check-in nào chưa rõ kết cục
const sendNewBooking = createBookingSender({
  look: (ask, signal) => getBookingsRange(ask.booking_date, ask.booking_date, ask.branch_id, { signal }), memo: sentMemo(tabStore)
});
const asTour = v => (Array.isArray(v) ? v : undefined); // chưa lưu "Xếp Tour" → giữ thứ tự danh sách
const sendCheckIn = createSender({
  look: (b, signal) => getBookingsRange(b.booking_date, b.booking_date, b.branch_id || b.branches?.id, { signal })
});
const problems = createProblems({ show: toast.error, dismiss: phoneToast.dismiss });

function Bookings() {
  const confirmDialog = useConfirm();
  // Responsive: detect mobile for PWA
  const isMobile = useIsMobile();
  usePhoneTopColor(isMobile, '.ph-home', TOP_LEVEL.home);

  // Mobile mở mặc định ở list view, desktop ở calendar view (vẫn đổi được bằng nút toggle)
  const [viewMode, setViewMode] = useState(() => (window.innerWidth <= MOBILE_BREAKPOINT ? 'list' : 'calendar')); // 'calendar' | 'list'

  const [currentDate, setCurrentDate] = useState(getLogicalDate());

  const [bookings, setBookings] = useState([]);
  // Danh sách mới nhất cho các việc chạy sau khi chờ mạng (lúc đó `bookings` của lần render cũ có thể đã lỗi thời)
  const bookingsRef = useRef(bookings);
  bookingsRef.current = bookings;
  const showBookings = (rows) => { bookingsRef.current = rows; setBookings(rows); };
  const [branches, setBranches] = useState([]);
  const [branchesReady, setBranchesReady] = useState(false); // đã tải xong (hoặc lỗi); trước đó Home chờ, chưa hiện lịch
  const [services, setServices] = useState([]);
  const [employees, setEmployees] = useState([]); // All active employees of filtered branch
  const [filterBranch, setFilterBranch] = useState('');
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(new Date());
  const { bookingsRefreshKey, gotoTarget, clearGotoTarget } = useAppUI();

  // AI chat vừa đổi lịch → tải lại. Bỏ qua lần mount đầu (trang tự tải) và các lần đã xử lý.
  const handledRefreshKeyRef = useRef(bookingsRefreshKey);
  useEffect(() => {
    if (bookingsRefreshKey === handledRefreshKeyRef.current) return;
    handledRefreshKeyRef.current = bookingsRefreshKey;
    loadBookings(); // tải lại cả lịch hẹn + nhân viên (AI có thể đổi tour trực)
  }, [bookingsRefreshKey]);

  // Booking modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [detailModal, setDetailModal] = useState(null);
  const [detailEdit, setDetailEdit] = useState(null);
  // Mở từ thẻ nhóm (mobile): đổi ngày/giờ và hủy lịch áp dụng cho cả nhóm, không hỏi từng khách
  const [detailGroupMode, setDetailGroupMode] = useState(false);
  // Điện thoại: mở lịch một khách từ "Lịch nhóm" (G1) → đóng lịch đó thì quay về Lịch nhóm
  const [detailIntent, setDetailIntent] = useState(null);
  const groupReturnRef = useRef(null);
  const latestDetailRef = useRef(null); // lịch đang mở mới nhất (cho nút Hoàn tác bấm sau vài giây)
  latestDetailRef.current = detailModal;
  const detailGroupModeRef = useRef(false);
  detailGroupModeRef.current = detailGroupMode;
  const [autoSaves] = useState(createSaveQueue);
  const [ownSaves] = useState(createOwnSaves);
  const [seenBase] = useState(createSeenBase); // bản lịch màn đang thấy, gửi kèm mỗi lần lưu (hai điện thoại)
  // Đóng màn lịch giữa lúc đang trượt → bỏ luôn bản sao của màn cũ, Home nhận chạm lại
  useLayoutEffect(() => { if (!detailModal) dropHeldScreen(); }, [detailModal]);
  useEffect(() => dropHeldScreen, []);
  const [detailCustomerView, setDetailCustomerView] = useState('selected'); // 'selected', 'searching', 'creating'
  const [bookForm, setBookForm] = useState({
    branch_id: '', service_id: '', num_guests: 1,
    customer_name: '', customer_phone: '', customer_email: '',
    booking_date: '', start_time: '', notes: ''
  });
  const [selectedService, setSelectedService] = useState(null);
  const [searchSuggestions, setSearchSuggestions] = useState({ type: null, data: [], loading: false });
  const [customerView, setCustomerView] = useState('default'); // 'default', 'searching', 'selected', 'creating'
  const [showCalendar, setShowCalendar] = useState(false);
  const [detailTab, setDetailTab] = useState('schedule'); // 'schedule' or 'customer'
  const [employeeSchedules, setEmployeeSchedules] = useState([]);
  const [showDetailMore, setShowDetailMore] = useState(false);
  // Thao tác đang chạy (lưu / tạo / hủy / kéo-thả / tắt cảnh báo) → khóa nút + hiện "Đang ..."
  const { run, isBusy } = useBusy();
  // Drag-and-drop reorder state
  const [cardDrag, setCardDrag] = useState(null); // { booking, startCol, startTop }
  const [dragConfirm, setDragConfirm] = useState(null); // { booking, fromStaff, fromTime, toStaff, toTime, toStaffId, newDate, newStart, newEnd }
  const [dragSaving, setDragSaving] = useState(false); // popup kéo-thả đang lưu → khóa các nút
  // Drag-to-create state
  const [dragInfo, setDragInfo] = useState(null); // { startY, currentY, staffId, staffName, columnEl }
  const [hoverInfo, setHoverInfo] = useState(null); // { staffId, y, colLeft, colWidth }
  const [sysSettings, setSysSettings] = useState({});
  const calendarRef = useRef(null);
  const moreMenuRef = useRef(null);
  const searchTimeoutRef = useRef(null);
  const searchSeqRef = useRef(0);
  const bookFormInitialRef = useRef(''); // form lúc mở modal tạo lịch (JSON) — so sánh để biết đã sửa chưa
  const gridRef = useRef(null);
  const nowLineRef = useRef(null);

  const notify = (msg) => {
    toast.success(msg || "Cập nhật thành công", {
      position: "bottom-right"
    });
  };

  useEffect(() => {
    loadInitialData();
  }, []);

  // Keep refs of current values to avoid stale closures in event listeners
  const currentDateRef = useRef(currentDate);
  const filterBranchRef = useRef(filterBranch);

  useEffect(() => {
    currentDateRef.current = currentDate;
  }, [currentDate]);

  useEffect(() => {
    filterBranchRef.current = filterBranch;
  }, [filterBranch]);

  // Form tạo lịch luôn theo chi nhánh đang xem (kể cả khi mở form trước lúc tải xong chi nhánh).
  // Cập nhật cả bản gốc để việc đổi chi nhánh không bị coi là "đã sửa form".
  useEffect(() => {
    setBookForm(f => formWithViewBranch(f, filterBranch));
    if (bookFormInitialRef.current) {
      bookFormInitialRef.current = JSON.stringify(formWithViewBranch(JSON.parse(bookFormInitialRef.current), filterBranch));
    }
  }, [filterBranch]);

  const [loadError, setLoadError] = useState(null);
  const [startError, setStartError] = useState(null); // chi nhánh / dịch vụ lúc mở app
  // 'yyyy-mm-dd|branchId' của ngày gần nhất đã tải xong (dùng để biết khi nào nhảy tới lịch được)
  const [loadedKey, setLoadedKey] = useState(null);
  // Câu trả lời nào được lên màn: một luật cho mọi lần tải, ở dayLoader.js
  const dayRef = useRef({});
  const [dayLoader] = useState(() => createDayLoader({
    full: view => dayRef.current.full(view),
    light: view => dayRef.current.light(view),
    show: (...args) => dayRef.current.show(...args),
    fail: (...args) => dayRef.current.fail(...args),
    busy: (...args) => dayRef.current.busy(...args),
    hold: () => heldRef.current,
    warn: err => console.warn('[bookings] Làm mới nền lỗi:', err?.message)
  }));
  const loadBookings = dayLoader.load;

  // Giữ kết quả làm mới nền lại tới khi gọi hàm trả về, nhiều nhất 3 giây (mạng chậm thì vẫn cập nhật)
  const heldRef = useRef(null);
  const holdRefresh = () => {
    let free;
    const held = new Promise((resolve) => { free = resolve; });
    const release = () => { clearTimeout(timer); if (heldRef.current === held) heldRef.current = null; free(); };
    const timer = setTimeout(release, 3000);
    heldRef.current = held;
    return release;
  };
  // Tin báo từ máy khác: chỉ tải lịch, không tải lại nhân viên / cài đặt / ca
  const refreshNews = () => { if (filterBranchRef.current) dayLoader.news(); };
  // Sau khi máy này lưu: câu trả lời đã hỏi trước đó không được lên màn nữa
  const refreshBookingsOnly = () => { dayLoader.saved(); refreshNews(); };

  useEffect(() => {
    dayLoader.open({ day: toDateStr(currentDate), branch: filterBranch });
    dayLoader.load();
  }, [currentDate, filterBranch]);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);

  // ---- Live Booking Updates (SSE dùng chung, đã xác thực) ----
  // 1 lệnh AI tạo nhóm 3 khách sinh ra nhiều sự kiện liên tiếp → gộp lại thành 1 lần tải (debounce 300ms)
  // thay vì bắn nhiều request cùng lúc (response về lệch thứ tự có thể hiển thị dữ liệu cũ).
  useEffect(() => {
    let debounceTimer = null;
    const scheduleRefresh = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        refreshNews();
      }, 300);
    };

    const unsubscribe = subscribeRealtime({
      'booking.created': scheduleRefresh,
      'booking.updated': scheduleRefresh,
      'booking.deleted': scheduleRefresh,
      'booking.hold': scheduleRefresh,
      'booking.hold_released': scheduleRefresh,
      'staff.order': scheduleRefresh, // máy khác vừa kéo đổi thứ tự người rảnh
      // Kết nối realtime bị đứt rồi nối lại → các sự kiện trong lúc đứt đã lỡ → tải lại lịch
      [REALTIME_RECONNECTED]: scheduleRefresh
    });

    return () => {
      unsubscribe();
      if (debounceTimer) clearTimeout(debounceTimer);
    };
  }, []); // Connect once on mount

  // ---- Nhảy tới lịch khi bấm thông báo (target đến từ AppUIContext) ----
  // Bước 1: chuyển sang đúng chi nhánh + ngày, giữ lại lịch cần tìm chờ dữ liệu của ngày đó tải xong.
  const [pendingGoto, setPendingGoto] = useState(null); // { bookingId, key: 'yyyy-mm-dd|branchId' }
  const suppressNowLineScrollRef = useRef(false);
  useEffect(() => {
    if (!gotoTarget) return;
    if (!gotoTarget.bookingId || !gotoTarget.bookingDate) {
      clearGotoTarget();
      return;
    }
    // Bấm thông báo của điện thoại lúc đang mở khay "Lịch mới": cất nháp rồi mới mở lịch
    if (gotoTarget.pushed && quickNew.open) closeQuickNew(liveDraft.current);
    let targetBranchId = gotoTarget.branchId;
    if (!targetBranchId && gotoTarget.branchName) {
      if (branches.length === 0) return; // chờ tải danh sách chi nhánh để dò theo tên
      const wanted = shortBranchName(gotoTarget.branchName);
      targetBranchId = branches.find(b => shortBranchName(b.name) === wanted)?.id;
    }
    const branchId = targetBranchId || filterBranchRef.current;
    if (branchId && branchId !== filterBranchRef.current) setFilterBranch(branchId);

    suppressNowLineScrollRef.current = true; // không tự cuộn tới vạch "bây giờ" đè lên việc cuộn tới lịch
    setLoadedKey(null); // chờ lần tải MỚI của ngày/chi nhánh đích, không dùng dữ liệu đang hiển thị
    setCurrentDate(new Date(gotoTarget.bookingDate + 'T00:00:00'));
    setPendingGoto({ bookingId: gotoTarget.bookingId, groupId: gotoTarget.groupId, key: `${gotoTarget.bookingDate}|${branchId || ''}` });
    clearGotoTarget();
  }, [gotoTarget, branches, clearGotoTarget]);

  // Điện thoại (#57): bấm thông báo thì mở thẳng Chỉnh lịch, hoặc Lịch nhóm. Khách được báo đã hủy mà nhóm còn thì mở lịch
  // của khách khác trong nhóm; lịch đã hủy không có trên Home nên phải hỏi lại máy chủ
  const openFromNotification = async ({ bookingId, groupId, key }) => {
    let target = bookings.find(b => b.id === bookingId) || (groupId && bookings.find(b => b.group_booking_id === groupId));
    if (!target) {
      const [day, branchId] = key.split('|');
      try { target = (await getBookingsRange(day, day, branchId || undefined)).find(b => b.id === bookingId); } catch (err) { phoneToast(cannotOpen(err.status)); return; }
    }
    if (target) openDetail(target, !!target.group_booking_id);
    else phoneToast(cannotOpen(404));
  };

  // Bước 2: dữ liệu của đúng ngày/chi nhánh đã tải và hiển thị → cuộn tới lịch + tô sáng 3 giây
  useEffect(() => {
    if (!pendingGoto || loading || loadedKey !== pendingGoto.key) return;
    const { bookingId } = pendingGoto;
    setPendingGoto(null);
    if (isMobile) { openFromNotification(pendingGoto); return; }
    // Thẻ gộp nhóm trên mobile chỉ mang id của lịch đầu → tìm thêm theo data-booking-ids
    const cardEl = document.getElementById(`booking-card-${bookingId}`)
      || document.querySelector(`[data-booking-ids~="${bookingId}"]`);
    if (!cardEl) {
      toast.info('Không tìm thấy lịch hẹn này trên màn hình (có thể đã bị hủy hoặc đổi sang ngày khác).');
      return;
    }
    cardEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    cardEl.classList.add('highlight-appointment');
    setTimeout(() => cardEl.classList.remove('highlight-appointment'), 3000);
  }, [pendingGoto, loading, loadedKey, bookings]);

  // --- Drag-to-create: global mousemove/mouseup ---
  useEffect(() => {
    if (!dragInfo) return;

    const handleMouseMove = (e) => {
      const colRect = dragInfo.columnEl.getBoundingClientRect();
      const rawY = e.clientY - colRect.top;
      const snappedY = Math.max(dragInfo.startY, Math.ceil(rawY / 25) * 25);
      // Chỉ cập nhật khi sang ô mới (trả về prev → không render lại)
      setDragInfo(prev => (prev && prev.currentY !== snappedY ? { ...prev, currentY: snappedY } : prev));
    };

    const handleMouseUp = () => {
      if (!dragInfo) return;
      const startTime = convertYToTime(dragInfo.startY);
      const endY = Math.max(dragInfo.startY + 25, dragInfo.currentY);
      const endTime = convertYToTime(endY);

      // Open modal with pre-populated times and staff
      const emp = employees.find(e => e.id === dragInfo.staffId);
      openBookingModal(toDateStr(currentDate), emp, startTime, endTime);
      setDragInfo(null);
      setHoverInfo(null);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [dragInfo, employees, currentDate]);

  // --- Card drag-and-drop reorder: global mousemove/mouseup ---
  useEffect(() => {
    if (!cardDrag) return;

    const handleMouseMove = (e) => {
      const cols = document.querySelectorAll('.cal-staff-column');
      let targetCol = null;
      for (const col of cols) {
        const rect = col.getBoundingClientRect();
        if (e.clientX >= rect.left && e.clientX <= rect.right) {
          targetCol = col;
          break;
        }
      }
      if (targetCol) {
        const rect = targetCol.getBoundingClientRect();
        const rawY = e.clientY - rect.top;
        const snappedY = Math.floor(rawY / ROW_HEIGHT) * ROW_HEIGHT;
        // Chỉ cập nhật khi sang cột / ô mới (trả về prev → không render lại)
        setCardDrag(prev => (
          prev && (prev.currentCol !== targetCol || prev.currentTop !== snappedY)
            ? { ...prev, currentCol: targetCol, currentTop: snappedY }
            : prev
        ));
      }
    };

    const handleMouseUp = () => {
      if (!cardDrag) return;
      const finalCol = cardDrag.currentCol || cardDrag.startCol;
      const finalTop = cardDrag.currentTop ?? cardDrag.startTop;
      const toStaffId = finalCol?.getAttribute('data-staff-id');
      const toStaffName = finalCol?.getAttribute('data-staff-name') || '';
      const fromStaffName = cardDrag.startCol?.getAttribute('data-staff-name') || '';

      const durationPx = cardDrag.heightPx;
      const newStart = convertYToTime(finalTop);
      const newEnd = convertYToTime(finalTop + durationPx);

      const origStartMin = timeToMinutes(cardDrag.booking.start_time);
      const origTop = (origStartMin - OPEN_HOUR * 60) / 60 * 100;
      const origStaffId = cardDrag.booking.employee_id || cardDrag.booking.employees?.id || UNASSIGNED_COLUMN_ID;

      // Check if actually moved
      if (Math.abs(finalTop - origTop) < 5 && toStaffId === origStaffId) {
        // Not moved — treat as click, open detail
        handleOpenDetail(cardDrag.booking);
      } else {
        // Show confirmation popup
        const fromStart = formatTime(cardDrag.booking.start_time);
        const fromEnd = formatTime(cardDrag.booking.end_time);
        const bk = cardDrag.booking;
        setDragConfirm({
          booking: bk,
          fromStaff: fromStaffName,
          fromTime: `${fromStart} — ${fromEnd}`,
          toStaff: toStaffName,
          toTime: `${formatTime(newStart)} — ${formatTime(newEnd)}`,
          toStaffId,
          newStart,
          newEnd,
          newDate: toDateStr(currentDate)
        });
      }
      setCardDrag(null);
    };

    window.addEventListener('mousemove', handleMouseMove, true);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove, true);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [cardDrag, currentDate, bookings]);

  useEffect(() => {
    if (!showCalendar) return;
    const handleOutside = (e) => {
      if (calendarRef.current && !calendarRef.current.contains(e.target)) {
        setShowCalendar(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [showCalendar]);

  useEffect(() => {
    if (!showDetailMore) return;
    const handleOutside = (e) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target)) {
        setShowDetailMore(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [showDetailMore]);

  const loadInitialData = async () => {
    setBranchesReady(false);
    setStartError(null);
    try {
      const [b, s, settingsData] = await Promise.all([getBranches(), getServices(), getSettings()]);
      setBranches(b);
      setServices(s);
      setSysSettings(settingsData || {});

      // Dùng dạng hàm: nếu trong lúc chờ đã chọn chi nhánh (VD bấm thông báo) thì không ghi đè về chi nhánh đầu
      if (b.length > 0) {
        setFilterBranch(prev => prev || b[0].id);
      }
    } catch (err) {
      console.error('[bookings] Không tải được chi nhánh/dịch vụ:', err);
      setStartError(describeError(err));
    } finally {
      setBranchesReady(true);
    }
  };

  const live = (rows, since) => ownSaves.apply(rows, since).filter(b => b.status !== 'cancelled');
  dayRef.current = {
    full: async ({ day, branch }) => {
      const since = ownSaves.mark();
      // Fetch bookings, employees, schedules AND latest settings
      const [rows, staff, schedules, settings] = await Promise.all([
        getBookingsRange(day, day, branch || undefined),
        branch ? getEmployees(branch) : Promise.resolve([]),
        getEmployeeSchedules({ date_from: day, date_to: day }),
        getSettings()
      ]);
      return { rows, since, staff, schedules, settings };
    },
    light: async ({ day, branch }) => {
      const since = ownSaves.mark();
      // Kèm cài đặt: mỗi lần thanh toán, máy chủ đưa nhân viên xuống cuối "Xếp Tour", mà Home xếp người rảnh theo đó
      const [rows, settings] = await Promise.all([getBookingsRange(day, day, branch), getSettings().catch(() => null)]);
      return { rows, since, settings };
    },
    show: ({ day, branch }, data, { list, staff }) => {
      setLoadError(null);
      setLoadedKey(dayKey(day, branch));
      if (list) showBookings(live(data.rows, data.since));
      if (!staff) {
        if (list && data.settings) setSysSettings(data.settings);
        return;
      }
      setSysSettings(data.settings || {});
      // Sort employees by tour order if exists
      const savedOrder = data.settings ? data.settings[`tour_order_${branch}`] : null;
      const sortedEmployees = data.staff.filter(e => e.is_active);
      if (savedOrder && Array.isArray(savedOrder)) {
        sortedEmployees.sort((a, b) => {
          const idxA = savedOrder.indexOf(a.id);
          const idxB = savedOrder.indexOf(b.id);
          if (idxA === -1 && idxB === -1) return 0;
          if (idxA === -1) return 1;
          if (idxB === -1) return -1;
          return idxA - idxB;
        });
      }
      setEmployees(sortedEmployees);
      setEmployeeSchedules(data.schedules);
    },
    fail: (err, { day, branch }) => {
      console.error('[bookings] Không tải được lịch hẹn:', err);
      // Không để lại dữ liệu của ngày/chi nhánh trước dưới tiêu đề mới → xóa và hiện thông báo lỗi + nút thử lại
      setBookings([]);
      setEmployees([]);
      setEmployeeSchedules([]);
      setLoadError(describeError(err));
      setLoadedKey(dayKey(day, branch));
    },
    busy: (on, { retry } = {}) => {
      setLoading(on);
      if (on) setLoadError(null);
      if (retry) setLoadedKey(null); // thử lại sau lỗi: chưa có gì để giữ trên màn
    }
  };

  // Kéo xuống để tải lại, trên Home và các màn chọn. Lỗi thì ném ra: vạch tải không chạy đầy và có thông báo
  const refreshDay = async () => {
    if (branches.length && filterBranch) { await dayLoader.pull(); return; }
    await Promise.all([loadInitialData(), loadBookings()]); // mở app mà chưa tải được gì
    if (dayLoader.failed()) throw new Error('chưa tải được');
  };
  // Dịch vụ vừa bị xóa vẫn giữ lại ở dạng đã tắt: lịch đang chọn dịch vụ đó không mất tên, giá
  const refreshServices = async () => {
    const fresh = await getServices();
    setServices(old => [...fresh, ...old.filter(s => !fresh.some(f => f.id === s.id)).map(s => ({ ...s, is_active: false }))]);
  };

  const handleRetryLoad = () => {
    if (branches.length === 0) loadInitialData();
    loadBookings();
  };

  // Navigation
  const goToday = () => {
    setCurrentDate(getLogicalDate());
  };
  useEffect(() => {
    // Đang nhảy tới một lịch từ thông báo → để việc cuộn tới lịch đó quyết định vị trí
    if (suppressNowLineScrollRef.current) {
      suppressNowLineScrollRef.current = false;
      return;
    }
    if (toDateStr(currentDate) === todayStr) {
      const timer = setTimeout(() => {
        nowLineRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [currentDate]);
  const goPrev = () => {
    const d = new Date(currentDate);
    d.setDate(d.getDate() - 1);
    setCurrentDate(d);
  };
  const goNext = () => {
    const d = new Date(currentDate);
    d.setDate(d.getDate() + 1);
    setCurrentDate(d);
  };

  // Các lịch cùng nhóm khách (cùng group_booking_id) đang hiển thị trong ngày, kể cả chính lịch đó; khách đặt đứng đầu
  const getGroupMembers = (booking) => (
    booking?.group_booking_id ? groupOrder(bookingsRef.current.filter(b => b.group_booking_id === booking.group_booking_id)) : []
  );

  // Backend báo SCOPE_REQUIRED (lịch thuộc nhóm đổi field áp cho cả nhóm: ngày / giờ, chi nhánh, dịch vụ, ghi chú,
  // khách đặt; check-in) → hỏi, "Cả nhóm" là nút mặc định.
  // action = việc đang hỏi, VD "Check-in". Trả 'group' / 'booking' / null (không lưu)
  const askScope = async (groupSize, action = 'Áp dụng thay đổi') => {
    const choice = await confirmDialog({
      title: 'Lịch nhóm',
      message: `Lịch này thuộc nhóm ${groupSize} khách. ${action} cho cả nhóm hay chỉ khách này?`,
      confirmText: `Cả nhóm (${groupSize})`,
      altText: 'Chỉ khách này',
      cancelText: 'Không lưu'
    });
    if (!choice) return null;
    return choice === true ? 'group' : 'booking';
  };

  const notifySaved = (saved, fallbackMsg) => {
    const movedSiblings = saved?.group_updated_ids?.length || 0;
    notify(movedSiblings > 0 ? `Đã cập nhật cả nhóm ${movedSiblings + 1} khách!` : fallbackMsg);
    if (saved?.group_failed_count > 0) {
      toast.warn(`Có ${saved.group_failed_count} lịch trong nhóm chưa cập nhật được, vui lòng kiểm tra lại.`);
    }
  };

  // Hủy = status cancelled. Gửi scope khi đã biết; lịch thuộc nhóm mà backend vẫn báo SCOPE_REQUIRED
  // (VD khách cùng nhóm không hiện trên màn hình) → hỏi "Hủy cả nhóm / Chỉ khách này" rồi gửi lại. null = không hủy
  const cancelConfirmingScope = async (id, scope, base) => {
    try {
      return await cancelBooking(id, { scope, base });
    } catch (err) {
      if (err?.status !== 409 || err.data?.code !== 'SCOPE_REQUIRED' || scope) throw err;
      const choice = await confirmDialog({
        title: 'Hủy lịch nhóm',
        message: `Lịch này thuộc nhóm ${err.data.group_size} khách. Hủy cả nhóm hay chỉ khách này?`,
        confirmText: `Hủy cả nhóm (${err.data.group_size})`,
        altText: 'Chỉ khách này',
        cancelText: 'Không',
        danger: true
      });
      if (!choice) return null;
      return await cancelBooking(id, { scope: choice === true ? 'group' : 'booking', base });
    }
  };

  // Khách sẽ bị hủy khi "Hủy cả nhóm" (backend bỏ qua khách đã đến / đã hoàn thành)
  const cancellableMembers = (members) => members.filter(b => !['arrived', 'completed'].includes(b.status));

  const notifyCancelled = (result) => {
    const count = result?.cancelled_ids?.length || 1;
    notify(count > 1 ? `Đã hủy cả nhóm ${count} khách!` : 'Đã hủy lịch hẹn thành công!');
  };

  const handleCancel = (id) => run('cancelFlow', async () => {
    const booking = bookings.find(b => b.id === id) || detailModal;
    // "Hủy cả nhóm" bỏ qua khách đã đến / đã xong → chỉ đếm khách sẽ bị hủy; không còn ai khác để hủy cùng thì hỏi như lịch lẻ
    const cancellable = cancellableMembers(getGroupMembers(booking));
    const groupSize = cancellable.some(b => b.id !== id) ? cancellable.length : 0;

    let scope;
    if (groupSize > 1 && detailGroupMode && detailModal?.id === id) {
      if (!(await confirmDialog({ message: `Hủy lịch cho cả nhóm ${groupSize} khách?`, confirmText: `Hủy cả nhóm (${groupSize})`, cancelText: 'Không', danger: true }))) {
        return;
      }
      scope = 'group';
    } else if (groupSize > 0) {
      const choice = await confirmDialog({
        title: 'Hủy lịch nhóm',
        message: `Lịch này thuộc nhóm ${groupSize} khách. Hủy cả nhóm hay chỉ khách này?`,
        confirmText: `Hủy cả nhóm (${groupSize})`,
        altText: 'Chỉ khách này',
        cancelText: 'Không',
        danger: true
      });
      if (!choice) return;
      scope = choice === true ? 'group' : 'booking';
    } else if (!(await confirmDialog({ message: 'Bạn có chắc muốn hủy lịch hẹn này?', confirmText: 'Hủy lịch', cancelText: 'Không', danger: true }))) {
      return;
    }

    await run('cancel', async () => {
      try {
        const result = await cancelConfirmingScope(id, scope, booking && seenBase.statuses(booking, getGroupMembers(booking)));
        if (!result) return;
        notifyCancelled(result);
        loadBookings();
        setDetailModal(null);
        setShowDetailMore(false);
      } catch (err) {
        toast.error(err.message);
        if (needsReload(err)) reloadNewest();
      }
    });
  });

  const handleDragStart = (e, emp) => {
    // Don't start drag if clicking on a booking card
    if (e.target.closest('.cal-booking-card')) return;
    e.preventDefault();
    const col = e.currentTarget;
    const rect = col.getBoundingClientRect();
    const rawY = e.clientY - rect.top;
    const snappedY = Math.floor(rawY / ROW_HEIGHT) * ROW_HEIGHT;

    setDragInfo({
      startY: snappedY,
      currentY: snappedY + ROW_HEIGHT,
      staffId: emp.id,
      staffName: emp.name,
      columnEl: col
    });
  };

  const handleColumnHover = (e, emp) => {
    if (dragInfo || cardDrag) return; // Don't show ghost while dragging

    // Hide indicator when hovering over an existing booking card
    if (e.target.closest('.cal-booking-card')) {
      setHoverInfo(null);
      return;
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const gridRect = gridRef.current?.getBoundingClientRect();
    if (!gridRect) return;
    const rawY = e.clientY - rect.top;
    const snappedY = Math.floor(rawY / ROW_HEIGHT) * ROW_HEIGHT;
    const colLeft = rect.left - gridRect.left;
    const colWidth = rect.width;

    // Chỉ cập nhật khi chuột sang ô 15 phút / cột khác. Trả về `prev` → React bỏ qua render,
    // tránh render lại cả lưới lịch ở mỗi pixel rê chuột.
    setHoverInfo(prev => (
      prev && prev.staffId === emp.id && prev.y === snappedY && prev.colLeft === colLeft && prev.colWidth === colWidth
        ? prev
        : { staffId: emp.id, y: snappedY, colLeft, colWidth, time: convertYToTime(snappedY) }
    ));
  };

  // --- Card drag-and-drop: start ---
  const handleCardDragStart = (e, booking) => {
    e.stopPropagation();
    e.preventDefault();

    // Disable drag/click for guest slot holds
    if (isHoldBooking(booking)) return;

    const card = e.currentTarget;
    const col = card.closest('.cal-staff-column');
    if (!col) return;

    const startMin = timeToMinutes(booking.start_time);
    const endMin = timeToMinutes(booking.end_time);
    const top = (startMin - OPEN_HOUR * 60) / 60 * 100;
    const height = (endMin - startMin) / 60 * 100;

    setCardDrag({
      booking,
      startCol: col,
      startTop: top,
      currentCol: col,
      currentTop: top,
      heightPx: height
    });
  };

  // Tạo / sửa / kéo thả / check-in: backend báo vướng mắc (409 BOOKING_CONFLICT: NV bận, ngoài ca, hết giường,
  // không còn ai rảnh) → liệt kê đủ lý do, hỏi "Vẫn lưu?" rồi gọi lại với allowConflict = true.
  // save(allowConflict) → Promise. Trả về kết quả đã lưu, hoặc null nếu người dùng chọn không lưu.
  const saveConfirmingConflict = async (save) => {
    try {
      return await save(false);
    } catch (err) {
      if (err?.status !== 409 || err.data?.code !== 'BOOKING_CONFLICT') throw err;
      // Dời cả nhóm: backend ghi kèm guest_name → nói rõ vướng mắc của khách nào
      const reasons = [...new Set((err.data.conflicts || []).map(c => {
        const reason = c.message || `${c.customer_name}: ${formatTime(c.start_time)} - ${formatTime(c.end_time)}`;
        return c.guest_name ? `${c.guest_name}: ${reason}` : reason;
      }))];
      const keepSaving = await confirmDialog({
        title: 'Cần xác nhận',
        message: `${reasons.map(r => `• ${r}`).join('\n')}\n\nVẫn lưu?`,
        confirmText: 'Vẫn lưu',
        cancelText: 'Không lưu'
      });
      if (!keepSaving) return null;
      return await save(true);
    }
  };

  // Sửa / kéo thả: lịch thuộc nhóm đổi ngày / giờ → backend báo 409 SCOPE_REQUIRED (kèm group_size) → hỏi
  // "Cả nhóm / Chỉ khách này" rồi gửi lại kèm scope. Backend quyết định khi nào cần hỏi, dashboard không tự đoán.
  const updateBookingConfirmingConflict = async (id, payload) => {
    try {
      return await saveConfirmingConflict(allow => updateBooking(id, allow ? { ...payload, allow_conflict: true } : payload));
    } catch (err) {
      if (err?.status !== 409 || err.data?.code !== 'SCOPE_REQUIRED' || payload.scope) throw err;
      const scope = await askScope(err.data.group_size);
      if (!scope) return null;
      return await updateBookingConfirmingConflict(id, { ...payload, scope });
    }
  };

  const handleDragConfirm = () => run('dragConfirm', async () => {
    if (!dragConfirm) return;
    setDragSaving(true);
    try {
      const bk = dragConfirm.booking;
      const saved = await updateBookingConfirmingConflict(bk.id, {
        service_id: bk.service_id || bk.services?.id,
        branch_id: bk.branch_id || bk.branches?.id,
        employee_id: dragConfirm.toStaffId === UNASSIGNED_COLUMN_ID ? null : dragConfirm.toStaffId,
        start_time: dragConfirm.newStart,
        end_time: dragConfirm.newEnd,
        booking_date: dragConfirm.newDate,
        base: seenBase.list(bk, getGroupMembers(bk))
      });
      if (saved) {
        seenBase.landed(bk, saved);
        notifySaved(saved, 'Đã cập nhật lịch hẹn!');
        loadBookings();
      }
    } catch (err) {
      toast.error('Lỗi: ' + err.message);
      if (needsReload(err)) reloadNewest();
    }
    setDragConfirm(null);
    setDragSaving(false);
  });

  // Đang lưu thay đổi kéo-thả → không cho đóng popup (bấm ra ngoài / Esc / "Hủy, giữ nguyên")
  const handleDragCancel = () => {
    if (isBusy('dragConfirm')) return;
    setDragConfirm(null);
  };

  // ---- Booking Modal Logic ----
  const openBookingModal = (preDate, preEmployee, preStartTime, preEndTime) => {
    const branchId = filterBranch || branches[0]?.id || '';
    if (branchId && branchId !== filterBranch) setFilterBranch(branchId); // lịch luôn hiện chi nhánh của form
    const initialForm = {
      branch_id: branchId,
      service_id: '', service_ids: [], num_guests: 1,
      customer_id: '',
      customer_name: '', customer_phone: '', customer_email: '',
      service_search: '',
      employee_search: preEmployee ? preEmployee.name : '',
      employee_id: preEmployee ? preEmployee.id : '',
      booking_date: preDate || toDateStr(new Date()),
      start_time: preStartTime || '--:--',
      end_time: preEndTime || '--:--',
      notes: ''
    };
    setBookForm(initialForm);
    bookFormInitialRef.current = JSON.stringify(initialForm); // để biết form đã bị sửa chưa khi đóng
    setCustomerView('default');
    setSelectedService(null);
    setModalOpen(true);
  };

  // Điện thoại: + ở Home, hoặc bấm nhân viên đang rảnh → "Lịch mới" gõ tắt (#55)
  const [quickNew, setQuickNew] = useState({ open: false, stage: 'full' });
  // Các nháp của Lịch mới đang chờ (khay đã đóng): chỉ trên máy này, tự mất sau 5 phút. { sid, title, note, set, agreed, viewDate, branch, until }
  // Mỗi khay một nháp: lưu hoặc bỏ lịch này không đụng tới nháp của lịch khác
  const [quickDrafts, setQuickDrafts] = useState(() => keptDrafts(tabStore(), Date.now()));
  const waitingDrafts = useRef(quickDrafts);
  const liveDraft = useRef(null); // chữ trong khay đang mở, cất cùng để trang tải lại vẫn còn
  const openSid = useRef(null); // khay nào đang mở
  const storeDrafts = () => keepDraft(tabStore(), [liveDraft.current, ...waitingDrafts.current].filter(Boolean));
  const changeDrafts = (change) => { waitingDrafts.current = change(waitingDrafts.current); setQuickDrafts(waitingDrafts.current); storeDrafts(); };
  useEffect(() => {
    if (!quickDrafts.length) return undefined;
    const next = Math.min(...quickDrafts.map(d => d.until));
    const id = setTimeout(() => changeDrafts(list => list.filter(d => Date.now() < d.until)), Math.max(0, next - Date.now()));
    return () => clearTimeout(id);
  }, [quickDrafts]); // eslint-disable-line react-hooks/exhaustive-deps
  const quickDraft = quickDrafts.find(d => draftAlive(d, filterBranch, Date.now())) || null;
  const loadBeds = () => (bedsCacheRef.current[filterBranch] ||= getBeds(filterBranch).catch(() => []));
  // Bấm + thì mở lại nháp; bấm một nhân viên đang rảnh là lịch mới cho người đó, nháp vẫn chờ
  const openQuickNew = (employee) => {
    loadBeds(); // giường tải sẵn, mở màn chọn là có ngay
    const draft = employee ? null : waitingDrafts.current.find(d => draftAlive(d, filterBranch, Date.now())); // xét lúc bấm: có thể vừa hết 5 phút
    if (draft) { liveDraft.current = draft; changeDrafts(list => withoutDraft(list, draft.sid)); }
    openSid.current = draft?.sid || `${Date.now()}${Math.random()}`;
    setQuickNew({ open: true, stage: 'full', date: toDateStr(currentDate), employee, draft, sid: openSid.current });
  };
  const closeQuickNew = (draft) => {
    setQuickNew(s => ({ ...s, open: false }));
    liveDraft.current = null;
    openSid.current = null;
    changeDrafts(list => (draft ? putDraft(list, stampDraft(draft)) : withoutDraft(list, quickNew.sid)));
  };
  const stampDraft = draft => ({ ...draft, sid: quickNew.sid, branch: filterBranch, until: Date.now() + DRAFT_MS });
  // Chữ trong khay đổi: cất nháp; thông báo "Thử lại" của chính lịch này hết đúng thì tắt, của lịch khác thì để yên
  const keepQuick = (draft) => {
    liveDraft.current = draft && stampDraft(draft);
    storeDrafts();
    const said = quickToasts.current.get(quickNew.sid);
    if (said && said.text !== draftText(draft)) dropQuickToast(quickNew.sid);
  };
  const freshBeds = async (branchId) => { const beds = await getBeds(branchId || undefined); bedsCacheRef.current[branchId] = beds; return beds; };
  // fresh: kéo để tải lại → hỏi lại máy chủ cả ngày đang hiện trên Home
  const loadQuickDay = async (date, fresh = false) => {
    const loaded = !fresh && date === toDateStr(currentDate); // ngày Home đang hiện → dùng luôn dữ liệu đã tải
    const [rows, scheds, beds] = await Promise.all([
      loaded ? bookings : getBookingsRange(date, date, filterBranch || undefined),
      loaded ? employeeSchedules : getEmployeeSchedules({ date_from: date, date_to: date }), fresh ? freshBeds(filterBranch) : loadBeds()
    ]);
    return { bookings: (rows || []).filter(b => b.status !== 'cancelled'), schedules: scheds || [], beds: (beds || []).filter(b => b.branch_id === filterBranch),
      hours: dayHours(branches.find(b => b.id === filterBranch)?.opening_hours, date) };
  };
  // Thông báo "Thử lại" của lần tạo lịch chưa thành: giữ tới khi bấm, vuốt đi, sửa chữ trong khay hoặc lưu được
  const quickToasts = useRef(new Map()); // sid → { id, text }
  const draftText = d => JSON.stringify(d && [d.title.text.trim(), d.title.off, d.note.trim(), d.set, d.agreed]);
  const dropQuickToast = (sid) => { const said = quickToasts.current.get(sid); if (said) phoneToast.dismiss(said.id); quickToasts.current.delete(sid); };
  const quickFailed = (q, still, sid) => (err) => {
    if (!still()) return; // đã đăng xuất: không nói tên khách với người sau
    const text = newBookingProblem(err, q.customer?.name || q.name);
    dropQuickToast(sid);
    if (!canRetry(err)) { phoneToast(text); return; }
    const own = [liveDraft.current, ...waitingDrafts.current].find(d => d?.sid === sid) || null;
    const said = { id: `quicknew-${sid}-${Date.now()}`, text: draftText(own) };
    quickToasts.current.set(sid, said);
    phoneToast(text, { toastId: said.id, autoClose: false, actionLabel: 'Thử lại', onAction: () => { if (still()) createQuick(q, true); } });
  };
  const quickSaved = (q, sent, sid) => (saved) => {
    savedSids.current.add(sid);
    dropQuickToast(sid);
    // "Thử lại" bấm lúc khay đã đóng, hoặc đang gõ lịch khác: chỉ khay và nháp của lịch này là xong
    const other = !!openSid.current && openSid.current !== sid;
    if (!other) { liveDraft.current = null; openSid.current = null; }
    setQuickNew(s => (s.sid === sid ? { ...s, open: false } : s));
    changeDrafts(list => withoutDraft(list, sid));
    const first = [saved].flat()[0];
    const asked = { guests: q.guests, staff: q.team || [q.staffId], services: q.perGuest || Array(q.guests).fill(q.serviceIds), arrived: !!q.arrived };
    if (first?.id && (sent.edited || !savedAsAsked(asked, saved))) { // đã lưu nhưng khác lúc bấm → mở đúng lịch đó để sửa, như khi bấm một thông báo
      phoneToast(sent.edited ? 'Lịch bạn bấm lúc nãy đã lưu rồi, trước khi sửa. Xem lại nhé' : 'Đã lưu, nhưng khác với bạn chọn. Xem lại nhé');
      if (other) return true; // đang gõ lịch khác: không kéo người dùng đi
      setLoadedKey(null);
      setCurrentDate(new Date(`${first.booking_date}T00:00:00`));
      setPendingGoto({ bookingId: first.id, groupId: first.group_booking_id, key: dayKey(first.booking_date, filterBranch) });
      return true;
    }
    const release = holdRefresh(); // tin báo lịch mới tới lúc khay còn đang xuống: chờ, để dòng mới vào một lần
    // Khay xuống xong mới đưa lịch mới vào: các dòng khác nhường chỗ, dòng mới mờ dần vào
    const day = toDateStr(currentDate);
    setTimeout(async () => {
      dayLoader.saved();
      const ticket = dayLoader.ticket();
      const rows = await getBookingsRange(day, day, filterBranch || undefined).catch(() => null);
      const same = toDateStr(currentDateRef.current) === day && filterBranchRef.current === filterBranch; // có thể đã đổi ngày / chi nhánh
      if (rows && same && dayLoader.accept(ticket)) slideHome(() => showBookings(rows.filter(b => b.status !== 'cancelled')));
      release();
      if (!rows) refreshBookingsOnly();
    }, 350);
    return true;
  };
  const creating = useRef(null); // lần tạo lịch đang chạy
  const savedSids = useRef(new Set()); // khay đã lưu xong: "Thử lại" còn chờ của khay đó thì thôi
  // later: "Thử lại" bấm lúc lịch khác còn đang lưu → gửi ngay sau lịch đó, không bỏ qua
  const createQuick = async (q, later = false) => {
    const holdId = services.find(s => normalize(s.name).includes(PLACEHOLDER_NORMALIZED))?.id;
    const perGuest = guestServices(q.perGuest, q.guests, holdId);
    const known = bookingsRef.current.map(b => b.id), sid = quickNew.sid;
    const sent = { edited: false }; // lần trước chưa rõ, nay thấy đã lưu, mà chữ đã sửa
    // Đăng xuất hoặc đổi người trong lúc chờ → bỏ: không gửi, không hỏi, không báo gì cho người sau
    const user = signedInUser(), round = signOuts();
    const still = () => signedInUser() === user && signOuts() === round;
    const stop = () => { if (!still()) throw Object.assign(new Error('đã đổi người'), { status: 401 }); }; // như máy chủ từ chối: không gửi, không nhớ lại
    while (later && creating.current) await creating.current;
    if (!still() || savedSids.current.has(sid)) return undefined;
    const save = async (form) => {
      stop();
      const r = await sendNewBooking(form, signal => { stop(); return createBooking(form, { signal }); }, known, sid).finally(stop);
      sent.edited = !!r.edited;
      return r.saved;
    };
    const job = run('create', () => submitBooking({
      branch_id: filterBranch, service_id: q.serviceIds[0] || '', service_ids: q.serviceIds, num_guests: q.guests,
      customer_id: q.customer?.id || '', customer_name: q.customer?.name || q.name, customer_phone: q.customer?.phone || '', customer_email: '',
      employee_id: q.staffId, booking_date: q.date, start_time: q.start, end_time: q.end, notes: q.notes,
      ...(q.team ? { guest_staff: q.team } : {}), // nhân viên của từng khách, theo thứ tự; khách thiếu thì máy chủ tự xếp
      ...(perGuest ? { guest_services: perGuest } : {}), // dịch vụ của từng khách khi khác nhau
      ...(q.arrived ? { arrived: true } : {}) // khách lạ đã có dịch vụ và nhân viên: máy chủ lưu thẳng "Đã tới" (khách đầu của nhóm)
    }, quickSaved(q, sent, sid), { save, failed: quickFailed(q, still, sid) }));
    const ended = job.catch(() => {}).then(() => { if (creating.current === ended) creating.current = null; });
    creating.current ??= ended;
    return job;
  };

  const handleDuplicate = () => {
    if (!detailModal || !detailEdit) return;

    // Copy data from detailEdit
    const service = services.find(s => s.id === detailEdit.service_id);
    // const employee = employees.find(e => e.id === detailEdit.employee_id);

    const initialForm = {
      branch_id: detailEdit.branch_id,
      service_id: detailEdit.service_id,
      num_guests: 1,
      customer_id: detailEdit.customer_id,
      customer_name: detailEdit.customer_name, // như nhân viên đang thấy: có tên riêng thì chép tên riêng (chủ 30/12)
      customer_phone: detailEdit.customer_phone,
      customer_email: detailEdit.customer_email,
      customer_habits: detailEdit.customer_habits,
      service_search: service?.name || '',
      employee_search: copiedStaffName(detailEdit),
      employee_id: detailEdit.employee_id,
      // Nhân viên chép theo lịch cũ: app tự xếp thì vẫn là tự xếp, tới khi chọn người trong form (#52)
      employee_picked: detailModal.employee_picked === true || detailEdit.employee_id !== detailModal.employee_id,
      booking_date: detailEdit.booking_date,
      start_time: detailEdit.start_time,
      end_time: detailEdit.end_time,
      notes: detailEdit.notes || ''
    };
    setBookForm(initialForm);
    bookFormInitialRef.current = JSON.stringify(initialForm);
    // Lịch chuyển sang chi nhánh của lịch được nhân bản
    if (detailEdit.branch_id && detailEdit.branch_id !== filterBranch) setFilterBranch(detailEdit.branch_id);

    setCustomerView('selected');

    setSelectedService(service);
    setDetailModal(null);
    setModalOpen(true);
    setShowDetailMore(false);
  };

  // ---- Đóng modal (Esc / bấm ra ngoài) ----
  const clearSuggestions = () => setSearchSuggestions({ type: null, data: [], loading: false });

  // Đóng popover bên trong trước (lịch chọn ngày, gợi ý tìm kiếm, menu "..."), rồi mới đóng modal
  const closeInnerPopover = () => {
    if (showCalendar) { setShowCalendar(false); return true; }
    if (searchSuggestions.type) { clearSuggestions(); return true; }
    if (showDetailMore) { setShowDetailMore(false); return true; }
    return false;
  };

  const handleDetailModalEscape = () => {
    if (!closeInnerPopover()) setDetailModal(null);
  };

  // Modal tạo lịch: form đã bị sửa → hỏi trước khi bỏ (bấm ra ngoài / Esc). Nút X vẫn đóng ngay.
  const requestCloseBookModal = async () => {
    const dirty = JSON.stringify(bookForm) !== bookFormInitialRef.current;
    if (dirty && !(await confirmDialog({
      message: 'Lịch đang nhập chưa được lưu. Bỏ lịch này?',
      confirmText: 'Bỏ lịch',
      cancelText: 'Tiếp tục nhập',
      danger: true
    }))) return;
    setModalOpen(false);
  };

  const handleBookModalEscape = () => {
    if (!closeInnerPopover()) requestCloseBookModal();
  };

  const detailModalRef = useModalA11y(!!detailModal, handleDetailModalEscape);
  const bookModalRef = useModalA11y(modalOpen, handleBookModalEscape);
  const dragConfirmRef = useModalA11y(!!dragConfirm, handleDragCancel);


  const handleBookFormServiceChange = (service) => {
    if (!service) {
      setSelectedService(null);
      setBookForm(f => ({ ...f, service_id: '', service_ids: [], end_time: '' }));
      return;
    }
    setSelectedService(service);
    setBookForm(f => {
      const newEndTime = calculateEndTime(f.start_time, service.duration_minutes);
      return {
        ...f,
        service_id: service.id,
        service_ids: [],
        service_search: service.name,
        end_time: newEndTime
      };
    });
  };

  // "Lịch mới" trên điện thoại chọn nhiều dịch vụ (#40): dịch vụ đầu = service_id, giờ kết thúc theo tổng thời lượng
  const handleBookFormServiceIds = (ids) => {
    const byId = id => services.find(s => s.id === id);
    setSelectedService(byId(ids[0]) || null);
    setBookForm(f => ({ ...f, ...pickNewServices(ids, byId, f.start_time) }));
  };

  const handleGenericSearch = (type, val, isDetail = false) => {
    const fieldMap = {
      customer: 'customer_name',
      service: 'service_search',
      employee: 'employee_search'
    };
    const field = fieldMap[type];
    const setter = isDetail ? setDetailEdit : setBookForm;
    const currentState = isDetail ? detailEdit : bookForm;

    setter(prev => ({
      ...prev,
      [field]: val,
      ...(type === 'customer' ? { customer_id: '', customer_search: val, customer_phone: '', customer_email: '', customer_habits: '' } : {})
    }));

    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);

    const searchVal = normalize(val);

    setSearchSuggestions(prev => ({ ...prev, type, loading: true }));
    searchTimeoutRef.current = setTimeout(async () => {
      const seq = ++searchSeqRef.current;
      try {
        let results = [];
        if (type === 'customer') {
          results = await getCustomers(val);
        } else if (type === 'service') {
          const filtered = services.filter(s => {
            if (!s.is_active) return false;
            const nameNorm = normalize(s.name);
            const descNorm = normalize(s.description);

            // 1. Direct match in name or description
            if (nameNorm.includes(searchVal) || descNorm.includes(searchVal)) return true;

            // 2. Dynamic shortcode match (first letters of each word)
            const words = s.name.trim().split(/\s+/).filter(Boolean);
            const shortcode = words.map(w => normalize(w.charAt(0))).join('');
            if (shortcode.includes(searchVal)) return true;

            return false;
          });

          // Dynamic grouping by category from database
          const categories = [...new Set(services.map(s => s.category).filter(Boolean))];

          const grouped = [];
          categories.forEach(cat => {
            const catServices = filtered.filter(s => s.category === cat);
            if (catServices.length > 0) {
              grouped.push({ isHeader: true, name: cat });
              grouped.push(...catServices);
            }
          });

          // Others
          const otherServices = filtered.filter(s => !s.category);
          if (otherServices.length > 0) {
            grouped.push({ isHeader: true, name: 'Khác' });
            grouped.push(...otherServices);
          }
          results = grouped;
        } else if (type === 'employee') {
          const emps = await getEmployees(currentState.branch_id || filterBranch);
          let active = emps.filter(e => e.is_active);

          if (currentState.booking_date) {
            // Filter by schedule
            const schedules = await getEmployeeSchedules({
              date_from: currentState.booking_date,
              date_to: currentState.booking_date
            });
            const availableIds = (schedules || [])
              .filter(s => !s.is_day_off)
              .map(s => s.employee_id);

            active = active.filter(e => availableIds.includes(e.id));
          }

          // Sort by tour order
          const tourKey = `tour_order_${currentState.branch_id || filterBranch}`;
          const tourOrder = sysSettings[tourKey] || [];

          results = active.sort((a, b) => {
            const idxA = tourOrder.indexOf(a.id);
            const idxB = tourOrder.indexOf(b.id);
            if (idxA === -1 && idxB === -1) return 0;
            if (idxA === -1) return 1;
            if (idxB === -1) return -1;
            return idxA - idxB;
          }).filter(e => normalize(e.name).includes(searchVal));
        }
        // Gõ tiếp trong lúc chờ → đã có lượt tìm mới hơn, bỏ kết quả cũ (tránh gợi ý nhảy về từ khóa cũ)
        if (seq !== searchSeqRef.current) return;
        setSearchSuggestions({ type, data: results, loading: false });
      } catch (err) {
        if (seq !== searchSeqRef.current) return;
        console.warn('[bookings] Tìm gợi ý lỗi:', err?.message);
        setSearchSuggestions(prev => ({ ...prev, loading: false }));
      }
    }, 300);
  };

  // Kết quả tìm khách thiếu SĐT / email / thói quen: tải đủ hồ sơ rồi mới cho sửa các ô đó
  const loadPicked = async (picked) => {
    if (!missingFields(picked).length) return;
    const full = await within(12000, () => getCustomer(picked.id)).catch(() => null);
    setDetailEdit(prev => fillCustomer(prev, picked.id, full));
  };

  const handleSelectSuggestion = (type, item, isDetail = false) => {
    const setter = isDetail ? setDetailEdit : setBookForm;
    if (type === 'customer') {
      if (item === 'new') {
        const currentState = isDetail ? detailEdit : bookForm;
        const query = currentState.customer_name;
        const isPhone = /^\d+$/.test(query);
        setter(prev => ({
          ...prev,
          customer_id: '',
          customer_name: isPhone ? '' : query,
          customer_phone: isPhone ? query : '',
          customer_email: '', customer_habits: '' // không mang của khách vừa chọn trước đó sang khách mới
        }));
        if (!isDetail) setCustomerView('creating');
        else setDetailCustomerView('creating');
      } else {
        // Ô nào kết quả tìm không có (SĐT, email, thói quen) thì không coi là trống: cùng khách của lịch → lấy bản của lịch
        const known = isDetail && detailModal?.customers?.id === item.id ? detailModal.customers : {};
        const picked = { ...known, ...Object.fromEntries(Object.entries(item).filter(([, v]) => v !== undefined)) };
        setter(prev => ({
          ...prev,
          customer_id: item.id,
          customer_name: item.name,
          customer_phone: picked.phone || '',
          customer_email: picked.email || '',
          customer_habits: picked.habits || '',
          customer_picked: picked,
          customer_unread: null,
          customer_search: item.name
        }));
        if (!isDetail) setCustomerView('selected');
        else {
          setDetailCustomerView('selected');
          loadPicked(picked);
        }
      }
    } else if (type === 'service') {
      if (isDetail) {
        setDetailEdit(f => {
          const newEndTime = calculateEndTime(f.start_time, item.duration_minutes);
          return {
            ...f,
            service_id: item.id,
            service_search: item.name,
            end_time: newEndTime
          };
        });
      } else {
        handleBookFormServiceChange(item);
      }
    } else if (type === 'employee') {
      setter(prev => ({
        ...prev,
        employee_id: item.id,
        employee_picked: true,
        employee_search: item.name
      }));
    }
    setSearchSuggestions({ type: null, data: [], loading: false });
  };

  const formState = useRef(null);
  formState.current = bookForm;
  const handleBookSubmit = (e) => {
    e.preventDefault();
    // Khóa ngay từ đầu (kể cả bước tìm "Khách lạ") → bấm "Tạo" liên tục không sinh nhiều lịch trùng
    return run('create', () => submitBooking());
  };

  const submitBooking = async (bookForm = formState.current, done = () => { setModalOpen(false); }, { save = createBooking, failed = err => toast.error('Lỗi: ' + err.message) } = {}) => {
    // Auto-assign "Khách lạ" if customer is empty
    let finalCustomerId = bookForm.customer_id;
    let finalCustomerName = bookForm.customer_name;
    let finalCustomerPhone = bookForm.customer_phone;

    if (!finalCustomerName && !finalCustomerId) {
      try {
        const allCustomers = await within(4000, () => getCustomers(WALK_IN_CUSTOMER_NAME));
        const khachLa = allCustomers.find(c => normalize(c.name).includes(WALK_IN_NORMALIZED));
        if (khachLa) {
          finalCustomerId = khachLa.id;
          finalCustomerName = khachLa.name;
          finalCustomerPhone = khachLa.phone || '';
        }
      } catch (e) { /* ignore */ }
    }

    // Validation
    const required = {
      'Ngày': bookForm.booking_date,
      'Giờ bắt đầu': hasTime(bookForm.start_time), // ô trống là '--:--', không gửi lên
      'Chi nhánh': bookForm.branch_id
    };

    const missing = Object.entries(required).filter(([_, val]) => !val).map(([label]) => label);
    if (missing.length > 0) {
      toast.warn('Vui lòng điền các thông tin bắt buộc: ' + missing.join(', '));
      return;
    }

    try {
      let finalServiceId = bookForm.service_id;
      let finalEndTime = bookForm.end_time;

      if (!finalServiceId) {
        const placeholder = services.find(s => normalize(s.name).includes(PLACEHOLDER_NORMALIZED));
        if (placeholder) {
          finalServiceId = placeholder.id;
          if (!finalEndTime || finalEndTime === '--:--' || finalEndTime === bookForm.start_time) {
            finalEndTime = calculateEndTime(bookForm.start_time, placeholder.duration_minutes || 0);
          }
        } else {
          toast.warn('Vui lòng chọn dịch vụ hoặc tạo dịch vụ "Giữ chỗ" để tiếp tục.');
          return;
        }
      }

      if (finalEndTime && !hasTime(finalEndTime)) {
        toast.warn('Vui lòng điền các thông tin bắt buộc: Giờ kết thúc');
        return;
      }

      const { service_ids: pickedIds, ...formFields } = bookForm;
      const finalForm = {
        ...formFields,
        // Nhiều dịch vụ (#40): gửi service_ids theo thứ tự; chưa chọn → giữ cách cũ (service_id / Giữ chỗ)
        ...(pickedIds?.length && pickedIds[0] === finalServiceId ? { service_ids: pickedIds } : {}),
        service_id: finalServiceId,
        end_time: finalEndTime,
        customer_id: finalCustomerId || null,
        customer_name: normalizeName(finalCustomerName || WALK_IN_CUSTOMER_NAME),
        customer_phone: finalCustomerPhone || null
      };

      if (customerView !== 'creating' && !finalCustomerId && finalCustomerName) {
        finalForm.temporary_name = finalCustomerName;
        finalForm.customer_id = null;
        finalForm.customer_name = null;
        finalForm.customer_phone = null;
      }

      // NV được chọn bận / ngoài ca, hết giường, không còn ai rảnh → hỏi "Vẫn lưu?" (giữ đúng NV đã chọn)
      const created = await saveConfirmingConflict(allow => save(allow ? { ...finalForm, allow_conflict: true } : finalForm));
      if (!created) return; // chọn không lưu → giữ form để chỉnh tiếp
      notify('Đặt lịch thành công!');
      if (done(created)) return;
      loadBookings();
    } catch (err) {
      failed(err);
    }
  };

  // 'saveDetailFlow' khóa cả luồng (kể cả lúc hỏi dời nhóm); 'saveDetail' chỉ phần gửi lên server → nút hiện "Đang cập nhật..."
  // Mỗi lịch một saver: nhớ lần lưu khách còn chưa rõ và số trùng đã trả lời, bấm lưu lại không tạo khách hai lần
  const saverRef = useRef({});
  const customerSaver = (bookingId) => {
    if (saverRef.current.id !== bookingId) {
      saverRef.current = { id: bookingId, save: createSaver({
        find: (q, signal) => findCustomers(q, { signal }),
        create: (data, signal) => createCustomer(data, { signal }),
        ask: async c => {
          const answer = await confirmDialog({ message: `Số ${c.phone} đã có trong hồ sơ của ${c.name}. Dùng khách này?`, confirmText: 'Dùng khách này', altText: 'Vẫn tạo mới' });
          return answer === 'alt' ? 'new' : answer ? 'use' : null;
        }
      }) };
    }
    return saverRef.current.save;
  };

  const handleSaveDetail = () => run('saveDetailFlow', async () => {
    if (!detailModal || !detailEdit) return;

    // Nhân viên có thể để trống = lịch chưa xếp NV (cột "Chưa xếp NV")
    if (!detailEdit.service_id || !detailEdit.branch_id || !hasTime(detailEdit.start_time) || !hasTime(detailEdit.end_time)) {
      toast.warn('Vui lòng chọn đầy đủ: dịch vụ, chi nhánh, giờ');
      return;
    }

    const stillOpen = () => latestDetailRef.current?.id === detailModal.id;
    await run('saveDetail', async () => {
      try {
        // Khách mới có số: tạo hồ sơ trước, rồi lưu lịch gắn khách đó
        const form = await linkNewCustomer(detailEdit, customerSaver(detailModal.id), text => toast.warn(text));
        if (!form) return;
        // Trong lúc chờ có thể đã đóng, mở lịch khác: chỉ điền ô khách, và chỉ khi lịch này còn mở
        if (form !== detailEdit && stillOpen()) { setDetailEdit(prev => ({ ...prev, ...customerFields(form) })); setDetailCustomerView('selected'); loadPicked(form.customer_picked); }
        const updated = await updateBookingConfirmingConflict(detailModal.id, { ...buildDetailUpdate(form), base: seenBase.list(detailModal, getGroupMembers(detailModal)) });
        if (!updated) return; // chọn không lưu khi trùng lịch → giữ modal để chỉnh tiếp

        // update list in UI immediately
        loadBookings();

        notifySaved(updated, 'Cập nhật thành công!');
        seenBase.landed(detailModal, updated);

        if (stillOpen()) setDetailModal(null);
      } catch (err) {
        toast.error(err.message);
        if (needsReload(err)) reloadNewest();
      }
    });
  });

  // Phần đặt lịch (giờ, dịch vụ, nhân viên, chi nhánh) của lịch đang sửa. Điện thoại chỉ gửi phần này: ghi chú và khách tự lưu riêng,
  // gửi kèm bản trên màn sẽ đè ghi chú mới hơn của máy khác (có thể là dị ứng)
  const buildPlacementUpdate = (edit = detailEdit) => ({
    service_id: edit.service_id,
    // Danh sách dịch vụ sửa ở điện thoại (#38): gửi service_ids theo thứ tự khi đã đổi
    ...(edit.service_ids?.length && edit.service_ids[0] === edit.service_id &&
      !sameList(edit.service_ids, initialServiceIds(detailModal))
      ? { service_ids: edit.service_ids } : {}),
    branch_id: edit.branch_id,
    start_time: edit.start_time,
    booking_date: edit.booking_date,
    end_time: edit.end_time,
    // Chỉ gửi nhân viên khi vừa đổi trên màn này: máy khác vừa đổi người thì giữ
    ...((edit.employee_id || '') !== (detailModal.employee_id || detailModal.employees?.id || '') ? { employee_id: edit.employee_id || null } : {}),
    // Mở chi tiết từ thẻ nhóm (đã chọn cả nhóm) → gửi luôn scope 'group', không hỏi lại.
    // Còn lại: lịch thuộc nhóm đổi ngày / giờ thì backend báo SCOPE_REQUIRED → hỏi (updateBookingConfirmingConflict)
    ...(detailGroupMode && getGroupMembers(detailModal).length > 1 ? { scope: 'group' } : {})
  });

  // Dữ liệu gửi khi lưu Chi tiết trên desktop: một nút Lưu cho mọi ô
  const buildDetailUpdate = (form = detailEdit) => {
    // 1. Update Booking
    const bookingUpdate = { ...buildPlacementUpdate(form), employee_id: form.employee_id || null, notes: form.notes, customer_id: form.customer_id || null };

    // Tên trong lịch chỉ là của lịch này, hồ sơ khách không đổi tên theo (chủ 30/12). Trùng tên hồ sơ → không cần tên riêng
    // cust = hồ sơ của đúng khách đang ở trong form: khách của lịch, hoặc khách vừa chọn. So với khách cũ là chép nhầm hồ sơ người này sang người kia
    const cust = [form.customer_picked, detailModal.customers].find(c => c && c.id === bookingUpdate.customer_id);
    bookingUpdate.temporary_name = (cust && form.customer_name === cust.name ? null : form.customer_name) || null;

    // 2. SĐT / email / thói quen của khách đó vừa được sửa trong form → gửi kèm customer_update trong CÙNG request
    // (backend cập nhật khách + lịch, lỗi thì hoàn lại thông tin khách — không còn cập nhật nửa vời)
    // Ô chưa tải được bản đang lưu thì đang khóa (detailCustomer.js) và không bao giờ gửi: không ghi đè thứ nhân viên chưa thấy
    const only = cust ? ['phone', 'email', 'habits'].filter(k => cust[k] !== undefined && (form[`customer_${k}`] || '') !== (cust[k] || '')) : [];
    if (only.length) {
      bookingUpdate.customer_update = {
        name: cust.name, // chỉ cho máy chủ cũ, thiếu là xóa tên
        phone: form.customer_phone,
        email: form.customer_email,
        habits: form.customer_habits,
        only
      };
    }
    return bookingUpdate;
  };

  // --- Chỉnh lịch trên điện thoại (EditBookingScreen): hỏi bằng khay của màn hình (ask.scope / ask.conflict) ---
  // Tự lưu sau mỗi lần chọn (giờ, nhân viên, dịch vụ). Trả true khi đã lưu. Không lưu (chọn không lưu khi vướng,
  // hoặc lỗi) → màn trở về lịch đã lưu. Lưu xong: thông báo kèm "Hoàn tác".
  // change(phần đang sửa) → phần mới: mã gõ trên dòng tên (nameCodes.js), lưu ngay không đợi vẽ lại. line: gom kết quả để báo một lần (finishPhoneLine)
  const handlePhoneSave = (ask, { change, line } = {}) => run('saveDetailFlow', async () => {
    if (!detailModal || !detailEdit) return false;
    const before = detailModal;
    const edited = change ? change(detailEditRef.current || detailEdit) : detailEdit;
    if (change) {
      if (edited === detailEditRef.current) return true; // mọi thứ vừa gõ đã có sẵn
      setDetailEdit(edited);
    }
    // Trở về lịch đã lưu (có thể vừa có ghi chú mới lưu xong), chữ đang gõ dở vẫn ở trong ô
    const revert = () => handleOpenDetail(latestDetailRef.current?.id === before.id ? latestDetailRef.current : before, { groupMode: detailGroupMode, keepTyped: true });
    if (!edited.service_id || !edited.branch_id || !edited.start_time) {
      phoneToast('Vui lòng chọn đầy đủ: dịch vụ, chi nhánh, giờ');
      revert();
      return false;
    }
    try {
      let usedScope;
      const saved = await runWithPrompts(p => { usedScope = p.scope; return updateBooking(before.id, p); }, { ...buildPlacementUpdate(edited), base: seenBase.list(before, getGroupMembers(before)) }, ask);
      if (!saved) { revert(); return false; }
      seenBase.landed(before, saved);
      loadBookings();
      const fresh = await refreshDetail({ ...before, booking_date: edited.booking_date, branch_id: edited.branch_id });
      if (!fresh) takeSaved(saved);
      // Ghi chú / khách lấy theo `before`: máy khác vừa sửa thì không phải là phần lần lưu này đã đổi, Hoàn tác không được trả lại
      const after = fresh ? { ...fresh, notes: before.notes, customer_id: before.customer_id, customers: before.customers, temporary_name: before.temporary_name } : {
        ...before, booking_date: edited.booking_date, start_time: edited.start_time, end_time: edited.end_time,
        employee_id: edited.employee_id || null, service_id: edited.service_id,
        service_list: (edited.service_ids || []).map(id => ({ service_id: id }))
      };
      const did = savedChange(before, after, saved);
      const moved = saved?.group_updated_ids?.length || 0;
      const text = moved > 0 ? `Đã cập nhật cả nhóm ${moved + 1} khách!`
        : placementToast(did.before, did.after, { lookup: detailLookup, employeeName: id => employees.find(e => e.id === id)?.name || '' });
      const undo = () => undoAutoSave(did.before, did.after, usedScope, saved?.undo);
      if (line) line.placed = { ...did, scope: usedScope, text, undo, already: !!saved.already };
      else if (saved.already) phoneToast(text); // lần gửi trước đã lưu: không có gì đáng tin để hoàn tác
      else undoToast(text, undo);
      if (saved?.group_failed_count > 0) {
        phoneToast(`Có ${saved.group_failed_count} lịch trong nhóm chưa cập nhật được, vui lòng kiểm tra lại.`);
      }
      return true;
    } catch (err) {
      phoneToast(describeError(err));
      if (line && (!err.status || err.status >= 500)) line.unsent = true; // mất mạng, hoặc máy chủ lỗi (5xx): màn Chỉnh lịch trả cả dòng đã gõ về ô
      revert();
      if (needsReload(err)) await reloadNewest();
      return false;
    }
  });

  // Xong một dòng gõ tắt trên màn Chỉnh lịch: phần đặt lịch và khách lưu hai lần nhưng báo một câu, "Hoàn tác" trả lại cả hai
  // note: 'Không hiểu "yvm"', đi cùng câu báo đã lưu
  const finishPhoneLine = ({ placed, contact, note }) => {
    if (placed?.guests) { // Lịch nhóm
      const text = contact ? joinText(placed, contact) : placed.text;
      const all = note ? `${text}. ${note}` : text;
      if (placed.guests.length || (contact && !contact.already)) undoToast(all, () => undoGuestCodes(placed.guests, contact)); else phoneToast(all); // lần gửi trước đã lưu hết
      return;
    }
    const both = joinSaves(placed, contact), saved = [placed, contact].filter(Boolean);
    const say = (text, last) => (note && last ? `${text}. ${note}` : text);
    if (note && !saved.length) { phoneToast(note); return; }
    if (both) { undoToast(say(both.text, true), () => undoAutoSave(both.before, both.after, both.scope, undefined, both.was)); return; }
    saved.forEach((x, i) => { const text = say(x.text, i === saved.length - 1); if (x.already) phoneToast(text); else undoToast(text, x.undo); });
  };

  // Nút "Hoàn tác" trên thông báo tự lưu: chỉ trả lại phần lần lưu đó đã đổi, giữ phạm vi đã dùng khi lưu.
  // Không hỏi lại: giờ cũ đã có lịch khác thì báo lỗi, không đè lên.
  // Lưu cả nhóm: server gửi kèm undo đã ký → mỗi khách về đúng ghi chú / giờ / dịch vụ của khách đó.
  // was = { kind, rows }: ghi chú / tên khách trước lần lưu đó. Hoàn tác xong máy chủ mang các bản này, là của máy này chứ không phải nơi khác
  const undoAutoSave = (before, after, scope, undo, was) => run(`undo:${before.id}`, async () => {
    const old = b => (was.kind === 'notes' ? { notes: b.notes || '' }
      : { customer_id: b.customer_id || b.customers?.id || null, customers: b.customers || null, temporary_name: b.temporary_name || null });
    if (was) ownSaves.sent(was.rows, old);
    if (undo?.sig) {
      const names = new Map(groupGuests(getGroupMembers(before), services).map(g => [g.id, g.name]));
      try {
        const done = await undoBookingActions([undo]);
        if (was) ownSaves.landed(was.rows.filter(b => !done.skipped?.includes(b.id)), old);
        phoneToast(undoneToast(done, names), done.clashes?.length ? { autoClose: 8000 } : undefined); // có trùng lịch: đủ lâu để đọc tên và giờ
      } catch (err) {
        phoneToast(undoProblem(err));
      }
      loadBookings();
      if (latestDetailRef.current) await refreshDetail(latestDetailRef.current.id === before.id ? before : latestDetailRef.current);
      return;
    }
    const open = latestDetailRef.current;
    const current = open?.id === before.id ? open : bookingsRef.current.find(b => b.id === before.id) || after;
    const payload = undoPayload(before, after, current, { scope });
    if (!payload) { phoneToast('Khách của lịch này đã đổi, chưa hoàn tác'); return; }
    try {
      // Máy khác đã sửa ô này sau lần lưu mà màn chưa thấy → máy chủ từ chối, không trả bản cũ đè lên
      const saved = await updateBooking(before.id, {
        ...payload,
        ...(was && scope !== 'group' ? { seen: undoSeen(after, current, was.kind, ownSaves) } : {}),
        ...(payload.start_time ? { base: [was ? undoBase(seenBase.leftBy(before.id, after), after) : seenBase.leftBy(before.id, after)] } : {})
      });
      if (payload.start_time) { seenBase.landed(current, saved); takeSaved(saved); }
      if (was) ownSaves.landed(was.rows, old);
      loadBookings();
      // Màn Chỉnh lịch còn mở thì nạp lại (đã đóng thì thôi, không mở lại)
      if (latestDetailRef.current?.id === before.id) await refreshDetail(before);
      else if (latestDetailRef.current) await refreshDetail(latestDetailRef.current);
      phoneToast('Đã hoàn tác');
    } catch (err) {
      phoneToast(undoProblem(err));
      // Bản trên màn đã cũ → hiện ngay bản mới nhất
      if (needsReload(err)) await reloadNewest();
      else if (err?.data?.code === 'FIELD_CHANGED') {
        refreshBookingsOnly();
        if (latestDetailRef.current) await refreshDetail(latestDetailRef.current);
      }
    }
  });

  // Vừa lưu xong: danh sách và màn đang mở nhận ngay bản máy chủ trả về, không đợi tải lại (có thể không được).
  // Màn còn giữ bản cũ thì lần đổi giờ hay "Hoàn tác" kế tiếp tính theo dịch vụ, giờ và nhân viên cũ
  const takeSaved = (saved) => {
    // Vừa dời sang ngày / chi nhánh khác thì rời danh sách đang xem
    showBookings(bookingsRef.current.map(b => placementOnto(b, saved)).filter((b, i) => {
      const was = bookingsRef.current[i];
      return b.booking_date === was.booking_date && b.branch_id === was.branch_id;
    }));
    const open = latestDetailRef.current;
    const now = open && placementOnto(open, saved);
    if (now === open) return;
    const group = detailGroupModeRef.current;
    handleOpenDetail(now, { groupMode: group, keepTyped: true });
    // Lần tải lại trước không được thì danh sách trống, không đếm được nhóm: giữ màn "Lịch nhóm" đang xem
    if (!bookingsRef.current.length) setDetailGroupMode(group);
  };

  // Lịch nhóm (G1): chọn dịch vụ cho một khách → lưu ngay cho riêng khách đó (dịch vụ là của từng khách,
  // nhóm nhiều dịch vụ chưa lưu "cả nhóm" được), kèm thông báo có "Hoàn tác".
  const handleGuestServices = (member, ids, ask) => run('saveDetailFlow', async () => {
    if (!member || !ids?.length || sameList(ids, initialServiceIds(member))) return true;
    const lookup = serviceLookup(services, member);
    const start = (member.start_time || '').substring(0, 5);
    const end = calculateEndTime(start, summarize(ids, lookup).minutes);
    const payload = { ...savedPayload(member), service_id: ids[0], service_ids: ids, end_time: end, scope: 'booking', base: [seenBase.baseFor(member)] };
    try {
      const saved = await runWithPrompts(p => updateBooking(member.id, p), payload, { ...ask, scope: () => Promise.resolve('booking') });
      if (!saved) return false;
      seenBase.landed(member, saved);
      takeSaved(saved);
      await loadBookings();
      const after = { ...member, service_id: ids[0], service_list: ids.map(id => ({ service_id: id })), end_time: `${end}:00` };
      const text = placementToast(member, after, { lookup });
      if (saved.already) phoneToast(text);
      else undoToast(text, () => undoAutoSave(member, after, 'booking'));
      return true;
    } catch (err) {
      phoneToast(describeError(err));
      if (needsReload(err)) await reloadNewest();
      return false;
    }
  });

  // Lịch nhóm: mã gõ trên dòng tên. jobs = [{ id, name, codes }] phần của từng khách (nameCodes.js), lưu lần lượt, mỗi khách giữ danh sách của mình.
  // Báo một lần cùng với khách / tên của dòng đó (finishPhoneLine). Đứt giữa chừng: khách đã lưu thì giữ, cả dòng trở về ô; gửi lại không thêm hai lần
  const handleGuestCodes = (jobs, ask, line) => run('saveDetailFlow', async () => {
    let done = [];
    const refused = []; // tên các khách đã trả lời không lưu
    const settled = []; // id các khách không còn gì để lưu: đã có sẵn, hay đã trả lời không lưu
    const some = c => !!(c.ids.length || c.time || c.staffId);
    const refusedIds = [];
    const gone = []; // khách vừa xong, vừa hủy hay vừa bị xóa ở máy khác từ lúc Enter: không lưu, và nói tên
    let failed = null, failedId = null, newTime = false;
    for (const { id, codes } of jobs) {
      const member = openGuests(bookingsRef.current).find(b => b.id === id);
      if (!member) { if (codes.ids.length || codes.time || codes.staffId) gone.push({ id, own: codes.own, status: bookingsRef.current.find(b => b.id === id)?.status }); continue; }
      const after = withCodes(member, codes, { services, staff: employees });
      if (after === member) { if (some(codes)) settled.push(id); continue; }
      const start = after.start_time.substring(0, 5), end = after.end_time.substring(0, 5), ids = initialServiceIds(after);
      const guest = { name: member.temporary_name || member.customers?.name || 'Khách', start, end };
      const payload = {
        ...savedPayload(after), ...(sameList(ids, initialServiceIds(member)) ? {} : { service_ids: ids }),
        ...(codes.staffId && after.employee_id !== member.employee_id ? { employee_id: after.employee_id } : {}), scope: 'booking', base: [seenBase.baseFor(member)]
      };
      try {
        const saved = await runWithPrompts(p => updateBooking(id, p), payload, { scope: () => Promise.resolve('booking'), conflict: (list, p) => ask.conflict(list, p, { guest, canPickStaff: false, onTime: () => { newTime = true; } }) });
        if (!saved) { refused.push(guest.name); if (newTime) break; refusedIds.push(id); continue; }
        seenBase.landed(member, saved);
        takeSaved(saved);
        const did = savedChange(member, after, saved);
        done.push({ ...did, name: guest.name, already: !!saved.already, text: placementToast(did.before, did.after, { lookup: serviceLookup(services, member), employeeName: x => employees.find(e => e.id === x)?.name || '' }) });
      } catch (err) {
        failed = err;
        failedId = id;
        break;
      }
    }
    // "Chọn giờ khác" (owner 31/12): không khách nào đổi. Khách đã lưu thì trả lại, cả dòng trở về ô
    if (newTime) {
      const stuck = [];
      for (const guest of done.filter(x => !x.already).reverse()) {
        try { await returnGuest(guest); } catch { stuck.unshift(guest); }
      }
      done = stuck;
      if (line) line.unsent = true;
      if (!stuck.length) phoneToast(jobs[0].codes.time ? 'Chưa đổi gì. Sửa giờ trong dòng tên rồi Enter' : 'Chưa đổi gì. Chọn giờ xong thì Enter lại dòng tên');
    }
    // Cho màn Lịch nhóm: ai đã lưu, ai chưa và vì sao. Màn đó nói ra và quyết định dòng ở lại hay không
    const saved = [...settled, ...done.map(x => x.before.id)];
    if (line) Object.assign(line, { saved, unsure: !!failed && (!failed.status || failed.status >= 500), // mất trả lời: máy chủ có thể đã lưu
      unsaved: jobs.filter(j => some(j.codes) && !saved.includes(j.id) && !refusedIds.includes(j.id)).map(j => ({ ...j, status: gone.find(x => x.id === j.id) && (gone.find(x => x.id === j.id).status || 'none'), unsure: j.id === failedId && (!failed.status || failed.status >= 500) })) });
    if (done.length) {
      loadBookings();
      const total = bookingsRef.current.filter(b => b.group_booking_id === done[0].before.group_booking_id).length; // kể cả khách đã xong, đã hủy: họ không đổi thì không nói "cả nhóm"
      if (line) line.placed = { done, total, refused, missed: gone.length > 0, guests: done.filter(x => !x.already), text: guestsToast(done.map(x => x.text), done.map(x => x.name), total, { refused, missed: gone.length > 0, stuck: newTime }) };
    }
    if (newTime) return false;
    if (!failed && gone.some(x => x.own || gone.length === jobs.length)) { // có phần riêng chưa tới ai. Chưa lưu cho ai thì cả dòng ở lại ô
      if (line && !saved.length) line.unsent = true;
      return saved.length > 0;
    }
    if (!failed) return done.length > 0 || !refused.length;
    phoneToast(describeError(failed));
    if (line && (done.length || !failed.status || failed.status >= 500)) line.unsent = true;
    if (needsReload(failed)) await reloadNewest();
    return false;
  });
  // Dòng vừa đứt giữa chừng mà gửi lại đúng như cũ: câu báo và "Hoàn tác" tính cả các khách đã lưu lần trước
  const unfinished = useRef(null);
  const saveGuestLine = async (jobs, ask, line) => {
    const same = JSON.stringify(jobs), last = unfinished.current;
    const ok = await handleGuestCodes(jobs, ask, line);
    if (ok === undefined) return ok; // lần lưu khác đang giữ chỗ: chưa gửi gì
    // Khách đã được sửa riêng từ lần đó (VD thêm dịch vụ) thì không tính nữa: "Hoàn tác" không được lấy đi phần sửa đó
    const kept = last?.same === same ? last.placed.done.filter(x => !placementDiffers(x.after, bookingsRef.current.find(b => b.id === x.before.id) || x.after)) : [];
    if (kept.length && line) line.placed = againGuests({ ...last.placed, done: kept }, line.placed);
    unfinished.current = !ok && line?.placed ? { same, placed: line.placed } : null;
    return ok;
  };
  // Trả phần đặt lịch của một khách về trước lần lưu đó. → đã gửi hay không (không còn gì để trả thì thôi)
  const returnGuest = async ({ before, after }) => {
    const current = bookingsRef.current.find(b => b.id === before.id) || after;
    const payload = undoPayload(before, after, current, { scope: 'booking' });
    if (!payload) return false;
    const saved = await updateBooking(before.id, { ...payload, base: [seenBase.leftBy(before.id, after)] });
    seenBase.landed(current, saved);
    takeSaved(saved);
    return true;
  };
  // "Hoàn tác" một dòng gõ ở Lịch nhóm: khách / tên trước (bản máy chủ đã ký), rồi dịch vụ, giờ, nhân viên của từng khách. Một lần bấm, một câu báo
  // Khách đã được sửa ở nơi khác, hay giờ cũ đã có lịch khác (409): giữ nguyên khách đó, trả tiếp các khách còn lại.
  // Mất mạng: dừng, nút "Hoàn tác" hiện lại cho phần chưa trả
  const undoGuestCodes = (guests, contact) => run(`undo:${guests[0]?.before.id}`, async () => {
    const old = b => ({ customer_id: b.customer_id || b.customers?.id || null, customers: b.customers || null, temporary_name: b.temporary_name || null });
    let left = contact && !contact.already ? contact : null, rest = [...guests], result = {}, stale = false;
    const undone = [], kept = []; // kept: { guest, err } các khách máy chủ không cho trả
    try {
      if (left) {
        ownSaves.sent(left.rows, old);
        result = await undoBookingActions([left.signed]);
        ownSaves.landed(left.rows.filter(b => !result.skipped?.includes(b.id)), old);
        left = null;
      }
      while (rest.length) {
        const guest = rest.at(-1);
        try {
          if (await returnGuest(guest)) undone.push(guest);
        } catch (err) {
          if (err?.status !== 409) throw err;
          kept.push({ guest, err });
          stale ||= needsReload(err);
        }
        rest = rest.slice(0, -1);
      }
      phoneToast(guestsUndone({ guests, result, undone, kept, contact: contact && !contact.already }));
    } catch (err) {
      stale ||= needsReload(err);
      if (!err?.status || err.status >= 500) undoToast(guestsUndone({ left: rest, contact: left, kept, err }), () => undoGuestCodes(rest, left));
      else phoneToast(undoProblem(err));
    }
    if (stale) await reloadNewest();
    await loadBookings();
    if (latestDetailRef.current) await refreshDetail(latestDetailRef.current);
  });

  // Lịch nhóm (B4): "Tách khỏi nhóm" → khách rời nhóm, giữ mọi thứ khác; nhóm chỉ còn 1 khách thì kết thúc
  // (owner 30/11). Kèm "Hoàn tác" đưa mọi lịch về nhóm cũ.
  const handleLeaveGroup = (member, name) => run('saveDetailFlow', async () => {
    const rest = getGroupMembers(member).filter(b => b.id !== member.id && !isHoldBooking(b));
    try {
      const res = await leaveGroup(member.id);
      await loadBookings();
      if (res.dissolved) setDetailModal(null);
      else if (detailModal?.id === member.id && rest[0]) handleOpenDetail(rest[0], { groupMode: true });
      undoToast(leaveToast(name, res.dissolved), () => run(`undo:${member.id}`, async () => {
        try {
          await undoBookingActions([res.undo]);
          await loadBookings();
          phoneToast('Đã hoàn tác');
        } catch (err) {
          phoneToast(undoProblem(err));
        }
      }));
      return true;
    } catch (err) {
      phoneToast(describeError(err));
      return false;
    }
  });

  // Lịch nhóm (G1): đổi nhân viên của một khách, lưu ngay cho khách đó (không hỏi cả nhóm), kèm "Hoàn tác"
  const handleGuestStaff = (member, employeeId, ask) => run('saveDetailFlow', async () => {
    if (!member || (employeeId || '') === (member.employee_id || '')) return true;
    const payload = { ...savedPayload(member), employee_id: employeeId || null, scope: 'booking', base: [seenBase.baseFor(member)] };
    try {
      const saved = await runWithPrompts(p => updateBooking(member.id, p), payload, { ...ask, scope: () => Promise.resolve('booking') });
      if (!saved) return false;
      seenBase.landed(member, saved);
      takeSaved(saved);
      await loadBookings();
      const after = { ...member, employee_id: employeeId || null };
      const change = savedChange(member, after, saved);
      const text = placementToast(change.before, change.after, { lookup: serviceLookup(services, member), employeeName: id => employees.find(e => e.id === id)?.name || '' });
      if (saved.already) phoneToast(text);
      else undoToast(text, () => undoAutoSave(change.before, change.after, 'booking'));
      return true;
    } catch (err) {
      phoneToast(describeError(err));
      if (needsReload(err)) await reloadNewest();
      return false;
    }
  });

  // Chỉnh lịch trên điện thoại: tên khách, khách đặt (S1) và ghi chú tự lưu ngay, kèm thông báo có "Hoàn tác".
  // Chỉ gửi phần đó. Lần trước còn đang lưu thì lần này xếp hàng, lưu ngay sau đó (saveQueue).
  // typed.attempt: lần lưu chưa thành trước đó của đúng ô này (seen = giá trị lúc bắt đầu gõ) → gửi lại thì xem máy chủ trước.
  // typed.kept(): chữ vừa gõ còn nằm trong ô của màn đang mở không (EditBookingScreen).
  // line: tên / khách này đi cùng mã gõ trên một dòng → không báo riêng, finishPhoneLine báo chung
  const handlePhoneAutoSave = async (change, target, typed, line) => {
    const from = target || detailModal;
    if (!from) return false;
    const opts = { group: detailGroupMode, inGroup: getGroupMembers(from).length > 1 };
    const what = { kind: change.notes !== undefined ? 'notes' : 'contact', booking: from, scope: opts.group ? 'group' : 'booking' };
    const user = signedInUser();
    const sameUser = () => signedInUser() === user;
    const refusals = typed?.attempt?.refusals || 0;
    return autoSaves.add(async n => {
      if (!sameUser()) return false; // đã đăng xuất hoặc đổi người trong lúc chờ → bỏ
      return autoSaveContact(from, change, opts, n, sameUser, typed && { ...typed, refusals }, err => {
        if (!sameUser()) return;
        // Chữ đã gõ còn trong ô (rời ô lần nữa thì lưu lại), hoặc đã có bản mới hơn → chỉ báo lỗi.
        // Đã rời màn đó → thông báo giữ chữ, nằm lại tới khi chạm hoặc vuốt đi.
        const lost = !!typed && !typed.kept() && !autoSaves.newer(n, what);
        phoneToast(autoSaveProblem(err, change, from.temporary_name || from.customers?.name, { lost }), lost ? { autoClose: false, copy: true } : undefined);
      }, line);
    }, what);
  };
  const autoSaveContact = async (from, change, opts, n, sameUser, typed, failed, line) => {
    const attempt = typed?.attempt;
    const bk = autoSaves.latest(from);
    // Chính máy này vừa gắn khách khác trong lúc tên còn chờ: tên đó không phải của người kia
    if (change.name !== undefined && movedOn(attempt?.start, from, bk)) {
      forgetTry(attempt);
      phoneToast(`Khách của lịch này vừa đổi, chưa lưu tên "${change.name}"`, { copy: true });
      return 'other_customer';
    }
    const r = contactSave(bk, change, opts);
    if (!r) {
      forgetTry(attempt);
      return true;
    }
    const kind = change.notes !== undefined ? 'notes' : 'contact';
    // Lần này xếp hàng trước khi lần trước bị từ chối (gõ tiếp rồi rời ô trong lúc kiểm tra): người dùng chưa thấy bản mới → cũng phải kiểm tra
    const base = attempt?.seen ? attempt : (attempt?.refusals || 0) > (typed?.refusals || 0) ? attempt.refused : null;
    const onScreen = opts.group ? getGroupMembers(bk).map(b => (b.id === bk.id ? bk : autoSaves.latest(b))) : [bk];
    const seen = base?.seen || seenFrom(attempt?.start, onScreen, kind, ownSaves);
    let replaces = seenOf(seen, kind); // bản mà chữ này thay: lúc bắt đầu gõ, hoặc vừa đọc lại từ máy chủ
    let was = onScreen;
    const p = r.payload;
    const customers = change.customer ? change.customer
      : change.walkIn ? null
        : bk.customers;
    const fields = change.notes !== undefined ? { notes: p.notes }
      : { customer_id: p.customer_id, temporary_name: p.temporary_name, customers };
    try {
      let already = false;
      if (base) {
        const rows = await readAgain(bk, opts.group);
        if (!sameUser()) return false;
        const state = resendState({ kind, seen, sent: base.sent, rows, payload: r.payload, own: ownSaves });
        if (state === 'changed') return refuseResend({ kind, rows, change, from, typed, seen, sent: base.sent, payload: r.payload });
        already = state === 'saved';
        replaces = seenList(rows, kind);
        was = rows;
      }
      // Không có trả lời trong 12 giây (như check-in) → báo lỗi, để lần lưu sau chạy tiếp
      if (attempt && !already) attempt.sent = [...(base?.sent || []), r.payload];
      const body = typed ? { ...r.payload, seen: replaces } : r.payload; // chữ gõ tay: máy chủ không để nó đè bản mới hơn
      if (!already) ownSaves.sent(onScreen, fields);
      const saved = already ? null : await within(12000, signal => updateBooking(bk.id, body, { signal }));
      forgetTry(attempt);
      if (attempt) attempt.start = seenValues(onScreen.map(b => ({ ...b, ...fields })), kind); // gõ tiếp: thay bản vừa lưu
      ownSaves.landed(onScreen, fields);
      if (attempt?.notice && attempt.typedOn) { phoneToast.dismiss(attempt.notice); attempt.notice = null; } // "chữ vẫn còn trong ô": đã lưu rồi
      autoSaves.saved(bk, fields, p.scope);
      const reached = b => b.id === bk.id || (p.scope === 'group' && !!bk.group_booking_id && b.group_booking_id === bk.group_booking_id);
      showBookings(bookingsRef.current.map(b => (reached(b) ? { ...b, ...fields } : b)));
      // Lịch đang mở: cùng lịch, hoặc cả nhóm (G1) thì ghi chú / khách đặt áp cho mọi khách
      // So với lịch đang mở LÚC NÀY: vừa gõ xong đã sang Lịch nhóm thì tên / ghi chú của khách này không được đè lên màn mới
      const open = latestDetailRef.current;
      if (open && reached(open)) {
        const shown = p.temporary_name || customers?.name || '';
        latestDetailRef.current = { ...open, ...fields };
        setDetailModal(prev => (prev && reached(prev) ? { ...prev, ...fields } : prev));
        // Đang gõ tiếp, hoặc còn ghi chú mới hơn chờ lưu → giữ chữ trên màn
        if (change.notes !== undefined) {
          const newer = autoSaves.newer(n, { kind: 'notes', booking: open });
          setDetailEdit(prev => (prev && !newer && prev.notes === (open.notes || '') ? { ...prev, notes: p.notes } : prev));
        } else setDetailEdit(prev => (prev ? {
          ...prev,
          customer_search: shown,
          customer_name: shown,
          customer_id: customers?.id || '',
          customer_phone: customers?.phone || '',
          customer_email: customers?.email || '',
          customer_habits: customers?.habits || ''
        } : prev));
      }
      if (sameUser()) {
        const undo = () => undoAutoSave(bk, { ...bk, ...fields }, p.scope, saved?.undo, { kind, rows: was });
        if (line) line.contact = { signed: saved?.undo, before: bk, fields, scope: p.scope, rows: was, text: r.toast, undo, already };
        else if (already) phoneToast(r.toast); // lần gửi trước đã lưu: không có gì đáng tin để hoàn tác
        else undoToast(r.toast, undo);
      }
      loadBookings();
      return true;
    } catch (err) {
      // Máy chủ thấy ô này đã được sửa ở nơi khác → đọc lại rồi xử lý như lúc gửi lại bị từ chối
      if (typed && err?.data?.code === 'FIELD_CHANGED') {
        const rows = await readAgain(bk, opts.group).catch(() => null);
        if (!sameUser()) return false;
        const ours = base?.sent || [];
        if (rows && !typed.again && resendState({ kind, seen, sent: ours, rows, payload: r.payload, own: ownSaves }) !== 'changed') {
          // Chính bản mình gửi trước đó vừa tới máy chủ → gửi tiếp, một lần
          if (attempt) Object.assign(attempt, { seen, sent: ours });
          return autoSaveContact(from, change, opts, n, sameUser, { ...typed, again: true }, failed, line);
        }
        if (rows) return refuseResend({ kind, rows, change, from, typed, seen, sent: ours, payload: r.payload });
      }
      if (attempt) Object.assign(attempt, { seen, sent: attempt.sent?.length ? attempt.sent : base?.sent || [] });
      failed(err);
      refreshBookingsOnly(); // quá giờ thì máy chủ vẫn có thể đã lưu. Tải nền: mất mạng thì danh sách trên màn giữ nguyên
      return false;
    }
  };

  // Ô đã được sửa ở nơi khác → không lưu. Chỉ nhận đúng ô đó vào danh sách và màn đang mở (không nạp lại cả màn: mọi chữ
  // đang gõ ở ô khác còn nguyên, màn vừa đóng không mở lại). Trả giá trị "xong với chữ này" cho ô vừa gửi.
  const refuseResend = ({ kind, rows, change, from, typed, seen, sent, payload }) => {
    const { attempt } = typed;
    const refused = change.notes ?? change.name;
    const kept = typed.kept(); // ô vừa gửi còn trên màn, còn chữ của người dùng
    const rowOf = new Map(rows.map(b => [b.id, b]));
    const merge = b => (rowOf.has(b.id) ? mergeSaved(kind, b, rowOf.get(b.id)) : b);
    const group = payload.scope === 'group';
    const known = new Set(bookingsRef.current.map(b => b.id));
    showBookings([...bookingsRef.current.map(merge), ...(group ? rows.filter(b => !known.has(b.id) && b.booking_date === toDateStr(currentDateRef.current)) : [])]);
    const open = latestDetailRef.current;
    if (open && rowOf.has(open.id)) {
      const now = merge(open);
      latestDetailRef.current = now;
      setDetailModal(prev => (prev ? merge(prev) : prev));
      setDetailEdit(prev => {
        if (!prev) return prev;
        if (kind === 'notes') return (prev.notes || '') === (kept ? refused : open.notes || '') ? { ...prev, notes: now.notes || '' } : prev;
        const shown = now.temporary_name || now.customers?.name || '';
        return {
          ...prev, customer_search: shown, customer_name: shown, customer_id: now.customers?.id || '',
          customer_phone: now.customers?.phone || '', customer_email: now.customers?.email || '', customer_habits: now.customers?.habits || ''
        };
      });
    }
    refreshBookingsOnly();
    const row = rowOf.get(from.id);
    const otherCustomer = kind === 'contact' && (row?.customer_id || '') !== (from.customer_id || from.customers?.id || '');
    const who = from.temporary_name || from.customers?.name;
    const text = kept ? typed.now() : refused;
    // Gõ tiếp: chữ ở lại trong ô. Trừ khi lịch đã gắn khách khác: lưu tên đó sẽ đổi nhầm hồ sơ của người kia → đưa chữ ra thông báo
    const typedOn = text !== refused && !otherCustomer;
    if (attempt.notice) phoneToast.dismiss(attempt.notice); // gõ tiếp nhiều lần: chỉ giữ thông báo mới nhất
    const diff = group ? groupDiff({ kind, seen, sent, rows, payload, own: ownSaves }) : null;
    const nameNow = new Map(group ? groupGuests(groupOrder(rows), services).map(g => [g.id, g.name]) : []);
    const newer = (id) => { const b = rowOf.get(id); return { name: nameNow.get(id), value: (kind === 'notes' ? b.notes : b.temporary_name || b.customers?.name) || '' }; };
    attempt.notice = phoneToast(group
      ? autoSaveGroupChanged(change, {
        changes: [...diff.changed.map(newer), ...diff.joined.map(newer).filter(c => c.value)], moved: diff.joined.length > 0 || diff.left, text, kept: typedOn
      })
      : typedOn ? autoSaveNewer(change, who, kind === 'notes' ? row?.notes : row?.temporary_name || row?.customers?.name)
      : autoSaveChanged(kind === 'notes' ? { notes: text } : { name: text }, who), { autoClose: false, copy: true });
    attempt.typedOn = typedOn;
    forgetTry(attempt);
    attempt.refusals = (attempt.refusals || 0) + 1;
    attempt.refused = { seen, sent };
    attempt.start = seenValues(rows, kind); // thông báo đã nói bản mới là gì → sửa tiếp là thay bản đó
    attempt.held = group && typedOn; // cả nhóm: chữ còn trong ô chỉ được lưu sau khi sửa tiếp, khi thông báo đã hiện
    return otherCustomer ? 'other_customer' : 'changed';
  };

  // Trước khi gắn khách tìm theo số điện thoại: xem lịch này trên máy chủ đang là của khách nào. Máy khác vừa đổi khách thì đưa lên màn luôn.
  // → lịch mới nhất; không đọc được thì ném lỗi
  const lookAgain = booking => autoSaves.add(async () => { // xếp hàng sau lần đang lưu của chính máy này
    const bk = autoSaves.latest(booking);
    const [row] = await readAgain(bk, false);
    if ((row.customer_id || null) === (bk.customer_id || bk.customers?.id || null)) return row;
    const merge = b => (b.id === row.id ? mergeSaved('contact', b, row) : b);
    showBookings(bookingsRef.current.map(merge));
    if (latestDetailRef.current?.id === row.id) {
      latestDetailRef.current = merge(latestDetailRef.current);
      setDetailModal(prev => (prev ? merge(prev) : prev));
      const shown = row.temporary_name || row.customers?.name || '';
      setDetailEdit(prev => (prev ? {
        ...prev, customer_search: shown, customer_name: shown, customer_id: row.customers?.id || '',
        customer_phone: row.customers?.phone || '', customer_email: row.customers?.email || '', customer_habits: row.customers?.habits || ''
      } : prev));
    }
    return row;
  });

  // Đọc lại lịch (cả nhóm: mọi khách cùng ngày) từ máy chủ trước khi gửi lại. Không đọc được → coi như chưa lưu được, không gửi.
  const readAgain = async (booking, group) => {
    try {
      return await within(4000, async signal => {
        const row = await getBooking(booking.id, { signal });
        if (!group || !row.group_booking_id) return [row];
        const day = await getBookingsRange(row.booking_date, row.booking_date, row.branch_id || undefined, { signal });
        return day.filter(b => b.group_booking_id === row.group_booking_id && b.status !== 'cancelled');
      });
    } catch { throw new Error('look failed'); }
  };

  // refreshDetail đã tải cả ngày → đưa luôn vào danh sách: mở Lịch nhóm ngay sau khi lưu thì khách nào cũng có giờ mới,
  // không phải chờ danh sách tải lại. Lịch vừa dời sang ngày / chi nhánh khác thì rời danh sách đang xem.
  const showDayRows = (rows, booking, ticket) => {
    if (heldRef.current || !dayLoader.fresh(ticket)) return;
    const branchId = booking.branch_id || booking.branches?.id;
    const shownBranch = filterBranchRef.current;
    const live = rows.filter(b => b.status !== 'cancelled');
    const ids = new Set(rows.map(b => b.id));
    const others = bookingsRef.current.filter(b => !ids.has(b.id));
    if (booking.booking_date !== toDateStr(currentDateRef.current) || (shownBranch && shownBranch !== branchId)) showBookings(others);
    else if (dayLoader.accept(ticket)) showBookings(shownBranch ? live : [...others, ...live]);
  };

  // Tải lại lịch đang mở (kể cả khi vừa hủy: danh sách trên lịch bỏ lịch đã hủy) và nạp lại các ô sửa
  const refreshDetail = async (booking) => {
    const ticket = dayLoader.ticket();
    const since = ownSaves.mark();
    try {
      const rows = ownSaves.apply(await getBookingsRange(booking.booking_date, booking.booking_date, booking.branch_id || booking.branches?.id || undefined), since);
      const fresh = rows.find(b => b.id === booking.id);
      showDayRows(rows, booking, ticket);
      // Đã đóng, hoặc đã sang lịch khác trong lúc tải → không mở lại
      if (fresh && latestDetailRef.current?.id === booking.id) handleOpenDetail(fresh, { groupMode: detailGroupModeRef.current, keepTyped: true });
      return fresh || null;
    } catch { return null; /* giữ màn như cũ, lịch vẫn tải lại bên dưới */ }
  };

  // Máy chủ từ chối vì lịch vừa được đổi ở nơi khác → hiện ngay bản mới nhất. Đọc theo id: lịch có thể đã sang ngày khác
  const reloadNewest = async () => {
    seenBase.forget();
    refreshBookingsOnly();
    const open = latestDetailRef.current;
    if (!open) return;
    try {
      const row = await within(4000, signal => getBooking(open.id, { signal }));
      if (row && latestDetailRef.current?.id === open.id) handleOpenDetail(row, { groupMode: detailGroupModeRef.current, keepTyped: true });
    } catch { /* mất mạng: giữ màn, danh sách tự tải lại */ }
  };

  // Đổi trạng thái từ khay "Chọn trạng thái" hoặc nút dưới cùng (Khách đã tới / Khôi phục / Thanh toán)
  const handlePhoneStatus = (to, ask) => run('statusFlow', async () => {
    const booking = detailModal;
    if (!booking) return false;
    const members = getGroupMembers(booking);
    const change = statusChange(detailGroupModeRef.current ? groupStatus(booking, members) : screenStatus(booking.status), to);
    // Đổi trạng thái không chọn lại nhân viên → khay vướng mắc chỉ hỏi "Vẫn lưu?"
    const inGroupView = detailGroupModeRef.current;
    // Check-in ghi giờ lúc này, không phải giờ hẹn → khay "Vẫn lưu?" cũng nói theo giờ lúc này, như ở Home
    const times = () => (change.kind === 'check_in'
      ? checkInWindow(new Date(), (timeToMinutes(booking.end_time) - timeToMinutes(booking.start_time)) || 60) : undefined);
    const prompts = { ...ask, conflict: async (c, p) => { await ask.ready; return ask.conflict(c, p, { canPickStaff: false, times: times() }); } };
    try {
      let result = null;
      let count = 1;
      if (change.kind === 'check_in') {
        // Khách đang mở đã được máy khác check-in → gửi theo một khách còn chờ của nhóm
        const waiting = waitingGuests(booking, members);
        const target = waiting.find(b => b.id === booking.id) || (inGroupView && waiting[0]) || booking;
        const inGroup = checkInGuests(target, members);
        result = await runWithPrompts(p => {
          const guests = p.scope === 'group' ? inGroup : [booking];
          return sendCheckIn(target, guests, signal => checkInBooking(target.id, { ...p, booking_dates: seenDates(guests) }, { signal }));
        }, inGroupView ? { scope: 'group' } : {}, prompts); // Lịch nhóm: gửi cả nhóm ngay, để không có trả lời thì xem lại đủ mọi khách
        count = result?.checked_in || 1;
      } else if (change.kind === 'status') {
        result = await runWithPrompts(p => updateBookingStatus(booking.id, change.status, p), { base: seenBase.statuses(booking, members) }, prompts);
        count = result?.updated_ids?.length || 1;
      } else if (change.kind === 'cancel') {
        result = await runWithPrompts(p => cancelBooking(booking.id, p), { base: seenBase.statuses(booking, members) }, { ...prompts, scope: n => ask.scope(n, 'cancel') });
        count = result?.cancelled_ids?.length || 1;
      } else {
        return false;
      }
      if (!result) return false;
      await ask.ready;
      if (change.kind === 'check_in') problems.clear([booking.id, ...(result.bookings || []).map(b => b.id)]);
      const text = statusToast(change, booking.status, count);
      if (change.kind === 'check_in' && result.undo?.sig) undoToast(text, () => undoCheckIn(booking, result.undo));
      else phoneToast(text);
      loadBookings();
      await refreshDetail(booking);
      return true;
    } catch (err) {
      await ask.ready;
      const name = (inGroupView && contactName(getGroupMembers(booking))) || booking.temporary_name || booking.customers?.name || 'khách';
      if (change.kind === 'check_in') problems.show(booking.id, checkInProblem(err, name)); else phoneToast(describeError(err));
      if (needsReload(err)) await reloadNewest();
      return false;
    }
  });

  // "Hoàn tác" sau "Khách đã tới" / "Cả nhóm đã tới": mọi khách của lần đó về đúng như trước, hoặc không khách nào
  const undoCheckIn = (booking, undo) => run(`undo:${booking.id}`, async () => {
    try {
      await undoBookingActions([undo]);
      phoneToast('Đã hoàn tác');
    } catch (err) {
      phoneToast(undoProblem(err));
    }
    refreshBookingsOnly();
    await refreshDetail(booking);
  });

  // keepTyped: nạp lại chính lịch đang mở → ghi chú đã gõ mà chưa lưu được thì ở lại trong ô
  const handleOpenDetail = async (booking, { groupMode = false, keepTyped = false } = {}) => {
    // Prevent opening detail view for temporary slot holds
    if (isHoldBooking(booking)) return;

    cancelDetailAvailabilityCheck();
    const shownNote = latestDetailRef.current?.notes || '';
    latestDetailRef.current = booking;
    setDetailModal(booking);
    setDetailGroupMode(groupMode && getGroupMembers(booking).length > 1);

    setDetailEdit(prev => ({
      service_id: booking.service_id || booking.services?.id || '',
      service_ids: initialServiceIds(booking),
      service_search: booking.services?.name || '',
      branch_id: booking.branch_id || booking.branches?.id || '',
      booking_date: booking.booking_date || '',
      start_time: (booking.start_time || '').substring(0, 5),
      end_time: (booking.end_time || '').substring(0, 5),
      employee_id: booking.employee_id || booking.employees?.id || '',
      employee_search: booking.employees?.name || '',
      customer_search: booking.temporary_name || booking.customers?.name || '',
      notes: (keepTyped && prev && (prev.notes || '') !== shownNote ? prev.notes : booking.notes) || '',
      internal_note: booking.internal_note || '',
      customer_name: booking.temporary_name || booking.customers?.name || '',
      customer_id: booking.customers?.id || '',
      customer_phone: booking.customers?.phone || '',
      customer_email: booking.customers?.email || '',
      customer_habits: booking.customers?.habits || ''
    }));

    setDetailCustomerView('selected');
    setDetailTab('schedule');
    setShowDetailMore(false);
  };

  // Giờ đã nhập xong? Ô giờ báo onChange theo TỪNG phím: đang gõ "14" sẽ đi qua "01:30", xóa ô thì thành "--:30".
  // Các giá trị dở dang đó không phải giờ thật → không đem đi kiểm tra ca (trước đây bị coi là ngoài ca).
  const isCompleteTime = (t) => {
    if (!/^\d{2}:\d{2}$/.test(t || '')) return false;
    return timeToMinutes(t) >= TIME_PICKER_MIN_HOUR * 60; // giờ nhỏ hơn giờ tối thiểu = đang gõ dở (ô giờ tự sửa khi rời ô)
  };

  const checkStaffAvailability = async (empId, date, start, end) => {
    if (!empId || !date || !isCompleteTime(start) || !isCompleteTime(end)) return true;
    try {
      const resp = await getEmployeeSchedules({
        employee_id: empId,
        date_from: date,
        date_to: date
      });
      const startMin = timeToMinutes(start);
      const endMin = timeToMinutes(end);
      // Một ngày có thể có nhiều ca → hợp lệ khi lọt trọn trong ít nhất một ca làm việc
      return (resp || []).some(sched => {
        if (sched.is_day_off || !sched.start_time || !sched.end_time) return false;
        const sStart = timeToMinutes(String(sched.start_time).substring(0, 5));
        const sEnd = timeToMinutes(String(sched.end_time).substring(0, 5));
        return startMin >= sStart && endMin <= sEnd;
      });
    } catch (err) {

      return true;
    }
  };

  // Kiểm tra ca của nhân viên sau khi sửa ngày/giờ trong modal chi tiết.
  // - Chờ người dùng ngừng gõ 400ms rồi mới gọi API (không bắn 1 request mỗi phím).
  // - Chỉ áp kết quả của lần kiểm tra MỚI NHẤT và khi form vẫn đúng ngày/giờ/nhân viên đã kiểm tra:
  //   trước đây kết quả của giá trị gõ dở ("01:30") về sau vẫn xóa nhân viên dù giờ cuối cùng hợp lệ.
  const detailEditRef = useRef(detailEdit);
  detailEditRef.current = detailEdit;
  const availabilityCheckRef = useRef({ seq: 0, timer: null });

  const cancelDetailAvailabilityCheck = () => {
    const ref = availabilityCheckRef.current;
    ref.seq++;
    clearTimeout(ref.timer);
  };

  const scheduleDetailAvailabilityCheck = (next, message) => {
    cancelDetailAvailabilityCheck();
    const ref = availabilityCheckRef.current;
    const seq = ref.seq;
    ref.timer = setTimeout(async () => {
      const isAvail = await checkStaffAvailability(next.employee_id, next.booking_date, next.start_time, next.end_time);
      const cur = detailEditRef.current;
      if (isAvail || seq !== ref.seq || !cur) return;
      const sameInput = ['employee_id', 'booking_date', 'start_time', 'end_time'].every(k => cur[k] === next[k]);
      if (!sameInput) return;
      // Giữ đúng NV đã chọn (docs/booking-rules.md) — chỉ báo trước; bấm Lưu thì backend hỏi "Vẫn lưu?"
      toast.warn(`${message} Khi lưu sẽ hỏi xác nhận.`, { position: 'bottom-right' });
    }, 400);
  };

  // Đóng modal / rời trang → bỏ lượt kiểm tra đang chờ
  useEffect(() => {
    if (!detailModal) cancelDetailAvailabilityCheck();
  }, [detailModal]);
  useEffect(() => () => cancelDetailAvailabilityCheck(), []);

  const handleDateChange = (newDate) => {
    const updated = { ...detailEdit, booking_date: newDate };
    setDetailEdit(prev => ({ ...prev, booking_date: newDate }));
    scheduleDetailAvailabilityCheck(updated, 'Nhân viên không làm việc hoặc không có ca trực vào ngày đã chọn.');
  };

  // Tổng thời lượng: theo danh sách dịch vụ nếu danh sách đang khớp dịch vụ đầu, không thì một dịch vụ như cũ
  const detailLookup = useMemo(() => serviceLookup(services, detailModal), [services, detailModal]);
  const detailDuration = (edit) => (edit.service_ids?.length && edit.service_ids[0] === edit.service_id
    ? summarize(edit.service_ids, detailLookup).minutes
    : services.find(s => s.id === edit.service_id)?.duration_minutes || 0);

  // Đổi danh sách dịch vụ (Chỉnh lịch trên điện thoại): dịch vụ đầu = service_id, giờ kết thúc theo tổng thời lượng
  const handleServiceIdsChange = (ids) => {
    if (!ids?.length) return;
    const first = detailLookup(ids[0]);
    const updated = {
      ...detailEdit,
      service_ids: ids,
      service_id: ids[0],
      service_search: first?.name || '',
      end_time: calculateEndTime(detailEdit.start_time, summarize(ids, detailLookup).minutes)
    };
    setDetailEdit(updated);
    scheduleDetailAvailabilityCheck(updated, 'Nhân viên không làm việc hoặc không có ca trực vào khung giờ mới.');
  };

  // Khay "Đổi ngày giờ" trên điện thoại: đổi cả ngày và giờ bắt đầu một lần, giữ thời lượng
  // Lịch nhóm (G1) → bấm tên một khách hoặc một việc trong khay B4 → mở lịch của khách đó (E3)
  const openGroupGuest = (member, intent) => {
    groupReturnRef.current = member.group_booking_id || null;
    setDetailIntent(intent && intent !== 'details' ? intent : null);
    holdScreen();
    handleOpenDetail(member);
  };
  // Mở Lịch nhóm từ lịch của một khách ("Nhóm của …", hoặc quay lại sau khi mở từ nhóm). Đóng Lịch nhóm thì ra Home / lịch,
  // không về lại khách đó, nên hai màn không quay vòng. Trả false khi nhóm không còn từ hai khách.
  const openGroupOf = (groupId) => {
    const members = groupId ? getGroupMembers({ group_booking_id: groupId }) : [];
    const target = members.find(m => !isHoldBooking(m));
    if (members.length < 2 || !target) return false;
    groupReturnRef.current = null;
    setDetailIntent(null);
    holdScreen();
    // Vừa lưu xong thì lịch đang mở mới hơn danh sách
    const open = latestDetailRef.current;
    handleOpenDetail(open?.id === target.id ? open : target, { groupMode: true });
    return true;
  };
  // --- Check-in từ Home (#52, docs/booking-rules.md › "Check-in from Home") ---
  // Mỗi bước là một khay / màn chọn; askCheckIn trả Promise với câu trả lời (đóng = null).
  const [checkInStep, setCheckInStep] = useState(null);
  const checkInAnswerRef = useRef(null);
  // Check-in xong thì ở lại Home (chủ chốt 25/12). frozen: các dòng giữ nguyên từ lúc bấm tới lúc mèo bay;
  // arrivals: các lần check-in đã lưu, chờ PhoneHome chạy hiệu ứng rồi hiện thông báo
  const [frozen, setFrozen] = useState(() => pendingCheckIns.rows()); // rời Home rồi quay lại: khách vẫn đang chờ
  const [arrivals, setArrivals] = useState([]);
  const homeMoveRef = useRef(null);
  const aliveRef = useRef(true);
  const checkInAskRef = useRef(null); // khay đang hỏi
  const sheetClosedAt = useRef(0);
  // Ô check-in của từng lịch: 'wait' = đã gửi, chờ máy chủ; 'done' = đã lưu, chờ mèo mang đi. Cả hai đều không nhận bấm nữa
  const checkingIn = useMemo(() => Object.fromEntries(Object.keys(frozen).map(id => [id, arrivals.some(a => a.ids.includes(id)) ? 'done' : 'wait'])), [frozen, arrivals]);
  const [groupHeld, setGroupHeld] = useState(null); // các khách của Lịch nhóm đang mở, như lúc mở
  const groupHoldRef = useRef(null); // { open, rows }
  const homeBookings = useMemo(() => freezeRows(holdGroup(bookings, groupHeld), frozen), [bookings, frozen, groupHeld]);
  // Kéo đổi thứ tự người rảnh: hiện ngay (staffDraft), rồi lưu. Không lưu được thì về thứ tự đang lưu trên máy chủ
  const [staffDraft, setStaffDraft] = useState(null);
  const staffSaved = useRef(null);
  staffSaved.current = ({ err, value }, { branch }) => {
    if (!aliveRef.current) return;
    if (value) setSysSettings(s => ({ ...s, [orderKey(branch)]: value }));
    setStaffDraft(null);
    refreshBookingsOnly();
    if (err) phoneToast(err.data?.code === 'ORDER_CHANGED' ? 'Thứ tự nhân viên vừa được đổi ở máy khác. Xem lại rồi kéo lại nhé' : 'Chưa đổi được thứ tự nhân viên, thử lại nhé', { toastId: 'staff-order' });
  };
  const [sendStaffOrder] = useState(() => createOrderSaver({
    post: ({ branch, date, order, base }) => within(8000, signal => saveStaffOrder({ branch_id: branch, date, order, base }, { signal })),
    look: ({ branch }) => within(5000, async () => (await getSettings())[orderKey(branch)]),
    done: (...args) => staffSaved.current(...args)
  }));
  const moveStaff = ({ date, base, queue, had }) => {
    setStaffDraft({ branch: filterBranch, date, queue, had });
    sendStaffOrder({ branch: filterBranch, date, order: queue, base });
  };
  const unfreeze = (ids) => setFrozen(f => Object.fromEntries(Object.entries(f).filter(([id]) => !ids.includes(id))));
  useEffect(() => {
    const stop = pendingCheckIns.listen((ids, arrival) => {
      if (arrival) setArrivals(list => [...list, arrival]);
      else setFrozen(f => Object.fromEntries(Object.entries(f).filter(([id]) => !ids.includes(id))));
    });
    aliveRef.current = true;
    return () => {
      stop();
      aliveRef.current = false;
      if (checkInAskRef.current === 'conflict') checkInAnswerRef.current?.(null); // rời Home khi đang hỏi "Vẫn lưu?" → chưa check-in
    };
  }, []);
  const handleArrivalSwap = ({ ids, updated, group }) => {
    if (group) { setGroupHeld(null); return; }
    setBookings(prev => mergeCheckedIn(prev, updated));
    unfreeze(ids);
    refreshBookingsOnly(); // làm mới nền, không hiện khung chờ
  };
  const handleArrivalDone = ({ id, name, before, undo, assign, group }) => {
    setArrivals(list => list.filter(a => a.id !== id));
    if (group) return; // Lịch nhóm đã báo ngay lúc lưu
    if (assign) {
      seenBase.landed(before[0], assign.saved);
      if (assign.saved.already) phoneToast(assign.text); // lần gửi trước đã lưu: không có gì đáng tin để hoàn tác
      else undoToast(assign.text, () => undoAssign(id, before, assign));
      return;
    }
    problems.clear([id, ...before.map(b => b.id)]);
    const text = checkInText(name);
    if (!undo?.sig) { phoneToast(text); return; } // máy chủ cũ chưa trả undo → không hiện nút Hoàn tác hỏng
    undoToast(text, () => run(`undo:${id}`, async () => {
      try {
        await undoBookingActions([undo]);
        slideHome(() => setBookings(prev => mergeCheckedIn(prev, before)));
        refreshBookingsOnly();
        phoneToast('Đã hoàn tác');
      } catch (err) {
        phoneToast(undoProblem(err));
        refreshBookingsOnly();
      }
    }));
  };
  // Đổi danh sách Home: các dòng trượt tới chỗ mới
  const slideHome = (change) => { if (homeMoveRef.current) homeMoveRef.current(change); else change(); };
  // Khay / màn chọn vừa đóng thì đợi trượt đi hết (420 ms) rồi mới chạy hiệu ứng trên danh sách
  const sheetGone = async () => {
    const wait = 450 - (Date.now() - sheetClosedAt.current);
    if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait));
  };
  const askCheckIn = (kind, data = {}) => new Promise(resolve => {
    checkInAskRef.current = kind;
    checkInAnswerRef.current = resolve;
    setCheckInStep({ kind, open: true, ...data });
  });
  const answerCheckIn = (value) => {
    const resolve = checkInAnswerRef.current;
    checkInAnswerRef.current = null;
    checkInAskRef.current = null;
    sheetClosedAt.current = Date.now();
    setCheckInStep(st => (st ? { ...st, open: false } : st)); // giữ nội dung tới khi trượt xuống xong
    resolve?.(value);
  };
  // Kéo để tải lại ở màn chọn nhân viên của check-in: người rảnh theo đúng khung giờ đang hỏi
  const refreshCheckInStaff = async () => {
    const { booking, start, end } = checkInStep, date = booking.booking_date;
    const [rows, schedules] = await Promise.all([getBookingsRange(date, date, filterBranch || undefined), getEmployeeSchedules({ date_from: date, date_to: date })]);
    const staffRows = staffAvailability({ employees, schedules, bookings: rows, bookingId: booking.id, start, end });
    setCheckInStep(st => (st?.kind === 'staff' && st.booking === booking ? { ...st, staffRows } : st));
  };
  // Mở Chỉnh lịch / Lịch nhóm, có thể kèm phần cần mở sẵn (intent: time / note / service / staff / service+staff)
  const openDetail = (booking, group, intent = null) => {
    groupReturnRef.current = null;
    setDetailIntent(intent);
    handleOpenDetail(booking, { groupMode: group });
  };

  // --- Thao tác nhanh khi chạm giữ một dòng trên Home (#53, Figma B3 / B5) ---
  const [quickRow, setQuickRow] = useState(null); // { row, open, ended }: ended chốt lúc mở khay
  const handleQuickPick = (intent) => {
    const shown = quickRow?.row, booking = shown && newestRow(bookingsRef.current, shown.booking);
    const row = booking && { ...shown, booking };
    sheetClosedAt.current = Date.now();
    setQuickRow(q => (q ? { ...q, open: false } : q));
    if (!row) return;
    const { group, cancel } = quickActions(shown, services); // đúng như chữ trên nút đã bấm
    if (intent === 'detail') openDetail(row.booking, group);
    else if (intent === 'checkin') handleHomeCheckIn(row.booking, row.name);
    else if (intent === 'cancel') handleQuickCancel(row, cancel.scope);
    else openDetail(row.booking, group, intent); // gồm "Thanh toán" (status:completed): Chỉnh lịch tự làm, hỏi như thường
  };
  // Hủy không hỏi lại (nút đã nói rõ hủy ai); toast có "Hoàn tác" → về đúng như trước khi hủy
  const handleQuickCancel = (row, scope) => run(`quickcancel:${row.booking.id}`, async () => {
    const release = holdRefresh();
    try {
      const res = await cancelBooking(row.booking.id, { scope, base: seenBase.statuses(row.booking, getGroupMembers(row.booking)) });
      await sheetGone();
      const gone = new Set(res?.cancelled_ids || [row.booking.id]);
      const before = bookings.filter(b => gone.has(b.id));
      const onScreen = b => b.booking_date === toDateStr(currentDateRef.current) && b.branch_id === filterBranchRef.current; // có thể đã đổi ngày / chi nhánh
      slideHome(() => setBookings(prev => prev.filter(b => !gone.has(b.id))));
      release();
      refreshBookingsOnly();
      const count = res?.cancelled_ids?.length || 1;
      const text = statusToast({ kind: 'cancel' }, row.booking.status, count);
      if (!res?.undo) { phoneToast(text); return; } // máy chủ cũ chưa trả undo → không hiện nút Hoàn tác hỏng
      undoToast(text, () => run(`undo:${row.booking.id}`, async () => {
        const free = holdRefresh();
        try {
          await undoBookingActions([res.undo]);
          slideHome(() => setBookings(prev => [...prev.filter(b => !gone.has(b.id)), ...before.filter(onScreen)]));
          phoneToast('Đã hoàn tác');
        } catch (err) {
          phoneToast(undoProblem(err));
        } finally {
          free();
          refreshBookingsOnly();
        }
      }));
    } catch (err) {
      phoneToast(describeError(err));
      if (needsReload(err)) { release(); reloadNewest(); }
    } finally {
      release();
    }
  });

  // Nhóm còn từ hai khách đang chờ (ô check-in, hoặc "Cả nhóm đã tới" trong khay B5) → mở Lịch nhóm và check-in luôn những người còn chờ (chủ 27/12):
  // màn đó tự làm đúng việc của nút dưới cùng, nên lỗi, "Vẫn lưu?" và "Hoàn tác" giống hệt
  const handleHomeCheckIn = (tapped, name) => run(`homecheckin:${tapped.id}`, async () => {
    if (pendingCheckIns.has(tapped.id)) return;
    const booking = newestRow(bookingsRef.current, tapped);
    if (!stillWaiting(booking)) return; // đã tới rồi, dòng chỉ chưa kịp đổi chỗ
    if (opensGroup(booking, getGroupMembers(booking))) {
      if (!latestDetailRef.current) openDetail(booking, true, 'status:arrived'); // chạm đúp trong lúc màn đang vào: chỉ một lần
      return;
    }
    const steps = checkInSteps({ booking });
    const body = {};
    if (steps.includes('service')) {
      const ids = await askCheckIn('service', { booking });
      if (ids) body.service_ids = ids;
    }
    // Khung giờ check-in (giờ VN, mốc 5 phút) theo thời lượng dịch vụ sẽ làm: tìm NV rảnh + ghi trong khay "Vẫn lưu?"
    const windowNow = () => checkInWindow(new Date(), body.service_ids
      ? summarize(body.service_ids, serviceLookup(services, booking)).minutes
      : (timeToMinutes(booking.end_time) - timeToMinutes(booking.start_time)) || 60);
    if (steps.includes('staff')) {
      const { start, end } = windowNow();
      const staffRows = staffAvailability({ employees, schedules: employeeSchedules, bookings, bookingId: booking.id, start, end });
      const id = await askCheckIn('staff', { booking, staffRows, start, end });
      if (id) body.employee_id = id;
    }
    // Đóng bước nào cũng vẫn check-in với những gì đã chọn; trễ / chồng lịch → "Vẫn lưu?" như hiện nay
    let result;
    const before = [booking];
    body.booking_dates = seenDates(before);
    body.base = seenBase.list(booking);
    const ids = before.map(b => b.id);
    pendingCheckIns.start(before);
    setFrozen(f => ({ ...f, ...Object.fromEntries(before.map(b => [b.id, b])) }));
    const giveUp = () => pendingCheckIns.finish(ids, null);
    const fail = (err) => {
      giveUp();
      problems.show(booking.id, checkInProblem(err, name));
      if (needsReload(err)) refreshBookingsOnly();
    };
    try {
      result = await sendCheckIn(booking, before, signal => checkInBooking(booking.id, body, { signal }));
    } catch (err) {
      if (err?.status !== 409 || err.data?.code !== 'BOOKING_CONFLICT') { fail(err); return; }
      if (!aliveRef.current) { giveUp(); problems.show(booking.id, `Chưa check-in ${name}: lịch bị trùng, mở Home để check-in lại`); return; }
      const sheet = conflictSheet(err.data.conflicts || [], { name, ...windowNow() });
      if (!(await askCheckIn('conflict', { booking, sheet }))) { giveUp(); return; }
      try {
        result = await sendCheckIn(booking, before, signal => checkInBooking(booking.id, { ...body, allow_conflict: true }, { signal }));
      } catch (err2) { fail(err2); return; }
    }
    await sheetGone();
    const landed = changedBy(before, result?.bookings || []);
    pendingCheckIns.finish(ids, {
      id: booking.id, ids, landed: landed.map(b => b.id), before: landed, name, updated: result?.bookings || [], undo: result?.undo
    });
  });
  // --- "Lịch chưa sắp xếp" ở Home (chủ 28/12, docs/booking-rules.md › "Phone Home") ---
  // Hỏi thẳng phần còn thiếu ngay trên Home, lưu một lần, rồi mèo chở khách sang "Nhân viên". Không mở Chỉnh lịch.
  const handleHomeAssign = (tapped, guest) => run(`homecheckin:${tapped.id}`, async () => {
    if (pendingCheckIns.has(tapped.id)) return;
    let booking = newestRow(bookingsRef.current, tapped);
    if (!stillUnassigned(booking)) return; // đã xếp đủ rồi, dòng chỉ chưa kịp đổi chỗ
    const steps = checkInSteps({ booking });
    let start = (booking.start_time || '').substring(0, 5);
    const pick = {};
    let end = (booking.end_time || '').substring(0, 5);
    if (steps.includes('service')) {
      pick.serviceIds = await askCheckIn('service', { booking });
      if (!pick.serviceIds) return;
      end = pick.end = calculateEndTime(start, summarize(pick.serviceIds, serviceLookup(services, booking)).minutes);
    }
    if (steps.includes('staff')) {
      const staffRows = staffAvailability({ employees, schedules: employeeSchedules, bookings: bookingsRef.current, bookingId: booking.id, start, end });
      pick.employeeId = await askCheckIn('staff', { booking, staffRows, start, end });
    }
    if (!pick.serviceIds && !pick.employeeId) return;
    // Trong lúc chọn, máy khác có thể đã đổi ngày giờ: gửi theo bản mới nhất, không đưa về giờ cũ.
    // Máy khác đã chọn dịch vụ / nhân viên, đã thanh toán hay hủy → không lưu đè
    booking = newestRow(bookingsRef.current, booking);
    if (!booking || booking.status !== 'arrived' || steps.some(s => !checkInSteps({ booking }).includes(s))) { phoneToast(`Lịch của ${guest} vừa được đổi. Xem lại trên Home nhé`); return; }
    start = (booking.start_time || '').substring(0, 5);
    if (pick.serviceIds) end = pick.end = calculateEndTime(start, summarize(pick.serviceIds, serviceLookup(services, booking)).minutes);
    else end = (booking.end_time || '').substring(0, 5);
    const before = [booking], ids = [booking.id];
    // Từ lúc gửi tới lúc mèo bay các dòng đứng yên, như check-in
    pendingCheckIns.start(before);
    setFrozen(f => ({ ...f, ...Object.fromEntries(before.map(b => [b.id, b])) }));
    const stay = () => { pendingCheckIns.finish(ids, null); refreshBookingsOnly(); };
    let saved, rows;
    try {
      saved = await runWithPrompts(p => within(12000, signal => updateBooking(booking.id, p, { signal })), assignPayload(booking, pick), {
        scope: () => Promise.resolve('booking'),
        conflict: async (conflicts) => (aliveRef.current && await askCheckIn('conflict', { booking, sheet: conflictSheet(conflicts, { name: guest, start, end }) }) ? { allow: true } : null)
      });
      if (!saved) { stay(); return; }
      const { oldBooking: _old, undo: _undo, group_updated_ids: _ids, group_failed_count: _n, ...own } = saved;
      rows = [{ ...booking, ...own }];
    } catch (err) {
      stay();
      phoneToast(err?.status ? describeError(err) : `Mạng chậm, chưa rõ đã lưu lịch của ${guest} chưa. Xem lại trên Home nhé`);
      return;
    }
    await sheetGone();
    const placed = placedIds(rows);
    const employee = pick.employeeId && employees.find(e => e.id === pick.employeeId)?.name;
    pendingCheckIns.finish(ids, {
      id: booking.id, ids, landed: placed, before, name: guest, updated: rows,
      assign: { text: assignText({ placed: placed.length > 0, guest, employee }), saved }
    });
  });
  // "Hoàn tác": gửi lại đúng phần vừa đổi, như Chỉnh lịch
  const undoAssign = (id, before, { saved }) => run(`undo:${id}`, async () => {
    try {
      const { oldBooking: _old, ...own } = saved;
      const change = savedChange(before[0], { ...before[0], ...own }, saved);
      const payload = undoPayload(change.before, change.after, bookingsRef.current.find(b => b.id === id) || change.after, { scope: 'booking' });
      if (!payload) return;
      seenBase.landed(change.after, await updateBooking(id, { ...payload, base: [seenBase.leftBy(id, change.after)] }));
      slideHome(() => setBookings(prev => mergeCheckedIn(prev, before)));
      phoneToast('Đã hoàn tác');
    } catch (err) {
      phoneToast(undoProblem(err));
      if (needsReload(err)) seenBase.forget();
    }
    refreshBookingsOnly();
  });
  // --- Đóng Lịch nhóm (chủ 28/12): khách đổi chỗ trong lúc màn mở thì mèo chở tới chỗ mới, sau khi màn đã đóng ---
  useLayoutEffect(() => {
    const hold = groupHoldRef.current;
    if (isMobile && detailModal && detailGroupMode) {
      if (hold && sameGroup(hold.rows, detailModal)) { hold.open = true; return; } // vừa đóng đã mở lại, chưa kịp bay: vẫn giữ chỗ cũ
      const rows = getGroupMembers(detailModal);
      groupHoldRef.current = { open: true, rows };
      setGroupHeld(rows);
    } else if (!detailModal && hold?.open) {
      hold.open = false;
      settleGroup(hold);
    }
  }, [detailModal, detailGroupMode]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { groupHoldRef.current = null; setGroupHeld(null); }, [currentDate, filterBranch]); // sang ngày / chi nhánh khác: không mang khách cũ theo
  const settleGroup = async (hold) => {
    // Bản mới nhất sau lần lưu cuối; mạng chậm thì dùng bản đang có
    await latestWithin(() => dayLoader.pull(), 3000); // tải im lặng: mạng lỗi thì Home giữ nguyên danh sách
    if (groupHoldRef.current !== hold || hold.open || !aliveRef.current) return;
    groupHoldRef.current = null;
    setArrivals(list => [...list, { id: `group:${hold.rows[0]?.group_booking_id}:${Date.now()}`, group: true, ids: hold.rows.map(b => b.id), bookings: bookingsRef.current }]);
  };
  const closePhoneDetail = () => {
    const groupId = groupReturnRef.current;
    groupReturnRef.current = null;
    setDetailIntent(null);
    if (!openGroupOf(groupId)) setDetailModal(null);
  };

  // Dữ liệu một ngày cho màn Chọn ngày và giờ (Figma S5): lịch hẹn, ca làm, giường và giờ mở cửa
  // của chi nhánh lịch đang sửa. Ngày đang xem trên lịch thì dùng luôn dữ liệu đã tải.
  const bedsCacheRef = useRef({});
  const loadEditDay = async (date, fresh = false) => {
    const branchId = detailModal?.branch_id || detailModal?.branches?.id || '';
    const loaded = !fresh && date === toDateStr(currentDate);
    if (!fresh && !bedsCacheRef.current[branchId]) bedsCacheRef.current[branchId] = getBeds(branchId || undefined).catch(() => []);
    const [rows, scheds, beds] = await Promise.all([
      loaded ? bookings : getBookingsRange(date, date, branchId || undefined),
      loaded ? employeeSchedules : getEmployeeSchedules({ date_from: date, date_to: date }),
      fresh ? freshBeds(branchId) : bedsCacheRef.current[branchId]
    ]);
    return {
      bookingId: detailModal?.id,
      bookings: (rows || []).filter(b => b.status !== 'cancelled'),
      schedules: scheds || [],
      beds: (beds || []).filter(b => !branchId || b.branch_id === branchId),
      hours: dayHours(branches.find(b => b.id === branchId)?.opening_hours, date)
    };
  };

  const handleDateTimeChange = (date, start) => {
    const updated = { ...detailEdit, booking_date: date, start_time: start, end_time: calculateEndTime(start, detailDuration(detailEdit)) };
    setDetailEdit(updated);
    scheduleDetailAvailabilityCheck(updated, 'Nhân viên không làm việc hoặc không có ca trực vào khung giờ mới.');
  };

  const handleTimeChange = (type, newVal) => {
    const updated = { ...detailEdit, [type]: newVal };
    if (type === 'start_time') {
      const duration = detailDuration(detailEdit);
      // Về lại đúng giờ đã lưu (xóa trống rồi rời ô) mà dịch vụ không đổi: giữ giờ kết thúc đã lưu, có thể đã kéo dài
      const same = newVal === (detailModal.start_time || '').substring(0, 5)
        && detailEdit.service_id === (detailModal.service_id || detailModal.services?.id) && sameList(detailEdit.service_ids || [], initialServiceIds(detailModal));
      updated.end_time = same ? (detailModal.end_time || '').substring(0, 5) : calculateEndTime(newVal, duration);
    }
    setDetailEdit(updated);
    scheduleDetailAvailabilityCheck(updated, 'Nhân viên không làm việc hoặc không có ca trực vào khung giờ mới.');
  };

  const isDetailModified = useMemo(() => {
    if (!detailModal || !detailEdit) return false;
    return (
      detailEdit.service_id !== (detailModal.service_id || detailModal.services?.id) ||
      !sameList(detailEdit.service_ids || [], initialServiceIds(detailModal)) ||
      detailEdit.branch_id !== (detailModal.branch_id || detailModal.branches?.id) ||
      detailEdit.booking_date !== detailModal.booking_date ||
      detailEdit.start_time !== (detailModal.start_time || '').substring(0, 5) ||
      detailEdit.end_time !== (detailModal.end_time || '').substring(0, 5) ||
      detailEdit.employee_id !== (detailModal.employee_id || detailModal.employees?.id) ||
      detailEdit.notes !== (detailModal.notes || '') ||
      detailEdit.customer_name !== (detailModal.temporary_name || detailModal.customers?.name || '') ||
      detailEdit.customer_phone !== (detailModal.customers?.phone || '') ||
      detailEdit.customer_habits !== (detailModal.customers?.habits || '') ||
      detailEdit.customer_email !== (detailModal.customers?.email || '') ||
      detailEdit.customer_id !== (detailModal.customer_id || detailModal.customers?.id || '')
    );
  }, [detailModal, detailEdit]);

  // Điện thoại: ghi chú, tên và khách đặt tự lưu nên không tính là "chưa lưu"
  const isPhoneModified = useMemo(() => {
    if (!detailModal || !detailEdit) return false;
    return (
      detailEdit.service_id !== (detailModal.service_id || detailModal.services?.id) ||
      !sameList(detailEdit.service_ids || [], initialServiceIds(detailModal)) ||
      detailEdit.branch_id !== (detailModal.branch_id || detailModal.branches?.id) ||
      detailEdit.booking_date !== detailModal.booking_date ||
      detailEdit.start_time !== (detailModal.start_time || '').substring(0, 5) ||
      detailEdit.end_time !== (detailModal.end_time || '').substring(0, 5) ||
      (detailEdit.employee_id || '') !== (detailModal.employee_id || detailModal.employees?.id || '') // chưa có NV: '' và null là một
    );
  }, [detailModal, detailEdit]);

  const handleDismissWarning = (e, booking) => {
    if (e) {
      e.stopPropagation();
      e.preventDefault();
    }
    // Lịch giữ chỗ tạm thời: xóa internal_note sẽ khiến job dọn giữ chỗ không nhận ra → chiếm slot vĩnh viễn
    if (!booking || isHoldBooking(booking)) return;

    return run(`dismiss:${booking.id}`, async () => {
      try {
        const bookingUpdate = {
          service_id: booking.service_id || booking.services?.id || '',
          branch_id: booking.branch_id || booking.branches?.id || '',
          employee_id: booking.employee_id || booking.employees?.id || '',
          booking_date: booking.booking_date || '',
          start_time: (booking.start_time || '').substring(0, 5),
          end_time: (booking.end_time || '').substring(0, 5),
          customer_id: booking.customer_id || booking.customers?.id || null,
          temporary_name: booking.temporary_name || null,
          notes: booking.notes || '',
          internal_note: null, // Clear warning
          base: seenBase.list(booking, getGroupMembers(booking))
        };
        // Cảnh báo chống spam gắn với cả lần đặt online → tắt cho cả nhóm, không hỏi "Cả nhóm / Chỉ khách này"
        if (getGroupMembers(booking).length > 1) bookingUpdate.scope = 'group';

        await updateBooking(booking.id, bookingUpdate);

        if (detailModal && detailModal.id === booking.id) {
          setDetailEdit(prev => ({ ...prev, internal_note: '' }));
        }

        notify('Đã tắt cảnh báo và khôi phục màu dịch vụ!');
        loadBookings();
      } catch (err) {

        toast.error('Không thể tắt cảnh báo: ' + err.message);
        if (needsReload(err)) reloadNewest();
      }
    });
  };


  const todayStr = toDateStr(new Date());
  const isToday = toDateStr(currentDate) === todayStr;

  // Lịch theo từng nhân viên cho lưới lịch — tính lại chỉ khi danh sách lịch đổi (trước đây lọc lại cho
  // mọi cột ở mỗi lần render). Cùng điều kiện cũ: khớp employee_id HOẶC employees.id; giữ nguyên thứ tự.
  // Lịch chưa xếp NV (nhân viên "Vẫn lưu" khi không còn ai rảnh) → gom vào cột riêng UNASSIGNED_COLUMN_ID.
  const bookingsByEmployee = useMemo(() => {
    const map = new Map();
    for (const b of bookings) {
      const ids = new Set([b.employee_id, b.employees?.id].filter(Boolean));
      if (ids.size === 0) ids.add(UNASSIGNED_COLUMN_ID);
      for (const id of ids) {
        if (!map.has(id)) map.set(id, []);
        map.get(id).push(b);
      }
    }
    return map;
  }, [bookings]);

  // Cột "Chưa xếp NV" chỉ hiện khi ngày đang xem có lịch chưa xếp NV. Không có ca → không kéo tạo lịch mới vào được,
  // nhưng vẫn kéo thẻ ra cột nhân viên (= xếp NV) hoặc thả vào (= bỏ NV) được.
  const calendarEmployees = useMemo(() => (
    bookingsByEmployee.has(UNASSIGNED_COLUMN_ID)
      ? [...employees, { id: UNASSIGNED_COLUMN_ID, name: 'Chưa xếp NV' }]
      : employees
  ), [employees, bookingsByEmployee]);

  // Vị trí từng lịch trong nhóm khách → chip "1/3" trên lưới lịch và bảng.
  // Thứ tự trong nhóm: giờ bắt đầu, rồi thứ tự cột nhân viên. Nhóm chỉ còn 1 lịch thì không hiện chip.
  const groupInfoById = useMemo(() => {
    const byGroup = new Map();
    for (const b of bookings) {
      if (!b.group_booking_id) continue;
      if (!byGroup.has(b.group_booking_id)) byGroup.set(b.group_booking_id, []);
      byGroup.get(b.group_booking_id).push(b);
    }
    const empOrder = new Map(employees.map((e, i) => [e.id, i]));
    const info = new Map();
    for (const [groupId, members] of byGroup) {
      if (members.length < 2) continue;
      const sorted = [...members].sort((a, b) =>
        (a.start_time || '').localeCompare(b.start_time || '') ||
        (empOrder.get(a.employee_id) ?? Infinity) - (empOrder.get(b.employee_id) ?? Infinity)
      );
      sorted.forEach((m, i) => info.set(m.id, { groupId, index: i + 1, size: sorted.length }));
    }
    return info;
  }, [bookings, employees]);

  // List view ẩn lịch khách đã đến (status arrived); calendar vẫn hiện đầy đủ
  const listBookings = useMemo(() => bookings.filter(b => b.status !== 'arrived'), [bookings]);

  // Mobile list view: gộp các lịch cùng group_booking_id (khách đi nhóm) thành 1 card
  const mobileListItems = useMemo(() => {
    const groups = new Map();
    for (const b of listBookings) {
      const key = b.group_booking_id || b.id;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(b);
    }

    const byStart = (a, b) => (a.start_time || '').localeCompare(b.start_time || '');
    const unique = (arr) => [...new Set(arr.map(s => (s || '').trim()).filter(Boolean))];

    return [...groups.entries()].map(([key, members]) => {
      const sorted = [...members].sort(byStart);
      const lead = sorted[0];
      const endTime = sorted.reduce((max, m) => ((m.end_time || '') > max ? m.end_time : max), lead.end_time || '');
      const statuses = unique(sorted.map(m => m.status));
      return {
        key,
        lead,
        members: sorted,
        ids: sorted.map(m => m.id),
        guestCount: sorted.length,
        // Trạng thái chung: tất cả giống nhau → trạng thái đó, khác nhau → 'mixed'
        status: statuses.length === 1 ? statuses[0] : 'mixed',
        hasSpamWarning: sorted.some(isSpamWarningBooking),
        isHold: sorted.every(isHoldBooking),
        endTime,
        // Mỗi khách: mọi dịch vụ của mình (#41); khách khác nhau cách bằng " + "
        serviceNames: unique(sorted.map(serviceNamesOf)).join(' + '),
        // Màu chấm theo nhóm dịch vụ (tra thực đơn để có category)
        dotColor: serviceColor(services.find(s => s.id === lead.service_id) || lead.services),
        notes: unique(sorted.map(m => m.notes)),
        internalNotes: unique(sorted.map(m => m.internal_note))
      };
    }).sort((a, b) => byStart(a.lead, b.lead));
  }, [listBookings, services]);

  return (
    <div className={isMobile ? 'full-view ph-page' : 'full-view full-view-bookings'} style={isMobile ? undefined : { '--staff-count': loading ? 3 : (calendarEmployees.length || 1) }}>
      {/* Điện thoại: Home (Figma H1–H5, #51) thay cho thanh công cụ + lịch / danh sách */}
      {isMobile ? (<>
        <PhoneHome
          branches={branches}
          filterBranch={filterBranch}
          setFilterBranch={setFilterBranch}
          currentDate={currentDate}
          setCurrentDate={setCurrentDate}
          bookings={homeBookings}
          arrivals={arrivals}
          checkingIn={checkingIn}
          onArrivalSwap={handleArrivalSwap}
          onArrivalDone={handleArrivalDone}
          moveRef={homeMoveRef}
          employees={employees}
          schedules={employeeSchedules}
          dayOrder={staffDraft?.branch === filterBranch && staffDraft.date === toDateStr(currentDate) ? staffDraft : dayOrderOf(sysSettings[orderKey(filterBranch)], toDateStr(currentDate))}
          orderRev={sysSettings[orderKey(filterBranch)]?.rev ?? null}
          onStaffOrder={moveStaff}
          tourOrder={asTour(sysSettings[`tour_order_${filterBranch}`])}
          services={services}
          glance={quickNew.open && quickNew.stage === 'peek'}
          onGlanceTap={() => setQuickNew(s => ({ ...s, stage: 'full' }))}
          draft={!!quickDraft}
          loading={homeWaiting({ branchesReady, loadedKey, date: toDateStr(currentDate), branch: filterBranch })}
          loadError={loadError || startError}
          onRetry={handleRetryLoad}
          onRefresh={refreshDay}
          now={now}
          onOpen={(b, opts) => { const row = newestRow(bookingsRef.current, b); if (row) handleOpenDetail(row, opts); }}
          onOpenIntent={handleHomeAssign}
          onCreate={openQuickNew}
          onCheckIn={handleHomeCheckIn}
          onHold={(row) => { const booking = newestRow(bookingsRef.current, row.booking); if (booking) setQuickRow({ row: { ...row, booking }, open: true, ...menuAtOpen(booking) }); }}
          covered={modalOpen || !!detailModal || !!checkInStep?.open || !!quickRow?.open || quickNew.open}
        />
        <QuickCreateSheet open={quickNew.open} init={quickNew} today={toDateStr(new Date())} homeDay={toDateStr(getLogicalDate())} services={services} employees={employees}
          hoursOf={d => dayHours(branches.find(b => b.id === filterBranch)?.opening_hours, d)} loadDay={loadQuickDay} onRefreshServices={refreshServices} busy={isBusy('create')}
          stage={quickNew.stage} onStage={stage => setQuickNew(s => ({ ...s, stage }))} onCreate={createQuick} onClose={closeQuickNew}
          onKeep={keepQuick} />
        <HomeCheckIn step={checkInStep} services={services} staffRows={checkInStep?.staffRows} onRefreshServices={refreshServices} onRefreshStaff={refreshCheckInStaff} onAnswer={answerCheckIn} />
        <QuickActionsSheet open={!!quickRow?.open} row={quickRow?.row} ended={quickRow?.ended} services={services} onPick={handleQuickPick}
          onClose={() => setQuickRow(q => (q ? { ...q, open: false } : q))} />
      </>) : (<>
      {/* Calendar Toolbar */}
      <BookingToolbar
        branches={branches}
        currentDate={currentDate}
        employeeSchedules={employeeSchedules}
        employees={calendarEmployees}
        filterBranch={filterBranch}
        goNext={goNext}
        goPrev={goPrev}
        goToday={goToday}
        isMobile={isMobile}
        isToday={isToday}
        loading={loading}
        openBookingModal={openBookingModal}
        setFilterBranch={setFilterBranch}
        setViewMode={setViewMode}
        viewMode={viewMode}
      />

      {/* Calendar View */}
      {viewMode === 'calendar' ? (
        <CalendarView
          bookingsByEmployee={bookingsByEmployee}
          branches={branches}
          cardDrag={cardDrag}
          currentDate={currentDate}
          dragInfo={dragInfo}
          employeeSchedules={employeeSchedules}
          employees={calendarEmployees}
          filterBranch={filterBranch}
          gridRef={gridRef}
          groupInfoById={groupInfoById}
          handleCardDragStart={handleCardDragStart}
          handleColumnHover={handleColumnHover}
          handleDragStart={handleDragStart}
          handleRetryLoad={handleRetryLoad}
          hoverInfo={hoverInfo}
          loadError={loadError || startError}
          loading={loading}
          now={now}
          nowLineRef={nowLineRef}
          setHoverInfo={setHoverInfo}
        />
      ) : (
        /* List View */
        <BookingListView
          bookings={listBookings}
          groupInfoById={groupInfoById}
          handleOpenDetail={handleOpenDetail}
          handleRetryLoad={handleRetryLoad}
          isMobile={isMobile}
          loadError={loadError || startError}
          loading={loading}
          mobileListItems={mobileListItems}
        />
      )}
      </>)}


      {/* Chỉnh lịch trên điện thoại (Figma Edit Booking) */}
      {isMobile && detailModal && detailEdit && (
        <EditBookingScreen
          key={`${detailModal.id}:${detailGroupMode ? 'g' : ''}`}
          group={detailGroupMode}
          intent={detailIntent}
          onIntentUsed={() => setDetailIntent(null)}
          onOpenGuest={openGroupGuest}
          onOpenGroup={() => openGroupOf(detailModal.group_booking_id)}
          onAddGuest={() => phoneToast('Thêm khách vào nhóm sẽ có ở bản sau')}
          booking={detailModal}
          edit={detailEdit}
          members={getGroupMembers(detailModal)}
          services={services}
          lookup={detailLookup}
          employees={employees}
          schedules={employeeSchedules}
          dayBookings={bookings}
          loadedDate={toDateStr(currentDate)}
          isModified={isPhoneModified}
          onAutoSave={handlePhoneAutoSave}
          onLineSaved={finishPhoneLine}
          hoursOf={d => dayHours(branches.find(b => b.id === detailEdit.branch_id)?.opening_hours, d)}
          onLookAgain={lookAgain}
          onGuestServices={handleGuestServices}
          onGuestStaff={handleGuestStaff}
          onGuestCodes={saveGuestLine}
          onLeaveGroup={handleLeaveGroup}
          busy={isBusy('saveDetailFlow') || isBusy('statusFlow')}
          onEditChange={patch => setDetailEdit(prev => ({ ...prev, ...patch }))}
          onDateTime={handleDateTimeChange}
          loadDay={loadEditDay}
          onRefreshDay={refreshDay}
          onRefreshServices={refreshServices}
          onServiceIds={handleServiceIdsChange}
          onSave={handlePhoneSave}
          onStatus={handlePhoneStatus}
          onClose={closePhoneDetail}
        />
      )}

      {/* Booking Detail Modal */}
      {!isMobile && <BookingDetailModal
        branches={branches}
        calendarRef={calendarRef}
        detailCustomerView={detailCustomerView}
        detailEdit={detailEdit}
        detailModal={detailModal}
        detailModalRef={detailModalRef}
        detailGroupSize={detailGroupMode ? getGroupMembers(detailModal).length : 0}
        detailSaving={isBusy('saveDetail')}
        detailBusy={isBusy('saveDetailFlow') || isBusy('cancelFlow')}
        cancelling={isBusy('cancel')}
        dismissingWarning={!!detailModal && isBusy(`dismiss:${detailModal.id}`)}
        detailTab={detailTab}
        handleCancel={handleCancel}
        handleDateChange={handleDateChange}
        handleDismissWarning={handleDismissWarning}
        handleDuplicate={handleDuplicate}
        handleGenericSearch={handleGenericSearch}
        handleSaveDetail={handleSaveDetail}
        handleSelectSuggestion={handleSelectSuggestion}
        handleTimeChange={handleTimeChange}
        serviceListEditable={false}
        detailLookup={detailLookup}
        handleServiceIdsChange={handleServiceIdsChange}
        isDetailModified={isDetailModified}
        moreMenuRef={moreMenuRef}
        searchSuggestions={searchSuggestions}
        services={services}
        setDetailCustomerView={setDetailCustomerView}
        setDetailEdit={setDetailEdit}
        setDetailModal={setDetailModal}
        setDetailTab={setDetailTab}
        setSearchSuggestions={setSearchSuggestions}
        setShowCalendar={setShowCalendar}
        setShowDetailMore={setShowDetailMore}
        showCalendar={showCalendar}
        showDetailMore={showDetailMore}
      />}

      {/* Create Booking Modal */}
      <CreateBookingModal
        bookForm={bookForm}
        bookModalRef={bookModalRef}
        branches={branches}
        calendarRef={calendarRef}
        checkStaffAvailability={checkStaffAvailability}
        customerView={customerView}
        handleBookSubmit={handleBookSubmit}
        handleGenericSearch={handleGenericSearch}
        handleSelectSuggestion={handleSelectSuggestion}
        isCreating={isBusy('create')}
        modalOpen={modalOpen}
        requestCloseBookModal={requestCloseBookModal}
        searchSuggestions={searchSuggestions}
        selectedService={selectedService}
        services={services}
        isMobile={isMobile}
        onServiceIds={handleBookFormServiceIds}
        setBookForm={setBookForm}
        onBranchChange={setFilterBranch}
        setCustomerView={setCustomerView}
        setModalOpen={setModalOpen}
        setSearchSuggestions={setSearchSuggestions}
        setShowCalendar={setShowCalendar}
        showCalendar={showCalendar}
      />

      {/* Drag & Drop Confirmation Popup */}
      <DragConfirmDialog
        dragConfirm={dragConfirm}
        dragConfirmRef={dragConfirmRef}
        handleDragCancel={handleDragCancel}
        handleDragConfirm={handleDragConfirm}
        dragSaving={dragSaving}
      />
    </div >
  );
}

export default Bookings;
