// Vuốt trên Home (#51): vuốt trái = sang Chat; dải ngày tự cuộn nên không tính là vuốt. Logic thuần, PhoneHome chuyển sự kiện chạm vào đây.
// Mỗi lần đặt tay luôn tính lại từ đầu, và lần chạm bị trình duyệt giành để cuộn (pointercancel) thì bỏ:
// không thì lần nhấc tay sau (VD chạm ô check-in) bị đo từ chỗ cũ và thành "vuốt trái" (#60).
const SWIPE = 60;
const isSwipe = (dx, dy) => Math.abs(dx) >= SWIPE && Math.abs(dx) > Math.abs(dy) * 1.5;

// down / up nhận { x, y, id, week }; id = pointerId, week = đặt tay trên dải ngày.
// up trả 'chat' | null
export function createSwipe() {
  let start = null;
  return {
    down(p) { start = p.week ? null : p; },
    cancel() { start = null; },
    up(p) {
      if (!start || start.id !== p.id) return null;
      const { x, y } = start;
      start = null;
      const dx = p.x - x, dy = p.y - y;
      return isSwipe(dx, dy) && dx < 0 ? 'chat' : null;
    }
  };
}
