// Thứ tự các lớp đang mở trên điện thoại cho nút / cử chỉ quay lại của Android (chủ chốt 25/12): mỗi lần đóng một lớp trên cùng.
// Phần thuần, không đụng trình duyệt; phần gắn với CloseWatcher và React ở hooks/useBackClose.js.

// Mức = thứ tự nằm trên màn hình (theo z-index trong CSS), nên màn chọn mở cùng lúc với "Chỉnh lịch" vẫn đóng trước.
export const LEVEL = {
  exit: 0, menu: 50, notifications: 999, edit: 1100, modal: 1200, picker: 1200, sheet: 1300, chat: 9999, confirm: 10100
};

/**
 * watch(onClose) → { destroy() }: nghe MỘT lần quay lại. defer(fn): chạy fn ngay sau sự kiện hiện tại.
 * Luôn chỉ có tối đa một watcher cho cả app: Chrome gộp các watcher được tạo khi người dùng chưa chạm
 * (mở bằng hẹn giờ, thông báo…) và một lần quay lại sẽ đóng cả nhóm.
 */
export function createBackLayers({ watch, defer }) {
  const list = [];
  const openers = new Set();
  let watcher = null;

  const top = () => list.reduce((a, b) => (!a || b.level >= a.level ? b : a), null);
  const sync = () => {
    if (list.length && !watcher) watcher = watch(press);
    if (!list.length && watcher) { watcher.destroy(); watcher = null; }
  };
  function press() {
    watcher = null; // trình duyệt đã hủy watcher này
    top()?.close();
    defer(sync); // còn lớp (hoặc lớp vừa rồi chưa chịu đóng: đang lưu, đang hỏi) → nghe tiếp
  }

  return {
    // layer = { level, close }. Trả hàm gỡ.
    open(layer) {
      list.push(layer);
      openers.forEach(f => f(layer));
      sync();
      return () => {
        const i = list.indexOf(layer);
        if (i < 0) return;
        list.splice(i, 1);
        sync();
      };
    },
    isOpen: layer => list.includes(layer),
    onOpen(f) { openers.add(f); return () => openers.delete(f); }
  };
}

export const EXIT_MS = 2000;

/**
 * Home: quay lại lần đầu hiện thông báo, lần nữa khi thông báo còn hiện thì thoát app.
 * Là lớp dưới cùng; trong lúc thông báo hiện thì gỡ lớp này để lần quay lại kế tiếp đi thẳng ra khỏi app.
 * canLeave(): lần quay lại kế tiếp có thật sự rời app không. show(onGone) → hàm tắt thông báo.
 */
export function createExitGuard({ layers, canLeave, show, setTimer = setTimeout, clearTimer = clearTimeout }) {
  let off = null;
  let asked = null; // { hide, timer } khi thông báo đang hiện
  let stopped = false;

  const arm = () => { if (!stopped && !off && !asked && canLeave()) off = layers.open(layer); };
  const disarm = () => { off?.(); off = null; };
  const forget = () => {
    const a = asked;
    asked = null;
    if (!a) return;
    clearTimer(a.timer);
    a.hide?.();
  };
  const layer = {
    level: LEVEL.exit,
    close() {
      disarm();
      const mine = {};
      asked = mine;
      const end = () => { if (asked === mine) { forget(); arm(); } };
      mine.timer = setTimer(end, EXIT_MS);
      mine.hide = show(end);
    }
  };
  // Mở một lớp khi thông báo còn hiện → bỏ lần quay lại đầu, đóng lớp đó xong phải hỏi lại
  const unlisten = layers.onOpen(l => { if (l !== layer && asked) { forget(); arm(); } });
  arm();

  return {
    refresh() { if (!asked) { disarm(); arm(); } },
    stop() { stopped = true; unlisten(); forget(); disarm(); }
  };
}
