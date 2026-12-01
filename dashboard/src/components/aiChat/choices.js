// Lựa chọn bấm được dưới câu hỏi của AI (#42, owner 1/12): khách nào / "Cả nhóm" / dịch vụ gần nhất.
// Bấm = gửi câu lệnh như người dùng gõ, kèm lịch của khách được chọn.

const valid = (c) => c && typeof c.label === 'string' && c.label && typeof c.command === 'string' && c.command;

/** Nút chỉ hiện trên tin AI MỚI NHẤT của hội thoại, khi chưa ai trả lời và không đang gửi. */
export function shownChoices(messages = [], messageId, { sending = false } = {}) {
  if (sending) return [];
  const last = messages.at(-1);
  if (!last || last.id !== messageId || last.sender !== 'ai' || last.undone) return [];
  return Array.isArray(last.choices) ? last.choices.filter(valid) : [];
}

/** Câu lệnh + lịch gắn kèm khi bấm 1 lựa chọn; null nếu lựa chọn không hợp lệ. */
export function choiceSend(choice) {
  if (!valid(choice)) return null;
  const ids = Array.isArray(choice.reply_to_booking_ids) ? choice.reply_to_booking_ids.filter(Boolean) : [];
  return { command: choice.command, replyIds: ids.length ? ids : undefined };
}
