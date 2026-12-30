// Cất các thông báo có nút "Hoàn tác" trong lúc một form che cả màn đang mở, để chúng không đè lên nút quay lại và tiêu đề của form.
// Thông báo khác (lỗi của chính form đó…) vẫn hiện như thường. Logic thuần.
// show(chữ, hoàn tác, khi đóng) → id; hide(id)
export function createHold({ show, hide }) {
  let holds = 0, waiting = [];
  const live = new Map(); // id → [chữ, hoàn tác] đang hiện
  const put = (text, onUndo) => {
    if (holds) { waiting.push([text, onUndo]); return undefined; }
    const id = show(text, onUndo, () => live.delete(id));
    live.set(id, [text, onUndo]);
    return id;
  };
  return {
    show: put,
    drop() { waiting = []; }, // form vừa lưu khách mới: hoàn tác cũ sẽ gỡ mất khách đó → bỏ hẳn
    start() {
      holds += 1;
      const shown = [...live];
      live.clear();
      for (const [id, words] of shown) { waiting.push(words); hide(id); }
      let on = true;
      return () => {
        if (!on) return;
        on = false;
        holds -= 1;
        if (holds) return;
        const list = waiting;
        waiting = [];
        list.forEach(words => put(...words));
      };
    }
  };
}
