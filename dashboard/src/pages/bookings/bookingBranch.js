// Chi nhánh của form tạo lịch luôn = chi nhánh đang xem trên lịch (docs/booking-rules.md).
// Đổi sang chi nhánh khác → bỏ nhân viên đã chọn (thuộc danh sách chi nhánh cũ), để tự xếp ở chi nhánh mới.
export function formWithViewBranch(form, viewBranchId) {
  if (!form || !viewBranchId || form.branch_id === viewBranchId) return form;
  const next = { ...form, branch_id: viewBranchId };
  if (form.branch_id) {
    next.employee_id = '';
    next.employee_search = '';
  }
  return next;
}
