// Nút dưới cùng vừa đổi thành "Đóng" (check-in xong) hoặc "Thanh toán" (hết giờ dịch vụ) ngay dưới ngón tay: khóa một lát,
// để cú bấm định cho nút cũ không đóng màn hay đánh dấu đã thanh toán (27/12). Bấm lúc khóa thì bỏ hẳn, không để dành.
// Chỉ mở một lịch đã tới thì không khóa.
export const PAY_LOCK_MS = 1500;

export function createPayLock({ now = () => performance.now() } = {}) {
  let shown; // việc của nút đang hiện: 'arrived' | 'close' | 'completed' | … (lúc "Đang lưu…" thì chưa tính)
  let until = 0;
  let pressed = null;
  return {
    // Gọi mỗi lần vẽ. Trả true khi khóa vừa bắt đầu
    see({ busy, button }) {
      if (busy || button === shown) return false;
      const starts = shown !== undefined && (button === 'close' || button === 'completed');
      shown = button;
      until = starts ? now() + PAY_LOCK_MS : 0;
      return starts;
    },
    press() { pressed = now(); },
    // Ngón tay trượt ra ngoài nút rồi mới nhấc (không thành cú bấm): quên lần đặt tay đó
    drop() { pressed = null; },
    // Cú bấm này có tính không (đặt ngón tay xuống lúc còn khóa thì không)
    tap() {
      const from = pressed ?? now();
      pressed = null;
      return from >= until;
    }
  };
}
