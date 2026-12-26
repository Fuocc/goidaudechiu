const CAPTURE = { capture: true };

// Khay mở bằng chạm giữ trượt lên ngay dưới ngón tay: lúc nhấc tay, trình duyệt có thể gửi một cú click vào đúng nút nằm ở đó
// ("Hủy lịch", "Khách này đã tới"…). Gọi guardRelease() ngay khi chạm giữ có tác dụng, trước khi mở khay: cả trang bỏ cú click ấy,
// chỉ nhận bấm khi một cú đặt tay mới bắt đầu sau đó. Bàn phím / trình đọc màn hình (detail 0) không bị chặn.
export function guardRelease(win = window) {
  const off = () => {
    win.removeEventListener('click', onClick, CAPTURE);
    win.removeEventListener('pointerdown', onDown, CAPTURE);
  };
  const onDown = e => { if (e.isPrimary !== false) off(); }; // ngón thứ hai không tính
  const onClick = e => {
    off();
    if (!e.detail) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  win.addEventListener('click', onClick, CAPTURE);
  win.addEventListener('pointerdown', onDown, CAPTURE);
  return off;
}
