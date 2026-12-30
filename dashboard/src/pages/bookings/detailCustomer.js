// Chi tiết lịch trên máy tính, "Tạo Khách Mới" có số điện thoại: tạo hồ sơ khách (cùng cách dò số trùng với điện thoại,
// customerSave.js) rồi gắn vào lịch. Không có số thì tên gõ là tên riêng của lịch, như trước.
import { customerPayload, formError } from './customerForm.js';

// Giờ đã chọn thật chưa: ô giờ trống là '--:--', đang gõ dở là '--:30'
export const hasTime = t => /^\d{2}:\d{2}/.test(t || '');

// → null (không có khách mới để tạo) | { error } | { data }
export function newCustomer(edit) {
  if (edit.customer_id || !String(edit.customer_phone || '').trim()) return null;
  const form = { name: edit.customer_name || '', code: '84', phone: edit.customer_phone, email: edit.customer_email || '', note: edit.customer_habits || '' };
  const error = formError(form);
  return error ? { error: error.text } : { data: customerPayload(form) };
}

// Form sau khi đã có hồ sơ: như vừa chọn khách đó, nên bấm lưu lại không tạo khách lần nữa
const withCustomer = (edit, c) => ({
  ...edit, customer_id: c.id, customer_name: c.name, customer_phone: c.phone || '', customer_email: c.email || '', customer_habits: c.habits || '',
  customer_picked: c, customer_search: c.name
});

// Chỉ các ô khách của form, để điền vào màn đang mở mà không đè giờ, ghi chú
export const customerFields = ({ customer_id, customer_name, customer_phone, customer_email, customer_habits, customer_picked, customer_search }) => (
  { customer_id, customer_name, customer_phone, customer_email, customer_habits, customer_picked, customer_search });

// Ô của hồ sơ mà kết quả tìm khách không trả về: chưa biết đang lưu gì, không phải là trống
export const missingFields = c => (c ? ['phone', 'email', 'habits'].filter(k => c[k] === undefined) : []);
// Các ô phải khóa: khách đang ở trong form vừa được chọn mà chưa có bản đang lưu
export const lockedFields = edit => (edit.customer_picked?.id === edit.customer_id ? missingFields(edit.customer_picked) : []);

// Hồ sơ vừa tải xong → điền các ô còn thiếu. full = null: không tải được, ô vẫn khóa. Trong lúc chờ đã sang khách khác thì thôi
export function fillCustomer(edit, id, full) {
  const missing = edit && edit.customer_id === id ? lockedFields(edit) : [];
  if (!missing.length) return edit;
  if (full?.id !== id) return { ...edit, customer_unread: id };
  const got = Object.fromEntries(missing.map(k => [k, full[k] ?? null]));
  return { ...edit, ...Object.fromEntries(missing.map(k => [`customer_${k}`, got[k] || ''])), customer_picked: { ...edit.customer_picked, ...got }, customer_unread: null };
}
export const lockedText = edit => (!lockedFields(edit).length ? ''
  : edit.customer_unread === edit.customer_id ? 'Chưa tải được thông tin khách. Chọn lại khách để sửa.' : 'Đang tải thông tin khách…');

/** Tạo khách nếu cần → form để lưu, hoặc null = dừng (chưa lưu gì, đã báo lý do bằng say) */
export async function linkNewCustomer(edit, save, say) {
  const asked = newCustomer(edit);
  if (!asked) return edit;
  if (asked.error) { say(asked.error); return null; }
  const { customer, unsure } = await save(asked.data);
  if (unsure) say('Mạng chậm, chưa rõ đã lưu khách chưa. Bấm lưu lại để kiểm tra');
  return customer ? withCustomer(edit, customer) : null;
}
