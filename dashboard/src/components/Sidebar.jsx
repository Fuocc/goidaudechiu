import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { toast } from './appToast';
import { subscribeRealtime, REALTIME_RECONNECTED } from '../realtime';
import { useWebPush } from '../hooks/useWebPush';
import { usePhoneTopColor } from '../hooks/usePhoneTopColor';
import { TOP_LEVEL } from '../utils/phoneTopColor';
import { getMutedBranchIds, getCurrentPushEndpoint } from '../utils/notificationPrefs';
import '../styles/sidebar.css';
import logo from '../assets/logo.svg';
import { Tooltip } from '../components/ui/tooltip';
import geminiLogo from '../assets/gemini-logo.svg';
import AIChatPanel from './AIChatPanel';
import { getBooking, getDashboardNotifications, markNotificationRead, markAllNotificationsRead, deleteNotification, updateNotificationPreferences } from '../api';
import { isHoldBooking } from '../utils/booking';
import { shortBranchName } from '../utils/format';
import { clickableProps } from '../utils/a11y';
import { useAppUI } from '../context/AppUIContext';
import { useBusy } from '../hooks/useBusy';
import { useBackClose } from '../hooks/useBackClose';
import { LEVEL } from '../utils/backLayers';
import BusyLabel from './BusyLabel';
import { CalendarIcon, BellIcon, SmileIcon, TagIcon, StoreIcon, UsersIcon, UserIcon, ClockIcon, ExternalLinkIcon, SettingsIcon, LogOutIcon } from './sidebar/SidebarIcons';
import NotificationPanel from './sidebar/NotificationPanel';
import NotificationScreen from './sidebar/NotificationScreen';
import { createWrites } from './sidebar/notifWrites';
import { phoneToast } from './phoneToast';
import { onPushOpen } from '../utils/pushOpen';
import { useIsMobile } from '../hooks/useIsMobile';
import { serviceNames } from '../pages/bookings/serviceList';

