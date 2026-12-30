/**
 * Máy nào đang gọi API: máy vừa đổi lịch thì không cần thông báo điện thoại về chính việc đó (chủ 30/12).
 * Tính theo máy, không theo tài khoản: nhiều nhân viên dùng chung một tài khoản đăng nhập.
 * Dashboard gửi mã ngắn của địa chỉ nhận push (src/utils/thisPhone.js). Mã chỉ để so trên server, không ghi log, không gửi cho máy khác.
 * Mọi việc chạy tiếp từ request (await, đọc database, AI) đều còn nhớ máy này.
 */
const { AsyncLocalStorage } = require('async_hooks');
const { createHash } = require('crypto');
const store = new AsyncLocalStorage();

// Dùng lại header đã được mọi bản server cho phép (CORS): thêm header mới thì server bản cũ sẽ chặn hết lệnh lưu
const HEADER = 'x-dashboard-source';

const deviceOf = (endpoint) => createHash('sha256').update(String(endpoint)).digest('hex').slice(0, 32);

// Đặt sau khi đã đọc body
function rememberDevice(req, _res, next) {
  const sent = req.headers[HEADER];
  store.run(typeof sent === 'string' && /^[0-9a-f]{32}$/.test(sent) ? sent : null, next);
}
// null = không biết: khách đặt online, app bản cũ, máy chưa bật thông báo, việc tự chạy
const currentDevice = () => store.getStore() || null;

module.exports = { rememberDevice, currentDevice, deviceOf };
