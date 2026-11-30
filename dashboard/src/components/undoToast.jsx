import { toast } from 'react-toastify';

// Thông báo "đã lưu" kèm nút Hoàn tác (tự lưu trên màn Chỉnh lịch). Bấm Hoàn tác thì đóng thông báo rồi gọi onUndo.
export function undoToast(text, onUndo, { autoClose = 5000 } = {}) {
  return toast.success(({ closeToast }) => (
    <span className="undo-toast">
      <span className="undo-toast-t">{text}</span>
      <button type="button" className="undo-toast-b tap"
        onClick={e => { e.stopPropagation(); closeToast?.(); onUndo(); }}>
        Hoàn tác
      </button>
    </span>
  ), { position: 'bottom-right', autoClose, closeOnClick: false });
}
