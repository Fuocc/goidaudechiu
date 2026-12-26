// Gửi đã đọc / xóa thông báo lên máy chủ, giữ đúng thứ người dùng vừa làm:
//  - cùng một thẻ đổi liên tiếp: gửi lần lượt, lần cuối thắng (không gửi thừa);
//  - danh sách tải về giữa chừng không đè lên thứ đang gửi, hay vừa gửi xong sau khi bắt đầu tải.
export function createWrites({ sendRead, sendDelete, onReadFail, onDeleteFail }) {
  const reads = new Map(); // id → { want, saved, sending, doneAt }
  const deleted = new Set();
  let seq = 0;

  const push = async (id, r) => {
    r.sending = true;
    while (r.want !== r.saved) {
      const v = r.want;
      try {
        await sendRead(id, v);
        r.saved = v;
        r.doneAt = ++seq;
      } catch (err) {
        console.error('Error toggling read status:', err);
        r.sending = false;
        reads.delete(id);
        if (err?.status === 404) deleted.add(id); // máy khác đã xóa
        onReadFail(id, r.saved, err);
        return;
      }
    }
    r.sending = false;
  };

  return {
    setRead(id, read) {
      let r = reads.get(id);
      if (!r) reads.set(id, r = { saved: !read, sending: false, doneAt: 0 });
      else if (!r.sending) r.saved = !read;
      r.want = read;
      if (!r.sending) push(id, r);
    },
    async remove(ids) {
      const fresh = ids.filter(id => !deleted.has(id));
      fresh.forEach(id => deleted.add(id));
      const done = await Promise.allSettled(fresh.map(id => sendDelete(id)));
      const failed = fresh.filter((_, i) => done[i].status === 'rejected');
      failed.forEach(id => deleted.delete(id));
      if (failed.length) onDeleteFail(failed);
    },
    mark: () => seq, // gọi trước khi tải danh sách, đưa lại vào overlay
    overlay: (list, mark) => list.filter(n => !deleted.has(n.id)).map((n) => {
      const r = reads.get(n.id);
      return r && (r.sending || r.doneAt > mark) ? { ...n, read: r.want } : n;
    })
  };
}
