// Lời báo khi tự lưu tên / ghi chú / khách đặt không thành (Bookings.jsx › autoSaveContact).
// Không có nút gửi lại: thông báo có thể nằm đó rất lâu, gửi lại lúc đó dễ đè lên bản mới hơn của máy khác.
// lost = đã rời màn có chữ vừa gõ → ghi chữ đó vào thông báo để người dùng gõ lại được.
export function autoSaveProblem(err, change, who, { lost = false } = {}) {
  const what = (change.notes !== undefined ? 'ghi chú' : change.name !== undefined ? 'tên khách' : 'khách đặt') + (who ? ` của ${who}` : '');
  const typed = lost && (change.notes ?? change.name);
  const tail = typed ? `: “${typed}”` : '';
  if (err.slow) return `Mạng chậm, chưa rõ ${what} đã lưu chưa${tail}`;
  // Lời của máy chủ chỉ dùng khi nó từ chối bằng tiếng Việt (như check-in, checkInSend.js)
  const said = err.status < 500 && /[^\x00-\x7f]/.test(err.message || '');
  return `${said ? err.message : `Chưa lưu được ${what}`}${tail}`;
}
