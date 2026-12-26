// Check-in từ Home: khách đáp vào đâu, và giữ dữ liệu đứng yên trong lúc check-in chạy. Logic thuần, không React.

// Khách vừa tới nằm ở mục nào sau khi check-in (sections = homeSections của dữ liệu mới).
// ids theo thứ tự trên màn: "Lịch chưa sắp xếp" ở trên, rồi "Nhân viên". at = null: không hiện ở hai mục đó.
export function landing(sections, ids) {
  const rows = (groups) => groups.flatMap(g => g.rows.map(r => r.booking.id)).filter(id => ids.includes(id));
  const unassigned = rows(sections.unassigned);
  const staff = rows(sections.serving);
  return { at: unassigned.length ? 'unassigned' : staff.length ? 'staff' : null, ids: [...unassigned, ...staff] };
}

// Khách mà lần check-in này đã đổi (before = các lịch lúc bấm, updated = lịch máy chủ trả về)
export const changedBy = (before, updated) => {
  const ids = new Set(updated.map(b => b.id));
  return ids.size ? before.filter(b => ids.has(b.id)) : before;
};

// frozen: { id: lịch lúc bấm }. Từ lúc bấm tới lúc mèo bay, tải lại hay realtime không được chuyển dòng đi trước
export const freezeRows = (bookings, frozen) => (Object.keys(frozen).length
  ? bookings.map(b => frozen[b.id] || b) : bookings);

// Trả lời check-in không kèm hồ sơ khách → giữ của lịch cũ
export function mergeCheckedIn(bookings, updated) {
  const byId = new Map(updated.map(b => [b.id, b]));
  return bookings.map(b => (byId.has(b.id) ? { ...b, ...byId.get(b.id) } : b));
}

export const checkInText = (name, count) => (count > 1 ? `Đã check-in nhóm ${name} (${count} người)` : `Đã check-in ${name}`);

// Khóa của dữ liệu đã tải. Home chỉ hiện khung chờ khi ngày + chi nhánh đang xem chưa phải dữ liệu đã tải;
// tải lại đúng ngày đó (sau khi lưu, realtime…) thì các dòng ở yên trên màn
export const dayKey = (dateStr, branchId) => `${dateStr}|${branchId || ''}`;
export const needsBars = (loadedKey, wantedKey) => loadedKey !== wantedKey;
