// Vuốt thông báo B2 để đóng: vuốt lên hoặc sang ngang. Chỉ là phép tính, không đụng tới trang.
// firm (màn Thông báo): không đóng khi vuốt ngang, và chỉ hất lên rõ ràng mới đóng, vì đóng là gửi lệnh xóa

// Đi quá 6px mới coi là vuốt; khóa theo hướng đi nhiều hơn ('x' ngang, 'y' dọc)
export function lockAxis(dx, dy) {
  if (Math.hypot(dx, dy) < 6) return null;
  return Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
}

// Vị trí thông báo khi đang kéo: theo một hướng; kéo xuống bị ghì (chỉ đi 1/4)
export function dragOffset(axis, dx, dy, firm = false) {
  if (axis === 'x') return { x: firm ? dx / 4 : dx, y: 0 };
  if (axis === 'y') return { x: 0, y: dy < 0 ? dy : dy / 4 };
  return { x: 0, y: 0 };
}

// Thả tay → 'left' | 'right' | 'up' (đóng theo hướng đó) hoặc null (bật về chỗ cũ)
export function swipeEnd({ axis, dx, dy, ms, width, firm = false }) {
  const t = Math.max(1, ms);
  if (firm) return axis === 'y' && -dy > 30 && -dy / t > 0.5 ? 'up' : null;
  if (axis === 'x') {
    const far = Math.abs(dx) > width * 0.35;
    const flick = Math.abs(dx) > 30 && Math.abs(dx) / t > 0.5;
    return far || flick ? (dx < 0 ? 'left' : 'right') : null;
  }
  if (axis === 'y' && dy < 0) {
    const far = -dy > 30;
    const flick = -dy > 12 && -dy / t > 0.4;
    return far || flick ? 'up' : null;
  }
  return null;
}

// Chạm vào chữ của thông báo: 'open' = mở hết chữ tại chỗ (đang gập còn 4 dòng), 'keep' = không làm gì, 'pass' = như thường (đóng).
// selecting = đang bôi đen chữ để sao chép
export function noticeTap({ long, open, selecting = false }) {
  if (open || selecting) return 'keep';
  return long ? 'open' : 'pass';
}
