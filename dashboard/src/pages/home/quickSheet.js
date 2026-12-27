// Khay "Lịch mới" (#55): ba chỗ dừng khi kéo, và bản nháp. Logic thuần, không đụng trang.
// full = mở hết; peek = còn 40% màn để liếc Home phía sau; close = đóng, chữ đang nhập giữ lại làm nháp (chủ chốt 26/12)
import { WALK_IN_CUSTOMER_NAME } from '../../config/business.js';
import { normalize } from '../bookings/serviceList.js';

export const PEEK = 0.4;
export const DRAFT_MS = 5 * 60 * 1000; // nháp giữ 5 phút, tính từ lúc khay đóng

export const peekAt = (sheet, screen) => Math.max(0, sheet - Math.round(screen * PEEK));

// Thả tay ở y (0 = mở hết) với đà v (px/giây, dương = đi xuống) → dừng ở đâu. Vuốt mạnh từ trên cũng chỉ xuống một nấc
export function restAt({ stage, y, v, peek, sheet }) {
  if (stage === 'full') {
    if (y > peek + (sheet - peek) * 0.6 && v > -200) return 'close';
    return v > 500 || (y > Math.min(110, peek / 3) && v > -200) ? 'peek' : 'full';
  }
  const d = y - peek;
  if (v > 500 || (d > 60 && v > -200)) return 'close';
  if (v < -500 || (d < -60 && v < 200)) return 'full';
  return 'peek';
}

// Nháp chỉ dùng lại ở đúng chi nhánh, trong 5 phút
export const draftAlive = (draft, branch, now) => !!draft && draft.branch === branch && now < draft.until;

// Nháp cất trong thẻ trình duyệt (sessionStorage) nên trang tải lại vẫn còn; đóng thẻ là hết. store null hoặc bị chặn thì thôi
const KEY = 'yoi.quickDraft';
export function keepDraft(store, draft) { // một nháp hoặc danh sách
  try { if (draft && [draft].flat().length) store.setItem(KEY, JSON.stringify(draft)); else store.removeItem(KEY); } catch { /* chỉ mất phần cất */ }
}
export function keptDrafts(store, now) {
  let list = [];
  try { list = [JSON.parse(store.getItem(KEY))].flat().filter(d => d && now < d.until); } catch { /* hỏng thì bỏ */ }
  keepDraft(store, list);
  return list;
}
// Nhiều nháp cùng chờ, mỗi khay (sid) một nháp, mới nhất trước: + mở nháp mới nhất, xong thì tới nháp cũ hơn
export const withoutDraft = (list, sid) => list.filter(d => d.sid !== sid);
export const putDraft = (list, draft) => [draft, ...withoutDraft(list, draft.sid)];
export const tabStore = () => { try { return window.sessionStorage; } catch { return null; } };

// Dịch vụ từng khách để gửi đi: khách chưa có thì là "Giữ chỗ" (máy chủ không nhận danh sách trống). undefined = cả nhóm như nhau
export function guestServices(perGuest, guests, holdId) {
  if (!perGuest) return undefined;
  const list = Array.from({ length: guests }, (_, i) => (perGuest[i]?.length ? perGuest[i] : [holdId]));
  return list.flat().every(Boolean) ? list : undefined;
}

// Máy chủ có lưu đúng như lúc bấm không: số khách, nhân viên đã chọn, dịch vụ đã chọn, "Đã tới" của khách đầu.
// Chỗ nào người dùng để trống thì máy chủ chọn gì cũng đúng. saved = một lịch, hoặc các lịch của nhóm: các dòng trong nhóm
// cùng tên, thứ tự không quan trọng, chỉ cần mỗi khách ghép được với một dòng riêng
export function savedAsAsked({ guests, staff, services, arrived }, saved) {
  const rows = [saved].flat();
  const fits = (b, i) => (!staff[i] || b.employee_id === staff[i])
    && (!services[i]?.length || String(services[i]) === String((b.service_list || []).map(s => s.service_id)))
    && (i > 0 || !arrived || b.status === 'arrived');
  const match = (i, left) => i === guests || left.some((b, k) => fits(b, i) && match(i + 1, left.filter((_, j) => j !== k)));
  return rows.length === guests && match(0, rows);
}

export const MAX_GUESTS = 10; // như máy chủ: một lần lưu nhiều nhất 10 khách

// Ngày của lịch khi không gõ ngày: ngày Home đang hiện. Sau giờ chốt, Home đã sang ngày mai (homeDay),
// nhưng khách lạ đang ở đây thì vẫn là hôm nay thật (today)
export function startDay({ here, time, viewDate, homeDay, today, now }) {
  if (!here || homeDay <= today || viewDate !== homeDay) return viewDate;
  const at = time ? Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5)) : now;
  return at <= now + 5 && at >= now - 120 ? today : viewDate;
}

// Lần gửi chưa rõ đã lưu chưa (quickSend.js), theo từng khay (sid): cất cạnh nháp. Thẻ bị chặn thì nhớ tạm trong trang.
// Giữ lâu hơn nháp: "Thử lại" và khay đang mở không tự hết giờ, mà quên rồi thì gửi lại sẽ thành hai lịch
export const SENT_MS = 24 * 3600 * 1000;
const SENT = 'yoi.quickSent';
export const sentMemo = (store, clock = Date.now) => {
  let blind = {};
  const all = () => {
    let v = blind;
    try { v = JSON.parse(store().getItem(SENT)) || {}; } catch { /* dùng phần nhớ tạm */ }
    return Object.fromEntries(Object.entries(v).filter(([, x]) => clock() < x.at + SENT_MS));
  };
  return {
    get: sid => all()[sid] || null,
    set(sid, sent) {
      const { [sid]: _old, ...rest } = all();
      const next = sent ? { ...rest, [sid]: sent } : rest;
      try { if (Object.keys(next).length) store().setItem(SENT, JSON.stringify(next)); else store().removeItem(SENT); blind = {}; } catch { blind = next; }
    }
  };
};
// Đăng xuất: xóa nháp và lần gửi chưa rõ, vì có tên khách
let outs = 0;
export const signOuts = () => outs; // vào lại bằng đúng người đó vẫn là lượt khác: phần nhớ đã xóa, "Thử lại" cũ không được dùng nữa
export function forgetTab(store) {
  outs++;
  try { store.removeItem(KEY); store.removeItem(SENT); } catch { /* không có gì để xóa */ }
}

// Dòng Khách của "Lịch mới" (chủ 27/12): khách mới "Lan · Khách lạ"; khách cũ = khách đã lưu có số điện thoại, kể cả vừa tạo xong: "Chị Thuỷ · số điện thoại".
// Khách đã lưu mà chưa có số: "Chị Thuỷ · Không có SĐT", lịch vẫn gắn với khách đó. Chưa gõ tên: "Khách lạ".
// Hồ sơ chung "Khách lạ" không phải số của ai: nhận theo tên như màu thẻ lịch (helpers.jsx), "Khách Lạ" hay thừa khoảng trắng cũng là nó.
// Trả các phần, chỗ hiện nối bằng dấu chấm giữa
const plainName = s => normalize(s).trim().replace(/\s+/g, ' ');
const isWalkIn = name => plainName(name) === plainName(WALK_IN_CUSTOMER_NAME);
export function guestRow({ customer, name }) {
  const who = customer ? customer.name : name, phone = String(customer?.phone || '').trim();
  if (!who || isWalkIn(who)) return [WALK_IN_CUSTOMER_NAME];
  return [who, phone || (customer ? 'Không có SĐT' : WALK_IN_CUSTOMER_NAME)];
}
