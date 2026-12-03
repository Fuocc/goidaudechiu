// Quản trị (admin/dev): được thêm chi nhánh, vào trang /branches
export const isAdminRole = (role) => role === 'admin' || role === 'dev';
