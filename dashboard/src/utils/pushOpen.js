// Bấm thông báo trên điện thoại → mở đúng lịch đó (public/sw.js). Ba đường tới đây, vì không đường nào chắc trên mọi máy:
// địa chỉ /?booking=… khi app vừa được mở, tin nhắn từ service worker khi app đang mở, và Cache khi app ngủ hoặc mở ở trang đầu.
const FRESH_MS = 60000; // lần bấm cũ hơn thì thôi
const SAME_MS = 5000;   // cùng một lần bấm tới bằng hai đường

// Chỉ nói "đã bị xóa" khi máy chủ trả lời là không có lịch đó (404)
export const cannotOpen = (status) => (status === 404 ? 'Không mở được lịch này, có thể lịch đã bị xóa'
  : status ? 'Không mở được lịch, thử lại nhé' : 'Không mở được lịch, kiểm tra mạng rồi thử lại nhé');

export function createPushOpen({ win = window, now = Date.now } = {}) {
  let listener = null, waiting = null, last = { id: null, at: -1e12 };

  const deliver = (id) => {
    if (!id || typeof id !== 'string') return;
    if (last.id === id && now() - last.at < SAME_MS) return;
    last = { id, at: now() };
    if (listener) listener(id); else waiting = id; // chưa đăng nhập xong, app chưa vẽ
  };
  const fromCache = async () => {
    try {
      const cache = await win.caches.open('yoi-open');
      const hit = await cache.match('/__open');
      if (!hit) return;
      const { id, at } = await hit.json();
      await cache.delete('/__open');
      if (now() - at < FRESH_MS) deliver(id);
    } catch { /* máy không có Cache */ }
  };

  const here = new URL(win.location.href);
  const asked = here.searchParams.get('booking');
  if (asked) {
    here.searchParams.delete('booking'); // tải lại trang thì không mở lại lịch này
    win.history.replaceState(win.history.state, '', here.pathname + here.search + here.hash);
    deliver(asked);
  }
  fromCache();
  win.navigator.serviceWorker?.addEventListener('message', (e) => {
    if (e.data?.type !== 'open-booking') return;
    deliver(e.data.booking);
    fromCache(); // dọn, để lần mở app sau không mở lại
  });
  win.document.addEventListener('visibilitychange', () => { if (win.document.visibilityState === 'visible') fromCache(); });

  // Chỉ một nơi nghe (Sidebar). Trả hàm gỡ
  return (fn) => {
    listener = fn;
    if (waiting) { const id = waiting; waiting = null; fn(id); }
    return () => { if (listener === fn) listener = null; };
  };
}

export const onPushOpen = typeof window === 'undefined' ? () => () => {} : createPushOpen();
