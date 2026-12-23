import { toast as base } from 'react-toastify';
import { MOBILE_BREAKPOINT } from '../hooks/useIsMobile';
import { phoneToast } from './phoneToast';

// toast dùng chung cho các màn hiện trên cả điện thoại và máy tính (trang Lịch hẹn, Chat, bảng thông báo).
// Máy tính: thông báo react-toastify như cũ. Điện thoại: thông báo B2 ở trên cùng, vì góc dưới bị thanh nổi + / Chat che (#63).
const show = (kind) => (text, options = {}) => (window.innerWidth <= MOBILE_BREAKPOINT
  ? phoneToast(text, { toastId: options.toastId, autoClose: options.autoClose })
  : base[kind](text, options));

export const toast = { success: show('success'), error: show('error'), info: show('info'), warn: show('warn') };
