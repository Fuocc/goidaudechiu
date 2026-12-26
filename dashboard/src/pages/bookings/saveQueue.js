// Tự lưu tên / ghi chú / khách đặt trên màn Chỉnh lịch: lần sau xếp hàng sau lần trước, không bỏ lần nào.
// Trước đây ghi chú gõ xong trong lúc một ghi chú khác còn đang lưu thì không được gửi, mà màn vẫn hiện như đã lưu.
export function createSaveQueue() {
  let tail = Promise.resolve();
  let count = 0; // đang chạy + đang chờ
  let turn = 0;
  const asked = new Map(); // ô nào, của lịch / nhóm nào → lần lưu mới nhất được yêu cầu
  let done = []; // phần đã lưu từ lúc hàng bắt đầu; hết hàng thì bỏ, dữ liệu trên màn đã mới

  return {
    // what = { kind: 'notes' | 'contact', booking, scope }; job nhận số thứ tự của lần lưu này
    add(job, what) {
      count++;
      const n = ++turn;
      if (what) {
        const { kind, booking: { id, group_booking_id: group }, scope } = what;
        asked.set(`${kind}:${id}`, n);
        if (group) asked.set(`${kind}:any:${group}`, n);
        if (group && scope === 'group') asked.set(`${kind}:all:${group}`, n);
      }
      const result = tail.then(() => job(n));
      tail = result.catch(() => {}).then(() => { if (--count === 0) done = []; });
      return result;
    },
    // Sau lần n đã có lần lưu mới hơn cho cùng ô của lịch này chưa (scope 'group': của bất kỳ khách nào trong nhóm)
    newer(n, { kind, booking: { id, group_booking_id: group }, scope }) {
      const keys = group && scope === 'group' ? [`any:${group}`] : [id, `all:${group}`];
      return keys.some(k => asked.get(`${kind}:${k}`) > n);
    },
    saved(booking, fields, scope) {
      done.push({ id: booking.id, group: scope === 'group' ? booking.group_booking_id : null, fields });
    },
    // Lịch + những phần vừa lưu trong hàng (lần lưu sau so với bản này, không so với bản lúc bấm)
    latest: (booking) => done.reduce(
      (b, d) => (d.id === b.id || (d.group && d.group === b.group_booking_id) ? { ...b, ...d.fields } : b), booking
    )
  };
}
