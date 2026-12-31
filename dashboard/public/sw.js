// Ép Service Worker mới kích hoạt ngay lập tức khi cài đặt
self.addEventListener('install', function (event) {
  self.skipWaiting();
});

// Ép Service Worker kiểm soát tất cả các tab ngay khi được kích hoạt
self.addEventListener('activate', function (event) {
  event.waitUntil(clients.claim());
});

// Android: thiếu icon, hoặc tải icon không được, thì Chrome tự vẽ một ô chữ cái ("G" của tên miền).
// Nên hình trong suốt 96x96 nằm ngay đây, không phải tải lúc thông báo tới. Máy tính cần logo; iPhone bỏ qua icon và badge
// File notification-empty.png chỉ còn cho máy đang giữ sw.js cũ: bản phát hành sau bản này thì xóa được
const ANDROID = /Android/i.test(self.navigator?.userAgent || '');
const EMPTY = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAGAAAABgCAYAAADimHc4AAAAO0lEQVR42u3BMQEAAADCoPVPbQhfoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgNcAkGAAAXyEu2cAAAAASUVORK5CYII=';

// Lắng nghe sự kiện đẩy (Push Event) từ Server gửi tới.
// Lọc theo chi nhánh đã được làm ở server (push_subscriptions.muted_branch_ids): đăng ký với userVisibleOnly
// nên mọi push nhận được đều PHẢI hiện thông báo, không được bỏ qua ở đây (Chrome sẽ hiện thông báo mặc định
// và có thể thu hồi quyền push).
self.addEventListener('push', function (event) {
  let data = { title: 'Ý Ơi Spa', body: 'Bạn có một thông báo mới từ hệ thống!' };
  if (event.data) {
    try { data = event.data.json(); } catch (e) { data = { title: 'Ý Ơi Spa', body: event.data.text() }; }
  }
  event.waitUntil(self.registration.showNotification(data.title, {
    body: data.body,
    icon: ANDROID ? EMPTY : '/favicon-256x256.png',
    badge: '/notification-badge.png', // một màu: Android chỉ dùng phần không trong suốt
    vibrate: [100, 50, 100],
    // Mỗi lịch một tag: lịch khác nhau thì xếp chồng, tin mới của cùng lịch thì thay tin cũ. Server cũ không gửi tag → luôn xếp chồng
    tag: data.tag || `yoi-${Date.now()}-${Math.random()}`,
    renotify: true,
    data: { url: data.url || '/' },
    actions: [{ action: 'open', title: 'Xem lịch' }]
  }));
});

// Lịch cần mở được cất vào Cache cho trang tự lấy (src/utils/pushOpen.js): app đang ngủ có thể lỡ tin nhắn,
// và iPhone có lúc mở app ở trang đầu thay vì đúng địa chỉ
async function remember(id) {
  try {
    const cache = await caches.open('yoi-open');
    await cache.put('/__open', new Response(JSON.stringify({ id, at: Date.now() })));
  } catch (e) { /* vẫn còn địa chỉ và tin nhắn */ }
}

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '/', self.location.origin);
  const url = target.origin === self.location.origin ? target.href : self.location.origin;
  const booking = target.searchParams.get('booking');

  event.waitUntil((async () => {
    if (booking) await remember(booking);
    const list = (await clients.matchAll({ type: 'window', includeUncontrolled: true })).filter(c => 'focus' in c);
    const client = list.find(c => c.focused) || list.find(c => c.visibilityState === 'visible') || list[0];
    if (!client) return clients.openWindow ? clients.openWindow(url) : undefined;
    // Không tải lại trang đang mở: có thể đang gõ dở
    try { await client.focus(); } catch (e) { if (clients.openWindow) return clients.openWindow(url); }
    if (booking) client.postMessage({ type: 'open-booking', booking });
    return undefined;
  })());
});
