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
// File notification-empty.png và notification-badge.png chỉ còn cho máy đang giữ sw.js cũ: bản phát hành sau bản này thì xóa được
const ANDROID = /Android/i.test(self.navigator?.userAgent || '');
const EMPTY = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAGAAAABgCAYAAADimHc4AAAAO0lEQVR42u3BMQEAAADCoPVPbQhfoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgNcAkGAAAXyEu2cAAAAASUVORK5CYII=';
// Hình nhỏ trên thanh trạng thái Android: mèo liếc sang phải (chủ chọn 31/12). Tải hỏng thì Chrome dùng logo của nó, nên cũng nằm ngay đây
const BADGE = 'data:image/png;base64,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';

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
    badge: BADGE, // một màu: Android chỉ dùng phần không trong suốt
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
