// Các lần check-in đã gửi, chưa có trả lời. Nằm ngoài trang nên rời Home rồi quay lại vẫn thấy khách đang chờ,
// và Home đang mở lúc có trả lời là nơi nhận kết quả (kể cả khi Home gửi đi đã đóng).
// Trả lời tới lúc không có Home nào mở: giữ lại chừng này cho lần quay lại, để vẫn có thông báo kèm "Hoàn tác"
const FRESH_MS = 2 * 60 * 1000;

export function createPending(now = Date.now) {
  const rows = new Map(); // id → lịch lúc bấm
  const listeners = new Set();
  let missed = []; // { ids, arrival, at }
  return {
    start: bookings => bookings.forEach(b => rows.set(b.id, b)),
    has: id => rows.has(id),
    rows: () => Object.fromEntries(rows),
    // arrival: kết quả đã lưu; null: lỗi hoặc thôi không check-in
    finish(ids, arrival) {
      ids.forEach(id => rows.delete(id));
      if (arrival && !listeners.size) missed.push({ ids, arrival, at: now() });
      listeners.forEach(f => f(ids, arrival));
    },
    listen(f) {
      listeners.add(f);
      const late = missed.filter(m => now() - m.at < FRESH_MS);
      missed = [];
      late.forEach(m => f(m.ids, m.arrival));
      return () => listeners.delete(f);
    }
  };
}

export const pendingCheckIns = createPending();
