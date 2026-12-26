// Danh sách từ máy chủ đi vào màn: đang vuốt, đang mở khay hay đang chờ xếp lại thì đợi xong mới vẽ, chỉ vẽ bản mới nhất.
// Thẻ vừa gửi lệnh xóa bị giấu cho tới khi một danh sách không còn nó; sau đó nếu có lại nghĩa là xóa lỗi, thẻ được hiện về.
// Phải xét ngay lúc danh sách tới, không đợi tới lúc vẽ: bản ở giữa có thể không bao giờ được vẽ.
export function createInbox({ busy, draw }) {
  const gone = new Set();
  let waiting = null;
  const idle = () => {
    if (!waiting || busy()) return;
    const list = waiting;
    waiting = null;
    draw(list);
  };
  return {
    sent: ids => ids.forEach(id => gone.add(id)),
    push: (list) => {
      const ids = new Set(list.map(n => n.id));
      gone.forEach((id) => { if (!ids.has(id)) gone.delete(id); });
      waiting = list.filter(n => !gone.has(n.id));
      idle();
    },
    idle
  };
}
