// Mở Chỉnh lịch / Lịch nhóm kèm một việc làm ngay trên màn đó (intent): ghi chú, hoặc đổi trạng thái.
// "Cả nhóm đã tới" từ Home gửi ngay lúc màn vừa mở (chủ 27/12); việc khác đợi màn trượt vào xong.
// Màn chọn (giờ, dịch vụ, nhân viên) đã mở sẵn từ đầu → null.
export const SLIDE_MS = 380;

export function openWork(intent) {
  if (intent === 'note') return { note: true, wait: SLIDE_MS };
  if (!intent?.startsWith('status:')) return null;
  const to = intent.slice(7);
  return { to, wait: to === 'arrived' ? 0 : SLIDE_MS };
}
