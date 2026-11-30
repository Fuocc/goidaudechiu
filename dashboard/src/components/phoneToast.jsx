import { toast, cssTransition } from 'react-toastify';
import { ArrowUDownLeft } from '@phosphor-icons/react';
import { toastDuration } from '../pages/bookings/autoSave';

// Thông báo trên điện thoại theo Figma B2 (nền tối, trên cùng màn hình, không biểu tượng / nút đóng / thanh thời gian).
// Có onAction thì kèm nút (VD "Hoàn tác"): bấm nút thì đóng thông báo rồi gọi onAction.
// Thời gian: chữ ngắn 2s, dài 3.5s, có nút 5s.
// Trượt xuống từ trên + hiện dần theo đường cong của app; đóng thì trượt lên và mờ đi (docs/ui-motion.md)
const slide = cssTransition({ enter: 'b2-enter', exit: 'b2-exit', collapseDuration: 300 });

export function phoneToast(text, { onAction, actionLabel = 'Hoàn tác' } = {}) {
  const action = typeof onAction === 'function';
  return toast(({ closeToast }) => (
    <div className="b2-toast-in">
      <p className="b2-toast-t">{text}</p>
      {action && (
        <button type="button" className="b2-toast-b tap tap-light"
          onClick={e => { e.stopPropagation(); closeToast?.(); onAction(); }}>
          <ArrowUDownLeft size={20} color="#fff" />
          <span>{actionLabel}</span>
        </button>
      )}
    </div>
  ), {
    position: 'top-center',
    transition: slide,
    className: 'b2-toast',
    icon: false,
    closeButton: false,
    hideProgressBar: true,
    closeOnClick: !action,
    autoClose: toastDuration(text, { action })
  });
}

// Thông báo kèm nút Hoàn tác (tự lưu trên màn Chỉnh lịch)
export const undoToast = (text, onUndo) => phoneToast(text, { onAction: onUndo });
