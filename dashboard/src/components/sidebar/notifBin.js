// Thẻ đã vuốt xóa nhưng còn "Hoàn tác" được: chỉ gửi lệnh xóa khi thông báo đen tắt, hoặc khi đóng màn.
// Xóa thêm lúc thông báo còn hiện thì gộp vào cùng lượt và tính giờ lại từ đầu.
export function createBin({ commit, onClose, wait = 4000, set = setTimeout, clear = clearTimeout }) {
  let ids = [];
  let timer = null;
  const take = () => {
    clear(timer);
    timer = null;
    const out = ids;
    ids = [];
    return out;
  };
  const close = () => {
    const out = take();
    onClose?.();
    if (out.length) commit(out);
  };
  return {
    has: id => ids.includes(id),
    add: (id) => { clear(timer); ids.push(id); timer = set(close, wait); return ids.length; },
    undo: () => { const out = take(); onClose?.(); return out; },
    close
  };
}
