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
 * Màn Chi tiết gửi lại mọi ô khi lưu, nên customer_update mang tên ĐANG HIỆN trên lịch. Tên đó là tên riêng của lịch
 * (khách gõ online) và nhân viên không sửa nó → giữ trên lịch, không chép đè vào hồ sơ.
 * @param customer hồ sơ hiện tại của booking.customer_id { name, phone, email, habits }
 */
function keepOwnName(booking, change, customer) {
  const cu = change.customer_update;
  const sameCustomer = change.customer_id === undefined || change.customer_id === booking.customer_id;
  if (!booking.customer_id || !booking.temporary_name || !sameCustomer || cu?.name !== booking.temporary_name) return change;
  const edited = ['phone', 'email', 'habits'].some(k => (cu[k] || null) !== (customer[k] || null));
  return {
    ...change,
    temporary_name: booking.temporary_name,
    customer_update: edited ? { ...cu, name: customer.name } : undefined
  };
}

module.exports = { ownName, publicReply, keepOwnName };
