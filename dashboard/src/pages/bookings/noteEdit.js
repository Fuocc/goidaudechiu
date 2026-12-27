// Rời ô ghi chú: trả chữ cần lưu, hoặc null khi không lưu gì.
// typed = chữ người dùng vừa gõ (null = chỉ chạm vào ô); shown = chữ trong ô; saved = đã lưu; sending = đang gửi (nếu có).
// Chỉ lưu chữ đã gõ: ô có hiện sai hay trống thì chạm vào rồi rời đi cũng không xóa được ghi chú đã lưu.
// held = lần lưu cả nhóm vừa bị từ chối vì khách khác có ghi chú mới: phải sửa tiếp mới lưu, chỉ rời ô thì không
export function noteToSend({ typed, shown, saved, sending, held }) {
  if (held || typed === null || typed !== shown) return null;
  return typed === (sending ?? saved) ? null : typed;
}
