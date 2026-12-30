/**
 * Lịch do khách tự đặt từ website (chưa đăng nhập). Ai cũng gõ được SĐT của người khác, nên:
 *  - hồ sơ khách đã có không bao giờ bị sửa theo form; tên khách gõ chỉ nằm trên lịch (temporary_name);
 *  - câu trả lời không chứa gì của hồ sơ hay của lịch, và giống hệt nhau dù SĐT đã có hồ sơ hay chưa.
 */
const comparable = (name) => String(name || '').normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();

// Tên riêng cần ghi lên lịch: tên khách gõ khi khác tên trong hồ sơ, trùng thì null (dùng tên hồ sơ)
const ownName = (typedName, customer) => (comparable(typedName) === comparable(customer?.name) ? null : typedName);

// Website chỉ cần biết đặt được hay không; màn xác nhận dùng lại những gì khách vừa gõ
const publicReply = () => ({ ok: true });

/**
 * Đổi tên trong một lịch chỉ đổi tên riêng của lịch đó; hồ sơ khách không bao giờ đổi tên theo (chủ 30/12).
 * Tên có thể tới bằng temporary_name, hoặc customer_update.name (app bản cũ): cả hai thành temporary_name. Lịch vẫn gắn khách.
 * Trùng tên hồ sơ → null, lịch hiện tên hồ sơ. customer_update chỉ còn SĐT / email / thói quen, không đổi gì thì bỏ.
 * @param customer hồ sơ hiện tại của khách mà lịch sẽ gắn { name, phone, email, habits }; null = không đọc
 */
const tidy = (name) => String(name || '').normalize('NFC').replace(/\s+/g, ' ').trim();
function keepOwnName(booking, change, customer) {
  const linked = change.customer_id !== undefined ? change.customer_id : booking.customer_id;
  const next = { ...change };
  // Dọn khoảng trắng thừa của tên mới gõ; tên đang lưu gửi lại y nguyên thì để yên, không tính là vừa đổi tên
  const clean = (name) => (name && name === booking.temporary_name ? name : tidy(name) || null);
  if (typeof next.temporary_name === 'string') next.temporary_name = clean(next.temporary_name);
  if (!linked) return next;
  const cu = change.customer_update;
  if (cu && typeof cu === 'object') {
    const { name, ...rest } = cu;
    if (name !== undefined) next.temporary_name = clean(name);
    const edited = ['phone', 'email', 'habits'].some(k => rest[k] !== undefined && (rest[k] || null) !== (customer?.[k] || null));
    next.customer_update = edited ? rest : undefined;
  }
  if (next.temporary_name && customer && tidy(next.temporary_name) === tidy(customer.name)) next.temporary_name = null;
  return next;
}

module.exports = { ownName, publicReply, keepOwnName };
