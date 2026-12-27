// Ghi chú / tên khách mà chính máy này vừa lưu hoặc vừa hoàn tác. Dùng cho hai việc:
// 1. lần lưu sau thấy máy chủ mang bản của mình thì không báo nhầm là "sửa ở nơi khác";
// 2. lần tải lại bắt đầu trước khi lưu xong không đưa bản cũ trở lại màn.
import { sameValue, valueOf } from './resend.js';

const KEEP = 60;
const kindOf = fields => ('notes' in fields ? 'notes' : 'contact');

export function createOwnSaves() {
  let turn = 0;
  let list = []; // { n, id, fields }; n = null: đã gửi, chưa biết máy chủ có lưu không
  // fields: phần đã ghi, chung cho mọi lịch, hoặc hàm (lịch) → phần của lịch đó
  const add = (n, bookings, fields) => {
    list = [...list, ...bookings.map(b => ({ n, id: b.id, fields: typeof fields === 'function' ? fields(b) : fields }))].slice(-KEEP);
  };
  return {
    mark: () => turn,
    sent: (bookings, fields) => add(null, bookings, fields),
    landed: (bookings, fields) => add(++turn, bookings, fields),
    // Lịch b (đọc từ máy chủ) đang mang đúng bản của máy này
    has: (kind, b) => list.some(w => w.id === b.id && kindOf(w.fields) === kind && sameValue(valueOf(kind, w.fields), valueOf(kind, b))),
    // rows của lần tải bắt đầu lúc `since` + những phần máy này lưu xong từ lúc đó
    apply: (rows, since) => rows.map(b => list.reduce((r, w) => (w.n > since && w.id === b.id ? { ...r, ...w.fields } : r), b))
  };
}
