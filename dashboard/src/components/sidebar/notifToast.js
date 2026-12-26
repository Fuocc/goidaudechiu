import { toastDuration } from '../../pages/bookings/autoSave.js';
import { createBin } from './notifBin.js';

// "Đã xóa thông báo" + "Hoàn tác" của màn Thông báo: dùng thông báo B2 chung của app (phoneToast), không tự vẽ.
// notifBin giữ giờ (5 giây, tính lại khi xóa thêm); thông báo đóng vì hết giờ, vuốt đi hay rời màn đều gửi lệnh xóa, trừ khi bấm Hoàn tác.
export const UNDO_MS = toastDuration('', { action: true });

export function createDeletes({ toast, commit, onUndo, onClose, ...clock }) {
  let id = null; // thông báo đang mở
  let turn = 0; // lượt xóa: thông báo của lượt cũ báo đóng trễ thì không đụng tới lượt mới
  const hide = () => {
    const old = id;
    id = null; // bỏ trước khi đóng, vì đóng là onClose báo về ngay
    if (old !== null) toast.dismiss(old);
    onClose?.();
  };
  const bin = createBin({ commit, onClose: hide, wait: UNDO_MS, ...clock });
  const undo = () => { const ids = bin.undo(); if (ids.length) onUndo(ids); };
  const options = mine => ({
    autoClose: false,
    firm: true, // thanh che thẻ đầu: vuốt xóa tiếp hay kéo để cuộn mà trúng thanh thì không được đóng nó
    onAction: undo,
    // Bấm Hoàn tác thì thông báo báo đóng trước rồi mới gọi onAction: không được gửi xóa ở đây
    onClose: ({ acted }) => {
      if (id === null || mine !== turn) return;
      if (acted) id = null; else bin.close();
    }
  });
  return {
    has: bin.has,
    close: bin.close,
    add: (n) => {
      const count = bin.add(n);
      const text = count > 1 ? `Đã xóa ${count} thông báo` : 'Đã xóa thông báo';
      if (id === null) id = toast(text, options(++turn)); else toast.update(id, text, options(turn));
    }
  };
}
