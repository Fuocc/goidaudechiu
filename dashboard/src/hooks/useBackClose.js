import { useEffect, useRef } from 'react';
import { createBackLayers, createExitGuard } from '../utils/backLayers';
import { phoneToast } from '../components/phoneToast';

// Chữ hiện khi quay lại ở Home mà không còn gì đang mở (chủ chốt 25/12)
const EXIT_TEXT = 'Quay lại lần nữa để thoát';

// Chỉ Android có CloseWatcher. iPhone và máy tính giữ nguyên như cũ, kể cả phím Esc.
export const backSupported = () => typeof window !== 'undefined'
  && typeof window.CloseWatcher === 'function' && /Android/i.test(navigator.userAgent);

const layers = createBackLayers({
  watch: (onClose) => {
    const w = new window.CloseWatcher();
    w.onclose = onClose;
    return w;
  },
  defer: f => setTimeout(f, 0)
});

// Đăng ký một lớp đang mở: quay lại (hoặc Esc trên bàn phím nối với điện thoại) gọi close. Trả hàm gỡ.
// Đang gõ dở thì rời ô trước, như khi bấm nút đóng: ô tự lưu (tên, ghi chú) kịp lưu chữ vừa gõ.
export function openBackLayer(level, close) {
  if (!backSupported()) return () => {};
  const layer = {
    level,
    close: () => {
      const el = document.activeElement;
      if (!el?.matches?.('input, textarea')) { close(); return; }
      el.blur();
      setTimeout(() => { if (layers.isOpen(layer)) close(); }, 0);
    }
  };
  return layers.open(layer);
}

// Màn / khay đang mở (open) → quay lại gọi onBack, luôn là bản mới nhất. onBack = đúng việc nút đóng của màn đó làm.
export function useBackClose(open, onBack, level) {
  const ref = useRef(onBack);
  ref.current = onBack;
  useEffect(() => (open ? openBackLayer(level, () => ref.current?.()) : undefined), [open, level]);
}

// Home trên điện thoại: quay lại lần đầu hỏi, lần hai mới thoát.
// Chỉ hỏi khi lần quay lại kế tiếp thật sự rời app; còn trang trước trong app thì về trang đó như cũ.
export function useExitConfirm() {
  useEffect(() => {
    const nav = window.navigation;
    if (!backSupported() || !nav) return undefined;
    const guard = createExitGuard({
      layers,
      canLeave: () => nav.canGoBack === false,
      show: (onGone) => {
        const id = phoneToast(EXIT_TEXT, { autoClose: false, onClose: onGone });
        return () => phoneToast.dismiss(id);
      }
    });
    nav.addEventListener('currententrychange', guard.refresh);
    return () => { nav.removeEventListener('currententrychange', guard.refresh); guard.stop(); };
  }, []);
}
