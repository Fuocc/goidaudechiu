// Mã ngắn của máy này (từ địa chỉ nhận thông báo đẩy), gửi kèm mỗi lệnh lưu để máy vừa đổi lịch không nhận thông báo về chính việc đó.
// Chưa có mã (chưa bật thông báo, vừa mở app) → không gửi gì, ai cũng nhận như trước. Không bao giờ làm chậm hay chặn việc lưu.
let current = null;

/** Gọi mỗi khi biết đăng ký push của máy này (null = không có) */
export async function rememberPhone(subscription) {
  try {
    if (!subscription?.endpoint) { current = null; return; }
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(subscription.endpoint));
    current = [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
  } catch { current = null; }
}

// Chỉ lệnh thay đổi. Tên header: server bản cũ đã cho phép sẵn, header mới sẽ bị chặn (backend/lib/requestDevice.js)
export const phoneHeader = (method) => (current && method && method !== 'GET' ? { 'X-Dashboard-Source': current } : {});
