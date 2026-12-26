// Đổi thẳng từ "Chỉnh lịch" sang "Lịch nhóm" (và ngược lại): màn cũ được React gỡ ngay, còn màn mới đang trượt vào.
// Giữ một bản sao của màn cũ nằm yên bên dưới cho tới khi trượt xong, để Home không lộ ra giữa chừng.
// Trong lúc trượt, mọi lần chạm bị bỏ qua (cả hai màn và Home phía sau): chạm đúp "Nhóm của …" không mở thêm
// Chọn khách hàng nằm cùng chỗ. Nút quay lại của Android vẫn chạy.
const SLIDE_MS = 420; // như .eb trong edit-booking.css
const DOUBLE_TAP_MS = 300; // điện thoại tắt hiệu ứng: không trượt, chỉ chặn lần chạm thứ hai

const CAPTURE = { capture: true };
const TAP_EVENTS = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click'];

// Bỏ qua các lần chạm tới khi gọi hàm trả về. Lần chạm bắt đầu trước đó mà nhấc tay sau đó thì vẫn bị bỏ.
export function ignoreTaps(win) {
  let stopped = false;
  let touching = false;
  const remove = () => TAP_EVENTS.forEach(type => win.removeEventListener(type, block, CAPTURE));
  function block(e) {
    if (e.type === 'pointerdown') {
      if (stopped) { remove(); return; }
      touching = true;
    }
    e.stopImmediatePropagation();
    if (e.cancelable && !e.type.startsWith('touch')) e.preventDefault(); // không cho ô chữ nhận con trỏ
    if (e.type === 'click') {
      touching = false;
      if (stopped) remove();
    }
  }
  TAP_EVENTS.forEach(type => win.addEventListener(type, block, CAPTURE));
  return () => { stopped = true; if (!touching) remove(); };
}

let held = null; // { end } của lần trượt đang chạy

// Đóng hẳn màn lịch (hoặc trượt xong): bỏ bản sao, nhận chạm lại
export function dropHeldScreen() {
  held?.end();
  held = null;
}

export function holdScreen(doc = document, win = window) {
  dropHeldScreen();
  const old = doc.querySelector('.eb');
  if (!old) return;
  const still = win.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const copy = still ? null : copyOf(old, doc);
  const allowTaps = ignoreTaps(win);
  const me = { end: () => { win.clearTimeout(timer); copy?.remove(); allowTaps(); } };
  const timer = win.setTimeout(() => { if (held === me) dropHeldScreen(); }, still ? DOUBLE_TAP_MS : SLIDE_MS + 60);
  held = me;
}

function copyOf(old, doc) {
  const copy = old.cloneNode(true);
  copy.classList.add('eb-under');
  copy.setAttribute('aria-hidden', 'true');
  copy.inert = true;
  [copy, ...copy.querySelectorAll('[id]')].forEach(el => el.removeAttribute('id'));
  const typed = old.querySelectorAll('textarea');
  copy.querySelectorAll('textarea').forEach((el, i) => { el.value = typed[i].value; });
  doc.body.append(copy); // cuối trang: tìm .eb vẫn ra màn thật trước
  const from = old.querySelector('.eb-scroll'), to = copy.querySelector('.eb-scroll');
  if (from && to) to.scrollTop = from.scrollTop;
  return copy;
}
