// Ô "Nhân viên" của "Lịch mới": xóa hoặc sửa chữ trong ô → bỏ nhân viên đã chọn trước đó.
export function typeStaff(form, text) {
  if (text === (form.employee_search || '')) return form;
  return { ...form, employee_search: text, employee_id: '', employee_picked: false };
}

// Tên hiện trong ô khi nhân bản lịch: chỉ hiện khi thật sự có nhân viên được chép theo.
export function copiedStaffName(edit) {
  return edit.employee_id ? edit.employee_search || '' : '';
}