function Sidebar({ user, onLogout }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [logoutMenuOpen, setLogoutMenuOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const { gotoBooking, aiReplyTarget, chatOpen: aiChatOpen, setChatOpen: setAiChatOpen, registerPhoneActions, setPhoneOverlay, setPhoneUnread } = useAppUI();
  const isMobile = useIsMobile();
  const toggleAiChat = () => setAiChatOpen(prev => !prev);
  // Home trên điện thoại (H1) có thanh nổi + / chat riêng → ẩn nút Gemini nổi, chừa chỗ cho thanh nổi dưới chat
  const onPhoneHome = location.pathname === '/';
  // "Chat AI" từ thẻ lịch → mở chat panel (AIChatPanel tự gắn ngữ cảnh)
  useEffect(() => { if (aiReplyTarget) setAiChatOpen(true); }, [aiReplyTarget]);

  // Thanh trạng thái trên điện thoại theo màu của menu / Chat khi đang mở
  const menuRef = useRef(null);
  const chatRef = useRef(null);
  usePhoneTopColor(mobileOpen, menuRef, TOP_LEVEL.menu);
  usePhoneTopColor(aiChatOpen, chatRef, TOP_LEVEL.chat);

  const profileRef = useRef(null);
  const popoverRef = useRef(null);
  const role = user?.publicMetadata?.role;
  const isAdmin = role === 'admin' || role === 'dev';

  // ---- Click Outside Handler for Floating Logout Popover ----
  useEffect(() => {
    function handleClickOutside(event) {
      if (profileRef.current && !profileRef.current.contains(event.target)) {
        if (popoverRef.current && popoverRef.current.contains(event.target)) {
          return;
        }
        setLogoutMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // ---- VAPID Web Push Notification Hook ----
  const { isSupported, isSubscribed, loading: pushLoading, subscribe } = useWebPush();
  const autoSubscribeTriedRef = useRef(false);

  // Tự động đăng ký push đúng 1 lần mỗi lần mở app (không lặp lại khi thất bại).
  // - Đã cấp quyền: đăng ký ngay.
  // - Chưa hỏi quyền: đợi thao tác đầu tiên của người dùng (trình duyệt bắt buộc) rồi mới hỏi.
  useEffect(() => {
    if (!isSupported || pushLoading || isSubscribed || autoSubscribeTriedRef.current) return;

    const runSilentSubscribe = async () => {
      autoSubscribeTriedRef.current = true;
      const result = await subscribe({ silent: true });
      if (!result.ok && result.error !== 'cooldown' && result.error !== 'Quyền thông báo bị từ chối.') {
        // Chỉ báo 1 lần mỗi phiên, không dùng alert chặn màn hình
        try {
          if (!sessionStorage.getItem('yoi_push_warned')) {
            sessionStorage.setItem('yoi_push_warned', '1');
            toast.info('Trình duyệt này chưa bật được thông báo đẩy. Hãy thử Chrome/Safari bản mới hoặc kiểm tra cài đặt thông báo.', { autoClose: 6000 });
          }
        } catch (e) { /* ignore */ }
      }
    };

    if (Notification.permission === 'granted') {
      runSilentSubscribe();
      return;
    }

    if (Notification.permission === 'default') {
      const onFirstInteraction = () => {
        document.removeEventListener('click', onFirstInteraction);
        document.removeEventListener('keydown', onFirstInteraction);
        runSilentSubscribe();
      };
      document.addEventListener('click', onFirstInteraction);
      document.addEventListener('keydown', onFirstInteraction);
      return () => {
        document.removeEventListener('click', onFirstInteraction);
        document.removeEventListener('keydown', onFirstInteraction);
      };
    }
    // permission === 'denied': không làm gì
  }, [isSupported, pushLoading, isSubscribed, subscribe]);

  // ---- Notifications State & Real-time Listeners ----
  const [notifications, setNotifications] = useState(() => {
    try {
      const saved = localStorage.getItem('yoi_notifications');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [panelOpen, setPanelOpen] = useState(false);
  const [loadingNotifs, setLoadingNotifs] = useState(true);
  const [notifsFailed, setNotifsFailed] = useState(false);
  const [activeFilter, setActiveFilter] = useState('all'); // 'all' | 'unread' | 'branch:<tên ngắn chi nhánh>'
  const [shouldRenderPanel, setShouldRenderPanel] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const panelRef = useRef(null);

  const closeTimerRef = useRef(null);
  const closePanel = useCallback(() => {
    setIsClosing(true);
    setPanelOpen(false);
    clearTimeout(closeTimerRef.current);
    closeTimerRef.current = setTimeout(() => {
      setShouldRenderPanel(false);
      setIsClosing(false);
    }, 150);
  }, []);

  const togglePanel = useCallback((e) => {
    if (e) {
      e.stopPropagation();
      e.preventDefault();
    }
    if (panelOpen) {
      closePanel();
    } else {
      clearTimeout(closeTimerRef.current); // vừa đóng đã mở lại: hẹn giờ đóng cũ không được gỡ bảng vừa mở
      setIsClosing(false);
      setShouldRenderPanel(true);
      setTimeout(() => {
        setPanelOpen(true);
      }, 10);
    }
  }, [panelOpen, closePanel]);

  // Click outside handler
  useEffect(() => {
    if (!panelOpen || isMobile) return; // trên điện thoại thông báo là cả một màn, không có "bên ngoài"

    function handleClickOutside(event) {
      if (panelRef.current && !panelRef.current.contains(event.target)) {
        closePanel();
      }
    }

    document.addEventListener('click', handleClickOutside);
    return () => {
      document.removeEventListener('click', handleClickOutside);
    };
  }, [panelOpen, closePanel, isMobile]);

  // Sync to localStorage as offline/instant-load cache
  useEffect(() => {
    localStorage.setItem('yoi_notifications', JSON.stringify(notifications));
  }, [notifications]);

  // Chi nhánh người dùng đã tắt thông báo (Clerk unsafeMetadata). Dùng chuỗi làm key để deps ổn định.
  const mutedKey = getMutedBranchIds(user).join(',');
  const mutedBranchIds = useMemo(() => (mutedKey ? mutedKey.split(',') : []), [mutedKey]);

  // Đồng bộ cài đặt lên server để lọc push khi gửi (thiết bị mới đăng ký / tự sửa khi lần lưu trước lỗi).
  // Chỉ chạy khi đã có user (tránh ghi đè bằng danh sách rỗng lúc user chưa tải xong) và thiết bị đã đăng ký push.
  useEffect(() => {
    if (!user?.id || !isSubscribed) return;
    let cancelled = false;
    (async () => {
      const endpoint = await getCurrentPushEndpoint();
      if (cancelled) return;
      updateNotificationPreferences({ muted_branch_ids: mutedBranchIds, endpoint })
        .catch(err => console.warn('[push] Không đồng bộ được cài đặt thông báo:', err.message));
    })();
    return () => { cancelled = true; };
  }, [user?.id, isSubscribed, mutedBranchIds]);

  // Màn trên điện thoại: đánh dấu đọc / xóa. Gửi lỗi thì trả thẻ về như cũ và báo.
  const notificationsRef = useRef(notifications);
  notificationsRef.current = notifications;
  const removedRef = useRef(new Map()); // id → thông báo vừa xóa, để trả lại khi gửi lỗi
  const [writes] = useState(() => createWrites({
    sendRead: markNotificationRead,
    sendDelete: async (id) => { await deleteNotification(id); removedRef.current.delete(id); },
    onReadFail: (id, read, err) => {
      if (err?.status === 404) { // máy khác vừa xóa
        setNotifications(prev => prev.filter(n => n.id !== id));
        phoneToast('Thông báo này đã được xóa', { toastId: 'notif-already-deleted' });
        return;
      }
      setNotifications(prev => prev.map(n => (n.id === id ? { ...n, read } : n)));
      phoneToast('Chưa lưu được, thử lại nhé', { toastId: 'notif-read-failed' });
    },
    onDeleteFail: (ids) => {
      const back = ids.map(id => removedRef.current.get(id)).filter(Boolean);
      ids.forEach(id => removedRef.current.delete(id));
      setNotifications(prev => [...prev, ...back.filter(b => !prev.some(n => n.id === b.id))]
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)));
      phoneToast(ids.length > 1 ? `Chưa xóa được ${ids.length} thông báo, thử lại nhé` : 'Chưa xóa được thông báo, thử lại nhé', { toastId: 'notif-delete-failed' });
    }
  }));
  const setNotifRead = (id, read) => {
    writes.setRead(id, read);
    setNotifications(prev => prev.map(n => (n.id === id ? { ...n, read } : n)));
  };
  const removeNotifs = (ids) => {
    notificationsRef.current.forEach((n) => { if (ids.includes(n.id)) removedRef.current.set(n.id, n); });
    writes.remove(ids);
    setNotifications(prev => prev.filter(n => !ids.includes(n.id)));
  };

  // quiet: kéo để tải lại → danh sách cũ nằm yên trên màn, lỗi thì ném ra cho người gọi báo
  const fetchNotifications = useCallback(async ({ quiet = false } = {}) => {
    if (!quiet) setLoadingNotifs(true);
    const mark = writes.mark();
    try {
      const data = await getDashboardNotifications();
      if (data) {
        const mapped = data.map(n => {
          const bk = n.bookings || {};
          const customerName = bk.temporary_name || bk.customers?.name || n.customer_name || 'Khách Lạ';
          const serviceName = serviceNames(bk) || n.service_name || 'Dịch vụ';
          const branchName = bk.branches?.name || n.branch_name || 'Chi nhánh';
          const employeeName = bk.employees?.name || '';
          const numGuests = bk.num_guests || 1;
          const startTime = bk.start_time || n.start_time || '';
          const notes = bk.notes || '';
          return {
            id: n.id,
            bookingId: n.booking_id,
            bookingDate: bk.booking_date || n.booking_date,
            branchId: bk.branch_id || n.branch_id || null,
            title: n.title,
            customerName,
            serviceName,
            branchName,
            employeeName,
            numGuests,
            startTime,
            notes,
            // Chỉ màn trên điện thoại dùng: lịch đã hủy / đổi giờ so với lúc đặt (notifList.js)
            bookingStatus: bk.status,
            activeGuests: bk.active_guests,
            bookedTime: n.start_time,
            bookedDate: n.booking_date,
            groupId: bk.group_booking_id || null,
            time: new Date(n.created_at).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
            createdAt: n.created_at,
            read: n.read
          };
        }).filter(n => !(n.branchId && mutedBranchIds.includes(n.branchId)));
        setNotifications(writes.overlay(mapped, mark));
      }
      setNotifsFailed(false);
    } catch (err) {
      console.error('Error fetching notifications:', err);
      setNotifsFailed(true);
      if (quiet) throw err;
    } finally {
      if (!quiet) setLoadingNotifs(false);
    }
  }, [mutedBranchIds, writes]);

  useEffect(() => {
    fetchNotifications();
  }, [fetchNotifications]);

  // Mở màn trên điện thoại: tải lại, vì thông báo dùng chung, người khác có thể vừa đọc hoặc xóa
  useEffect(() => {
    if (panelOpen && isMobile) fetchNotifications();
  }, [panelOpen, isMobile, fetchNotifications]);

  const unreadCount = notifications.filter(n => !n.read).length;
  useEffect(() => { setPhoneUnread(unreadCount); }, [setPhoneUnread, unreadCount]);

  // Nút lọc theo chi nhánh: sinh từ các chi nhánh đang có thông báo ("CN 1", "CN 2", ...)
  const branchFilterLabels = useMemo(() => {
    const labels = new Set(notifications.map(n => shortBranchName(n.branchName)).filter(Boolean));
    return [...labels].sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }));
  }, [notifications]);

  const getGroupedNotifications = () => {
    const groups = {};

    // Filter notifications based on activeFilter ('all' | 'unread' | 'branch:<tên ngắn chi nhánh>')
    const filtered = notifications.filter(n => {
      if (activeFilter === 'unread') return !n.read;
      if (activeFilter.startsWith('branch:')) return shortBranchName(n.branchName) === activeFilter.slice('branch:'.length);
      return true;
    });

    filtered.forEach(n => {
      let dateKey = 'Lịch sử';
      if (n.createdAt) {
        const d = new Date(n.createdAt);
        const today = new Date();
        const yesterday = new Date();
        yesterday.setDate(today.getDate() - 1);

        if (d.toDateString() === today.toDateString()) {
          dateKey = 'Hôm nay';
        } else if (d.toDateString() === yesterday.toDateString()) {
          dateKey = 'Hôm qua';
        } else {
          const day = String(d.getDate()).padStart(2, '0');
          const month = String(d.getMonth() + 1).padStart(2, '0');
          const year = d.getFullYear();
          dateKey = `Ngày ${day}/${month}/${year}`;
        }
      }

      if (!groups[dateKey]) {
        groups[dateKey] = [];
      }
      groups[dateKey].push(n);
    });

    return groups;
  };

  // Đăng xuất / đánh dấu đọc / xóa thông báo đang chạy → khóa nút (chặn bấm đúp gửi 2 request).
  // Key kèm id thông báo để chỉ khóa đúng thẻ đang xử lý.
  const { run, isBusy } = useBusy();

  const toggleReadStatus = (id, currentRead) => run(`notif:read:${id}`, async () => {
    setNotifications(prev => prev.map(n => n.id === id ? { ...n, read: !currentRead } : n));
    try {
      await markNotificationRead(id, !currentRead);
    } catch (err) {
      console.error('Error toggling read status:', err);
    }
  });

  const markAsRead = async (id) => {
    setNotifications(prev => prev.map(n => n.id === id ? { ...n, read: true } : n));
    try {
      await markNotificationRead(id, true);
    } catch (err) {
      console.error('Error marking as read:', err);
    }
  };

  const markAllAsRead = () => run('notif:readAll', async () => {
    setNotifications(prev => prev.map(n => ({ ...n, read: true })));
    try {
      await markAllNotificationsRead();
    } catch (err) {
      console.error('Error marking all as read:', err);
    }
  });

  // Bấm đúp xóa trước khi thẻ kịp biến mất → lần 2 lỗi và khôi phục danh sách cũ (thẻ hiện lại);
  // run() theo id chặn lần gọi thứ 2.
  const deleteNotif = (id) => run(`notif:delete:${id}`, async () => {
    const originalNotifications = [...notifications];
    setNotifications(prev => prev.filter(n => n.id !== id));
    try {
      await deleteNotification(id);
    } catch (err) {
      console.error('Error deleting notification:', err);
      setNotifications(originalNotifications);
    }
  });

  const handleLogout = () => run('logout', onLogout);


  // Dedup set: prevent same booking from being processed by both Supabase Realtime & SSE
  const processedBookingsRef = useRef(new Set());

  const handleNewBooking = useCallback((booking) => {
    // 1) Filter out temporary holds ("Khách đang đặt")
    if (isHoldBooking(booking)) return;

    // Chi nhánh đã tắt thông báo trong Cài đặt cá nhân → không kêu chuông
    if (booking.branch_id && mutedBranchIds.includes(booking.branch_id)) return;

    // Dedup: skip if this booking was already processed recently.
    // Nhóm khách (cùng group_booking_id) tạo nhiều lịch cùng lúc → chỉ kêu chuông 1 lần cho cả nhóm.
    const dedupKey = booking.group_booking_id || booking.id;
    if (dedupKey && processedBookingsRef.current.has(dedupKey)) {
      return;
    }
    if (dedupKey) {
      processedBookingsRef.current.add(dedupKey);
      // Auto-cleanup after 10 seconds to prevent memory leak
      setTimeout(() => processedBookingsRef.current.delete(dedupKey), 10000);
    }

    // Play a gentle soft bell sound
    try {
      const context = new (window.AudioContext || window.webkitAudioContext)();
      const osc = context.createOscillator();
      const gain = context.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, context.currentTime); // D5
      osc.frequency.setValueAtTime(880.00, context.currentTime + 0.1); // A5
      gain.gain.setValueAtTime(0.08, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.00001, context.currentTime + 0.35);
      osc.connect(gain);
      gain.connect(context.destination);
      osc.start();
      osc.stop(context.currentTime + 0.35);
    } catch (e) {

    }

    // Fetch the notifications list from our Service Role backend API after 1.5 seconds,
    // which automatically grabs the rich booking details (guest counts, therapist names, notes).
    setTimeout(() => {
      fetchNotifications();
    }, 1500);
  }, [fetchNotifications, mutedBranchIds]);


  const handleNotifClick = (n) => {
    if (!isMobile) markAsRead(n.id);
    else if (!n.read) setNotifRead(n.id, true);
    closePanel();

    if (n.bookingId && n.bookingDate) {
      // Trang Lịch hẹn đọc target từ context (kể cả khi được mở sau, lúc đang ở trang khác)
      gotoBooking({
        bookingId: n.bookingId,
        bookingDate: n.bookingDate,
        branchId: n.branchId,
        branchName: n.branchName,
        groupId: n.groupId
      });

      if (location.pathname !== '/') {
        navigate('/');
      }
    }
  };

  // Bấm thông báo của điện thoại: đọc lại lịch để biết ngày, chi nhánh lúc này (có thể đã dời từ khi báo) rồi mở
  const openPushed = useRef(null);
  openPushed.current = async (id) => {
    document.activeElement?.blur?.(); // ghi chú đang gõ được lưu như khi rời ô
    closePanel();
    setAiChatOpen(false);
    try {
      const b = await getBooking(id);
      gotoBooking({ bookingId: b.id, bookingDate: b.booking_date, branchId: b.branch_id, groupId: b.group_booking_id, pushed: true });
      if (location.pathname !== '/') navigate('/');
    } catch (err) {
      phoneToast(err.status ? 'Không mở được lịch này, có thể lịch đã bị xóa' : 'Không mở được lịch, kiểm tra mạng rồi thử lại nhé', { toastId: 'push-open' });
    }
  };
  useEffect(() => onPushOpen(id => openPushed.current(id)), []);

  // Lịch mới → phát chuông + tải lại thông báo. Dùng kết nối SSE chung đã xác thực
  // (bỏ Supabase Realtime: dashboard không còn truy cập thẳng database bằng anon key).
  useEffect(() => {
    return subscribeRealtime({
      'booking.created': (booking) => { if (booking) handleNewBooking(booking); },
      // Kết nối lại sau khi đứt → tải lại danh sách thông báo (có thể đã lỡ lịch mới)
      [REALTIME_RECONNECTED]: () => { fetchNotifications(); }
    });
  }, [handleNewBooking, fetchNotifications]);

  // ---- Dynamic Sections Definition based on Mockup ----
  const adminSections = [
    {
      title: 'TRANG CHỦ',
      items: [
        { path: '/', label: 'Lịch hẹn', icon: CalendarIcon },
        {
          label: 'Thông báo',
          icon: BellIcon,
          onClick: (e) => { togglePanel(e); }
        }
      ]
    },
    {
      title: 'QUẢN LÍ',
      items: [
        { path: '/customers', label: 'Khách hàng', icon: SmileIcon },
        { path: '/services', label: 'Dịch vụ', icon: TagIcon }
      ]
    },
    {
      title: 'DOANH NGHIỆP',
      items: [
        { path: '/branches', label: 'Chi nhánh', icon: StoreIcon },
        { path: '/employees', label: 'Nhân viên', icon: UsersIcon },
        { path: '/schedules', label: 'Lịch NV', icon: ClockIcon },
        { path: '/share-link', label: 'Share link', icon: ExternalLinkIcon }
      ]
    }
  ];

  const staffSections = [
    {
      title: 'TRANG CHỦ',
      items: [
        { path: '/', label: 'Lịch hẹn', icon: CalendarIcon },
        {
          label: 'Thông báo',
          icon: BellIcon,
          onClick: (e) => { togglePanel(e); }
        }
      ]
    },
    {
      title: 'QUẢN LÍ',
      items: [
        { path: '/customers', label: 'Khách hàng', icon: SmileIcon }
      ]
    }
  ];

  const sectionsToRender = isAdmin ? adminSections : staffSections;

  const roleLabel = role === 'dev' ? 'Developer' : role === 'admin' ? 'Quản trị viên' : 'Nhân viên';

  // Close sidebar and notif panel on route change (mobile and desktop)
  useEffect(() => {
    setMobileOpen(false);
    closePanel();
  }, [location.pathname, closePanel]);

  // Lock body scroll when mobile sidebar is open, or AI Chat / notifications are open on mobile
  useEffect(() => {
    const isMobile = window.innerWidth <= 768;
    if (mobileOpen || ((aiChatOpen || panelOpen) && isMobile)) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => { document.body.style.overflow = ''; };
  }, [mobileOpen, aiChatOpen, panelOpen]);

  const toggleMobile = useCallback(() => {
    setMobileOpen(prev => !prev);
    closePanel();
  }, [closePanel]);

  const closeMobile = useCallback(() => {
    setMobileOpen(false);
  }, []);

  // Quay lại trên Android: đóng menu / bảng thông báo / Chat đang mở
  useBackClose(mobileOpen, closeMobile, LEVEL.menu);
  useBackClose(panelOpen, closePanel, LEVEL.notifications);
  useBackClose(aiChatOpen, () => setAiChatOpen(false), LEVEL.chat);

  // Home trên điện thoại: chuông mở màn thông báo (#57), ảnh tài khoản mở menu (tới #58)
  useEffect(() => {
    registerPhoneActions({ notifications: () => togglePanel(), menu: toggleMobile });
  }, [registerPhoneActions, togglePanel, toggleMobile]);
  useEffect(() => { setPhoneOverlay(panelOpen || mobileOpen); }, [setPhoneOverlay, panelOpen, mobileOpen]);

  const userDisplayName = user?.fullName || user?.primaryEmailAddress?.emailAddress?.split('@')[0] || 'Admin';
  const firstLetter = userDisplayName[0].toUpperCase();

  return (
    <>
      {/* Mobile Overlay */}
      <div
        className={`sidebar-overlay${mobileOpen ? ' visible' : ''}`}
        onClick={closeMobile}
      />

      {/* Desktop / Tablet / Mobile Sidebar */}
      <aside ref={menuRef} className={`sidebar${mobileOpen ? ' mobile-open' : ''}`}>
        {/* Header with Logo and Right-aligned Gemini */}
        <div className="sidebar-header">
          <div className="sidebar-logo">
            <img src={logo} alt="Logo" />
          </div>
          <Tooltip content={aiChatOpen ? "Tắt trợ lí AI" : "Mở trợ lí AI"}>
            <button
              className={`sidebar-header-gemini${aiChatOpen ? ' active' : ''}`}
              aria-label={aiChatOpen ? "Tắt trợ lí AI" : "Mở trợ lí AI"}
              onClick={(e) => {
                e.preventDefault();
                closePanel();
                toggleAiChat();
              }}
            >
              <img src={geminiLogo} alt="AI"/>
            </button>
          </Tooltip>
        </div>

        {/* Dynamic Categorized Sidebar Links */}
        <nav className="sidebar-nav">
          {sectionsToRender.map(section => (
            <div className="sidebar-section" key={section.title}>
              <div className="sidebar-section-title">{section.title}</div>
              <div className="sidebar-section-items">
                {section.items.map(item => {
                  if (item.onClick) {
                    return (
                      <button
                        key={item.label}
                        className={`sidebar-link${panelOpen ? ' active' : ''}`}
                        onClick={item.onClick}
                        title={item.label}
                      >
                        <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                          <item.icon />
                          {item.label === 'Thông báo' && unreadCount > 0 && (
                            <div className="notif-badge"></div>
                          )}
                        </div>
                        <span className="sidebar-label">{item.label}</span>
                      </button>
                    );
                  }
                  return (
                    <NavLink
                      key={item.path}
                      to={item.path}
                      end={item.path === '/'}
                      className={({ isActive }) => `sidebar-link${isActive ? ' active' : ''}`}
                      title={item.label}
                    >
                      <item.icon />
                      <span className="sidebar-label">{item.label}</span>
                    </NavLink>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Footer Area with Dynamic Text circular Avatar, Float Logout and bottom Settings Link */}
        <div className="sidebar-footer">

          {/* Floating Absolute Logout Popover above profile card */}
          {logoutMenuOpen && (
            <div className="logout-popover" ref={popoverRef}>
              {/* User Info Header */}
              <div className="logout-popover-header">
                {user?.imageUrl ? (
                  <img src={user.imageUrl} alt="Avatar" className="sidebar-user-avatar avatar-lg" style={{ objectFit: 'cover' }} />
                ) : (
                  <div className="sidebar-user-avatar avatar-lg">
                    {firstLetter}
                  </div>
                )}
                <div className="logout-popover-header-info">
                  <div className="logout-popover-header-name">{userDisplayName}</div>
                  <div className="logout-popover-header-role">{roleLabel}</div>
                </div>
              </div>

              {/* Menu Actions */}
              <div className="logout-popover-menu">
                <NavLink
                  to="/user-settings"
                  className="logout-popover-btn"
                  style={{ textDecoration: 'none' }}
                  onClick={() => setLogoutMenuOpen(false)}
                >
                  <UserIcon />
                  <span>Thông tin</span>
                </NavLink>
                <NavLink
                  to="/user-settings"
                  className="logout-popover-btn"
                  style={{ textDecoration: 'none' }}
                  onClick={() => setLogoutMenuOpen(false)}
                >
                  <BellIcon />
                  <span>Thông báo</span>
                </NavLink>
              </div>

              <div className="logout-popover-bottom">
                <button
                  className="logout-popover-btn"
                  onClick={handleLogout}
                  disabled={isBusy('logout')}
                  aria-busy={isBusy('logout')}
                >
                  <BusyLabel busy={isBusy('logout')} text="Đang đăng xuất...">
                    <LogOutIcon />
                    <span>Đăng xuất</span>
                  </BusyLabel>
                </button>
              </div>

            </div>
          )}

          {/* Dynamic Circular User Profile (first letter of Name, toggles float Logout popover) */}
          <div
            className="sidebar-user"
            onClick={() => setLogoutMenuOpen(prev => !prev)}
            {...clickableProps(() => setLogoutMenuOpen(prev => !prev))}
            aria-label="Tài khoản"
            ref={profileRef}
          >
            {user?.imageUrl ? (
              <img src={user.imageUrl} alt="Avatar" className="sidebar-user-avatar avatar-sm" style={{ objectFit: 'cover' }} />
            ) : (
              <div className="sidebar-user-avatar avatar-sm">
                {firstLetter}
              </div>
            )}
            <div className="sidebar-user-name">
              {userDisplayName}
            </div>
          </div>

          {/* Cài đặt Link positioned at the very bottom */}
          {isAdmin && (
            <NavLink
              to="/settings"
              className={({ isActive }) => `sidebar-link sidebar-settings-link${isActive ? ' active' : ''}`}
              title="Cài đặt"
            >
              <SettingsIcon />
              <span className="sidebar-label">Cài đặt</span>
            </NavLink>
          )}

        </div>
      </aside>

      {/* Notifications Slide-over Sheet */}
      {isMobile ? shouldRenderPanel && (
        <NotificationScreen
          items={notifications}
          loading={loadingNotifs}
          failed={notifsFailed}
          closing={isClosing}
          onBack={closePanel}
          onSettings={() => { closePanel(); navigate('/user-settings'); }}
          onRetry={fetchNotifications}
          onRefresh={() => fetchNotifications({ quiet: true })}
          onRead={setNotifRead}
          onRemove={removeNotifs}
          onOpen={handleNotifClick}
        />
      ) : <NotificationPanel
        activeFilter={activeFilter}
        branchFilterLabels={branchFilterLabels}
        closePanel={closePanel}
        deleteNotif={deleteNotif}
        getGroupedNotifications={getGroupedNotifications}
        handleNotifClick={handleNotifClick}
        isBusy={isBusy}
        isClosing={isClosing}
        loadingNotifs={loadingNotifs}
        markAllAsRead={markAllAsRead}
        panelOpen={panelOpen}
        panelRef={panelRef}
        setActiveFilter={setActiveFilter}
        setPanelOpen={setPanelOpen}
        shouldRenderPanel={shouldRenderPanel}
        toggleReadStatus={toggleReadStatus}
      />}

      {/* AI Chat Slide-over Sheet (Floating like Notifications) */}
      <div
        ref={chatRef}
        className={`ai-chat-panel-floating${aiChatOpen ? ' visible' : ''}${onPhoneHome ? ' with-phone-bar' : ''}`}
        onClick={e => e.stopPropagation()}
      >
        <AIChatPanel
          onClose={() => setAiChatOpen(false)}
          currentBranchId=""
        />
      </div>
      {/* Floating AI Chat Button (Mobile/Tablet only) */}
      <button
        className={`float-gemini-btn${onPhoneHome ? ' hide-on-phone' : ''}`}
        onClick={(e) => {
          e.preventDefault();
          closePanel();
          toggleAiChat();
        }}
        title="Trợ lý AI (Ý Chatbot)"
        aria-label="Mở trợ lý AI"
      >
        <img src={geminiLogo} alt="AI Chat" />
      </button>
    </>
  );
}

export default Sidebar;
