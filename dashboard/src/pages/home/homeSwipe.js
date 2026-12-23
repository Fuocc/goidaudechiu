// Vuốt trên Home (#51): vuốt trái = sang Chat; trên dải tuần = đổi tuần. Logic thuần, PhoneHome chuyển sự kiện chạm vào đây.
// Mỗi lần đặt tay luôn tính lại từ đầu, và lần chạm bị trình duyệt giành để cuộn (pointercancel) thì bỏ:
// không thì lần nhấc tay sau (VD chạm ô check-in) bị đo từ chỗ cũ và thành "vuốt trái" (#60).
const SWIPE = 60;
const isSwipe = (dx, dy) => Math.abs(dx) >= SWIPE && Math.abs(dx) > Math.abs(dy) * 1.5;

// down / up nhận { x, y, id, week }; id = pointerId, week = đặt tay trên dải tuần.
// up trả 'chat' | 'nextWeek' | 'prevWeek' | null
export function createSwipe() {
  let start = null;
  return {
    down(p) { start = p; },
    cancel() { start = null; },
    up(p) {
      if (!start || start.id !== p.id) return null;
      const { x, y, week } = start;
      start = null;
      const dx = p.x - x, dy = p.y - y;
      if (!isSwipe(dx, dy)) return null;
      if (week) return dx < 0 ? 'nextWeek' : 'prevWeek';
      return dx < 0 ? 'chat' : null;
    }
  };
}
