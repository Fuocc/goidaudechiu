import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';

/**
 * Giao tiếp giữa các phần của app (thay cho window.dispatchEvent + sessionStorage trước đây):
 *  - refreshBookings(): AI chat vừa đổi lịch → trang Lịch hẹn tải lại (theo dõi bookingsRefreshKey)
 *  - gotoBooking(target): bấm thông báo → trang Lịch hẹn chuyển tới đúng chi nhánh/ngày rồi cuộn tới lịch.
 *    Target nằm trong context nên vẫn còn khi trang Lịch hẹn được mở sau (đang ở trang khác).
 *  - askAI(target): "Chat AI" từ thẻ lịch → Sidebar mở chat panel, AIChatPanel gắn target làm ngữ cảnh trả lời.
 *  - chatOpen / setChatOpen: trợ lý AI đang mở (Sidebar vẽ panel, Home trên điện thoại đổi thanh nổi H5).
 *  - phoneAction(name): Home trên điện thoại mở 'notifications' / 'menu' — Sidebar đăng ký bằng registerPhoneActions.
 *  - phoneOverlay: bảng thông báo / menu của Sidebar đang mở đè lên Home → Home ẩn thanh nổi.
 *  - phoneUnread: số thông báo chưa đọc (Sidebar) → chấm trên chuông ở Home.
 */
const AppUIContext = createContext(null);

export function AppUIProvider({ children }) {
  const [bookingsRefreshKey, setBookingsRefreshKey] = useState(0);
  const [gotoTarget, setGotoTarget] = useState(null); // { bookingId, bookingDate, branchId, branchName?, groupId? }
  const [aiReplyTarget, setAiReplyTarget] = useState(null); // { bookingIds, label }
  const [chatOpen, setChatOpen] = useState(false);
  const [phoneOverlay, setPhoneOverlay] = useState(false);
  const [phoneUnread, setPhoneUnread] = useState(0);
  const phoneActionsRef = useRef({});
  const registerPhoneActions = useCallback((actions) => { phoneActionsRef.current = actions; }, []);
  const phoneAction = useCallback((name) => phoneActionsRef.current[name]?.(), []);

  const refreshBookings = useCallback(() => setBookingsRefreshKey(k => k + 1), []);
  const gotoBooking = useCallback((target) => setGotoTarget({ ...target }), []);
  const clearGotoTarget = useCallback(() => setGotoTarget(null), []);
  const askAI = useCallback((target) => setAiReplyTarget({ ...target }), []);
  const clearAiReplyTarget = useCallback(() => setAiReplyTarget(null), []);

  const value = useMemo(
    () => ({ bookingsRefreshKey, refreshBookings, gotoTarget, gotoBooking, clearGotoTarget, aiReplyTarget, askAI, clearAiReplyTarget, chatOpen, setChatOpen, registerPhoneActions, phoneAction, phoneOverlay, setPhoneOverlay, phoneUnread, setPhoneUnread }),
    [bookingsRefreshKey, refreshBookings, gotoTarget, gotoBooking, clearGotoTarget, aiReplyTarget, askAI, clearAiReplyTarget, chatOpen, registerPhoneActions, phoneAction, phoneOverlay, phoneUnread]
  );

  return <AppUIContext.Provider value={value}>{children}</AppUIContext.Provider>;
}

export function useAppUI() {
  const ctx = useContext(AppUIContext);
  if (!ctx) throw new Error('useAppUI phải được dùng bên trong <AppUIProvider>');
  return ctx;
}
