// Chờ tối đa ms; lỗi hoặc quá giờ → false. Việc đang chạy vẫn chạy tiếp
const inTime = (ms, run) => new Promise((resolve) => {
  const id = setTimeout(resolve, ms, false);
  Promise.resolve().then(run).then(() => true, () => false).then((ok) => { clearTimeout(id); resolve(ok); });
});

/**
 * Đăng xuất thì điện thoại này thôi nhận thông báo đặt lịch (chủ 30/12). Gọi khi còn đăng nhập, trước signOut().
 * Chỉ máy này (theo endpoint): nhân viên dùng chung tài khoản, các máy khác vẫn nhận. send = request của api.js.
 * Bình thường chỉ xóa trên máy chủ: đăng nhập lại là useWebPush gửi lại đăng ký cũ, iPhone không phải bật lại.
 * Máy chủ không trả lời kịp hoặc từ chối → hủy đăng ký ngay trên máy: tin gửi tới không còn chỗ nhận, đăng nhập lại thì đăng ký mới.
 * Không bao giờ báo lỗi và không giữ việc đăng xuất quá khoảng 3 giây.
 */
export async function stopPushHere(send, { nav = globalThis.navigator, ms = 2000, localMs = 1000 } = {}) {
  let subscription = null;
  const removed = await inTime(ms, async () => {
    const registration = await nav?.serviceWorker?.getRegistration();
    subscription = await registration?.pushManager?.getSubscription() || null;
    if (!subscription) return;
    await send('/notifications/unsubscribe', { method: 'POST', body: JSON.stringify({ endpoint: subscription.endpoint }) });
  });
  if (!removed && subscription) await inTime(localMs, () => subscription.unsubscribe());
}
