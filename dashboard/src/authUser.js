// Người đang đăng nhập, cho các việc chạy sau khi chờ mạng (tự lưu xếp hàng): đổi người giữa chừng thì bỏ,
// không gửi bằng tài khoản của người sau và không hiện thông báo của người trước.
let current = null;
export const setSignedInUser = (id) => { current = id || null; };
export const signedInUser = () => current;
