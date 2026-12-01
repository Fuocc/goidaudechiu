// Logic thuần cho phần Dịch vụ trong Chỉnh lịch (#38): chọn / bỏ chọn, sắp thứ tự, Giữ chỗ,
// chân trang "Đã chọn n", giờ từng dòng, tìm theo tên hoặc mã, và các dòng tóm tắt khi lưu.
// Không dùng React: màn hình chỉ gọi các hàm này. `byId` trả về dịch vụ theo id.

// Dịch vụ "Giữ chỗ" (lịch tạo chưa chọn dịch vụ) nhận theo tên, giống backend (bookingChange.js)
export const isPlaceholder = (service) =>
  (service?.name || '').trim().toLowerCase() === 'giữ chỗ';

// Bấm một dịch vụ trong "Chọn dịch vụ": chưa chọn → thêm vào cuối, đã chọn → bỏ
export const togglePick = (picks, id) =>
  picks.includes(id) ? picks.filter(x => x !== id) : [...picks, id];

// Lưu lựa chọn: giữ thứ tự cũ, thêm dịch vụ mới vào cuối. Có dịch vụ thật → bỏ Giữ chỗ.
// Không chọn gì → null (danh sách rỗng bị từ chối, giữ nguyên lịch).
export function applyPicks(order, picks, byId) {
  const real = picks.filter(id => !isPlaceholder(byId(id)));
  if (!real.length) return null;
  return order.filter(id => real.includes(id)).concat(real.filter(id => !order.includes(id)));
}

// "Giữ chỗ 75 phút": về một dòng Giữ chỗ. Không có dịch vụ Giữ chỗ → null.
export function resetToPlaceholder(services) {
  const hold = services.find(isPlaceholder);
  return hold ? [hold.id] : null;
}

// Kéo thả: chuyển phần tử ở vị trí `from` sang vị trí `to`
export function reorder(list, from, to) {
  const next = list.slice();
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

// Số dịch vụ, tổng tiền, tổng thời lượng (phút)
export function summarize(ids, byId) {
  return ids.reduce((acc, id) => {
    const s = byId(id) || {};
    acc.count += 1;
    acc.price += Number(s.price) || 0;
    acc.minutes += Number(s.duration_minutes) || 0;
    return acc;
  }, { count: 0, price: 0, minutes: 0 });
}

const toMin = (hhmm) => { const [h, m] = String(hhmm).split(':').map(Number); return h * 60 + (m || 0); };
const toHHMM = (min) => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

// Giờ từng dòng: dịch vụ sau bắt đầu khi dịch vụ trước xong
export function rowTimes(ids, byId, start) {
  let t = toMin(start);
  return ids.map(id => {
    const begin = t;
    t += Number(byId(id)?.duration_minutes) || 0;
    return { id, start: toHHMM(begin), end: toHHMM(t) };
  });
}

// Bỏ dấu tiếng Việt, chữ thường
export const normalize = (s) =>
  String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'd').toLowerCase();

// Tìm theo tên (không dấu) hoặc theo đầu mã (gõ liền, không phân biệt hoa thường)
export function matchesQuery(service, query) {
  const q = normalize(query).trim();
  if (!q) return true;
  if (normalize(service.name).includes(q)) return true;
  const code = q.replace(/\s+/g, '');
  return (service.shortcodes || []).some(c => normalize(c).startsWith(code));
}

// Số trên mỗi nhóm: chỉ đếm dịch vụ khớp với ô tìm kiếm
export function countByCategory(services, query) {
  const out = {};
  services.forEach(s => {
    const cat = s.category || '';
    out[cat] = (out[cat] || 0) + (matchesQuery(s, query) ? 1 : 0);
  });
  return out;
}

// Các dòng tóm tắt trong khay "Lưu thay đổi trước khi thoát?"
export function changeLines(saved, order, byId) {
  const name = id => byId(id)?.name || '';
  const lines = [];
  const holdNow = order.length === 1 && isPlaceholder(byId(order[0]));
  const holdBefore = saved.length === 1 && isPlaceholder(byId(saved[0]));
  if (holdNow && !holdBefore) {
    lines.push({ kind: 'placeholder', text: `Đổi sang Giữ chỗ ${byId(order[0]).duration_minutes} phút` });
  }
  order.filter(id => !saved.includes(id) && !isPlaceholder(byId(id)))
    .forEach(id => lines.push({ kind: 'add', text: `Thêm dịch vụ: ${name(id)}` }));
  saved.filter(id => !order.includes(id) && !isPlaceholder(byId(id)))
    .forEach(id => lines.push({ kind: 'remove', text: `Bỏ dịch vụ: ${name(id)}` }));
  const kept = order.filter(id => saved.includes(id));
  const keptBefore = saved.filter(id => order.includes(id));
  if (kept.length > 1 && kept.some((id, i) => id !== keptBefore[i])) {
    lines.push({ kind: 'order', text: `Đổi thứ tự dịch vụ: ${kept.map(name).join(', ')}` });
  }
  return lines;
}

// Danh sách dịch vụ ban đầu của lịch: theo service_list (#37); lịch cũ chỉ có service_id → một dòng
export function initialServiceIds(booking) {
  const list = (booking?.service_list || []).map(s => s.service_id).filter(Boolean);
  if (list.length) return list;
  const one = booking?.service_id || booking?.services?.id;
  return one ? [one] : [];
}

// Hai danh sách giống nhau cả thứ tự
export const sameList = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

// Tra dịch vụ theo id: thực đơn trước; dịch vụ đã ngưng thì lấy theo bản lưu trong lịch
export function serviceLookup(services, booking) {
  const snap = new Map((booking?.service_list || []).map(s => [s.service_id, {
    id: s.service_id, name: s.name, duration_minutes: s.duration_minutes,
    price: s.price, color: s.color, shortcodes: s.shortcodes || []
  }]));
  return id => services.find(s => s.id === id) || snap.get(id);
}

// Đóng màn Chọn dịch vụ (nút Lưu / Đóng hoặc ‹): { kind: 'save', ids } khi danh sách đổi,
// { kind: 'placeholder' } khi bỏ chọn hết (lưu Giữ chỗ, chủ chốt 30/11), { kind: 'none' } khi không đổi.
export function closePicks(initial, picks, byId) {
  const real = picks.filter(id => !isPlaceholder(byId(id)));
  const before = initial.filter(id => !isPlaceholder(byId(id)));
  if (!real.length) return before.length ? { kind: 'placeholder' } : { kind: 'none' };
  const same = before.length === real.length && before.every(id => real.includes(id));
  return same ? { kind: 'none' } : { kind: 'save', ids: real };
}

// Danh sách dịch vụ để hiển thị: service_list (#37); lịch cũ chỉ có services → 1 dịch vụ
const shownList = (booking) => {
  const list = booking?.service_list || [];
  if (list.length) return list;
  return booking?.services?.name ? [booking.services] : [];
};

// Nhãn dịch vụ trên thẻ lịch (#41): 2+ dịch vụ → mã đầu của từng dịch vụ (không có mã → tên), cách bằng ", ";
// 1 dịch vụ → tên đầy đủ như trước
export function cardServiceLabel(booking) {
  const list = shownList(booking);
  if (list.length === 1) return list[0].name || booking?.services?.name || '';
  return list.map(s => s.shortcodes?.[0] || s.name).filter(Boolean).join(', ');
}

// Tên mọi dịch vụ của lịch theo thứ tự, cách bằng ", " (danh sách, thông báo — #41)
export const serviceNames = (booking) => shownList(booking).map(s => s.name).filter(Boolean).join(', ');
