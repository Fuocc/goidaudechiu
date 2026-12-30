/**
 * Phần chuyển đổi (thuần) cho tool AI → Booking change. Xem docs/booking-rules.md › "Group rules" (AI tools).
 */
const { toMinutes, endTime } = require('./timeOfDay');
const { orderedServices } = require('./serviceList');
const { planNewServices } = require('./bookingChange');

// Field model được phép đổi qua update_booking; mọi tham số khác (giường, giá, giờ kết thúc…) bị bỏ, không ghi
const AI_CHANGE_FIELDS = ['booking_date', 'start_time', 'service_id', 'branch_id', 'employee_id', 'notes'];
// service_ids / add_service_ids (#42) được đọc riêng bên dưới

// Không gửi / giá trị lạ → cả nhóm (AI mặc định cả nhóm, trừ khi người dùng chỉ rõ 1 khách)
const normalizeScope = (scope) => (scope === 'booking' ? 'booking' : 'group');

// Lời có nói giờ: "18h50", "6g", "18:50", "30p", "2 tiếng", "bây giờ", "chiều", "dời"…
// Số phải đứng riêng và chữ giờ không phải đầu 1 từ → SĐT "4050", "4050 gội", "2 phòng" không tính
const TIME_PATTERN = new RegExp([
  String.raw`(?<!\d)\d{1,2}\s*(h|g|giờ)(?!\p{L})`,
  String.raw`(?<!\d)\d{1,2}:\d{2}`,
  String.raw`(?<!\d)\d+\s*(p|phút|tiếng)(?!\p{L})`,
  String.raw`(?<!\p{L})(bây giờ|now|liền|sớm|muộn|trễ|lùi|dời|đẩy|sáng|trưa|chiều|tối|đêm|tiếng|phút)(?!\p{L})`
].join('|'), 'u');
const mentionsTime = (text) => TIME_PATTERN.test(String(text || '').normalize('NFC').toLowerCase());

/**
 * Tham số update_booking của model → { scope, change } cho changeBooking.
 * @param params    tham số model gửi
 * @param booking   lịch đang lưu
 * @param userTexts lời người dùng (lệnh này + lượt trước); không lời nào nói giờ → bỏ start_time model tự đặt
 * @param contact   kết quả matchContact khi model gửi customer_name: gắn hồ sơ hoặc tên riêng (không bao giờ vào ghi chú)
 */
function toBookingChange(params, booking, { userTexts, contact } = {}) {
  const change = {};
  for (const key of AI_CHANGE_FIELDS) {
    if (params[key] !== undefined) change[key] = params[key];
  }
  // Nhiều dịch vụ (#42): "đổi sang" = service_ids thay cả danh sách; "thêm" = add_service_ids nối vào cuối.
  // Lịch này: danh sách đích tính sẵn ở đây; add_service_ids giữ lại để "Cả nhóm" nối vào danh sách riêng của từng khách.
  const ids = (v) => (Array.isArray(v) ? v.filter(id => typeof id === 'string' && id) : null);
  const replace = ids(params.service_ids);
  const add = ids(params.add_service_ids);
  if (replace || add?.length) {
    const own = orderedServices(booking).map(x => x.service_id).filter(Boolean);
    const base = replace || (own.length ? own : [booking.service_id].filter(Boolean));
    change.service_ids = [...base, ...(add || [])];
    if (add?.length) change.add_service_ids = add;
    delete change.service_id;
  }
  if (contact?.customerId) Object.assign(change, { customer_id: contact.customerId, temporary_name: null });
  // Không thấy hồ sơ nào: chỉ là tên của lịch này, đang gắn khách nào thì vẫn gắn khách đó
  else if (contact?.temporaryName) change.temporary_name = contact.temporaryName;
  // Lời người dùng không nói giờ → bỏ giờ model tự đặt, báo lại để AI nói lý do. "Vẫn lưu" gửi lại cũng lọc y vậy
  // (token được cấp trên tham số đã lọc → phải lọc giống vậy mới khớp)
  let ignoredStartTime;
  if (change.start_time !== undefined && userTexts && !userTexts.some(mentionsTime)) {
    ignoredStartTime = change.start_time;
    delete change.start_time;
  }
  // Không đổi dịch vụ → giữ thời lượng đang đặt (module mặc định tính theo dịch vụ → lịch đã kéo dài bị rút ngắn)
  if (change.service_id === undefined && change.service_ids === undefined) {
    const start = change.start_time || booking.start_time;
    change.end_time = endTime(start, toMinutes(booking.end_time) - toMinutes(booking.start_time));
  }
  return { scope: normalizeScope(params.scope), change, ignoredStartTime };
}

const displayName = (b) => b.temporary_name || b.customers?.name || '';
const sameName = (x, y) => x.trim().replace(/\s+/g, ' ').toLowerCase() === y.trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * Người dùng chỉ 1 khách (scope booking) nhưng lịch trùng tên khách khác trong nhóm (VD cả nhóm "Miss Mia")
 * → chưa biết khách nào: trả danh sách khách chưa hủy (NV / giờ / dịch vụ) để AI hỏi lại.
 * @param booking        lịch model chọn, kèm employees(name), services(name), customers(name)
 * @param group          các khách khác trong nhóm (cùng dạng, có thể gồm khách đã hủy)
 * @param guestConfirmed model đã hỏi và người dùng đã chọn đúng khách này
 * @param cancelled      khôi phục (#62): chọn giữa các khách ĐÃ hủy thay vì khách chưa hủy
 * @returns danh sách khách để hỏi, hoặc null = không cần hỏi
 */
function guestChoice({ booking, group = [], scope, guestConfirmed = false, cancelled = false }) {
  if (scope !== 'booking' || guestConfirmed === true) return null;
  const others = group.filter(g => g.id !== booking.id && (g.status === 'cancelled') === cancelled);
  if (!others.some(g => sameName(displayName(g), displayName(booking)))) return null;
  return [booking, ...others].map(g => ({
    booking_id: g.id,
    name: displayName(g),
    therapist: g.employees?.name || 'Chưa xếp NV',
    start_time: String(g.start_time).slice(0, 5),
    service: g.services?.name || null
  }));
}

// Danh xưng đứng đầu tên, phải là chữ riêng ("Anhthư" không có danh xưng); "c." / "a." viết tắt của chị / anh
const TITLE_PATTERN = /^(chị|anh|cô|em|c\.|a\.)\s+/;
const TITLE_ALIAS = { 'c.': 'chị', 'a.': 'anh' };
const plainName = (s) => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();
// "Chị Linh" / "Cô Mai" / "a. Nam" → "linh" / "mai" / "nam"
const bareName = (s) => plainName(s).replace(TITLE_PATTERN, '');
const titleOf = (s) => {
  const t = plainName(s).match(TITLE_PATTERN)?.[1];
  return t ? (TITLE_ALIAS[t] || t) : null;
};

/**
 * Tên (+ vài số trong SĐT) người dùng nói → khách đặt (Contact) của lịch. Xem docs/booking-rules.md › "Group rules" (AI tools).
 * @param name      tên người dùng nói, VD "Chị Linh"
 * @param phoneHint vài số trong SĐT, VD "4050" (không bắt buộc)
 * @param customers hồ sơ khách tìm theo tên [{ id, name, phone }]
 * @returns {{ customerId } | { temporaryName } | { candidates: { customer_id, name, phone }[] }}
 *   Có số: khớp tên + số đúng 1 → gắn; từ 2 → hỏi lại; không có → tên riêng.
 *   Chỉ có tên: đúng 1 hồ sơ cùng tên → gắn; còn lại → tên riêng.
 *   Danh xưng: khác danh xưng (Cô Mai / Chị Mai) → khác người; 1 bên không có danh xưng → chỉ tính khi chỉ có đúng 1 người tên đó.
 */
function matchContact({ name, phoneHint, customers = [] }) {
  const sameName = customers.filter(c => bareName(c.name) === bareName(name));
  const title = titleOf(name);
  const byName = sameName.filter(c => {
    const t = titleOf(c.name);
    if (t && title) return t === title;
    if (!t && !title) return true;
    return sameName.length === 1;
  });
  const digits = String(phoneHint || '').replace(/\D/g, '');
  const matches = digits ? byName.filter(c => String(c.phone || '').replace(/\D/g, '').includes(digits)) : byName;
  if (matches.length === 1) return { customerId: matches[0].id };
  if (digits && matches.length > 1) {
    return { candidates: matches.map(c => ({ customer_id: c.id, name: c.name, phone: c.phone })) };
  }
  return { temporaryName: String(name).trim() };
}

/**
 * Dịch vụ cho create_booking của AI (#42): service_id + extra_service_ids → danh sách (thứ tự giữ nguyên),
 * thời lượng + giá là tổng. Ghi chú chỉ là ghi chú người dùng nói — KHÔNG ghi tên dịch vụ vào đó.
 * duration_minutes (thời lượng tùy chỉnh) → tổng đúng bằng số đó: dịch vụ cuối mang phần chênh.
 * @returns {{ rows, duration, price, notes } | { error }}
 */
function toCreateServices(params, catalog = []) {
  const ids = [params.service_id, ...(Array.isArray(params.extra_service_ids) ? params.extra_service_ids : [])].filter(Boolean);
  const missing = ids.filter(id => !catalog.some(s => s.id === id));
  if (missing.length) {
    return { error: `service_id không hợp lệ hoặc không tồn tại: ${missing.join(', ')}. Hãy gọi get_spa_context để lấy đúng UUID dịch vụ rồi thử lại, KHÔNG tự đoán UUID.` };
  }
  const plan = planNewServices(ids, catalog);
  if (plan.refused) return { error: plan.refused };
  let { rows, duration } = plan;
  const custom = parseInt(params.duration_minutes, 10);
  if (custom > 0 && custom !== duration) {
    const before = rows.slice(0, -1).reduce((sum, r) => sum + r.duration_minutes, 0);
    const last = { ...rows.at(-1), duration_minutes: Math.max(5, custom - before) };
    rows = [...rows.slice(0, -1), last];
    duration = before + last.duration_minutes;
  }
  return { rows, duration, price: plan.price, notes: params.notes || null };
}

const SERVICE_CHANGE_PARAMS = ['service_id', 'service_ids', 'add_service_ids'];

/**
 * Đổi dịch vụ trên lịch nhóm (#42, owner 1/12): LUÔN hỏi khách nào trước, kèm lựa chọn "Cả nhóm" — kể cả khi
 * người dùng nêu tên 1 khách ("thêm yvv cho chị Vy"), vì cả nhóm thường đặt chung 1 tên.
 * @returns danh sách khách chưa hủy để hỏi, hoặc null = không cần hỏi (không đổi dịch vụ / không thuộc nhóm / đã chọn)
 */
function serviceGuestChoice({ booking, group = [], params = {} }) {
  if (params.guest_confirmed === true) return null;
  if (!SERVICE_CHANGE_PARAMS.some(k => params[k] !== undefined)) return null;
  if (!booking.group_booking_id) return null;
  const others = group.filter(g => g.id !== booking.id && g.status !== 'cancelled');
  if (!others.length) return null;
  return [booking, ...others].map(g => ({
    booking_id: g.id,
    name: displayName(g),
    therapist: g.employees?.name || 'Chưa xếp NV',
    start_time: String(g.start_time).slice(0, 5),
    service: g.services?.name || null
  }));
}

/**
 * Kết quả tool → lựa chọn bấm được dưới câu hỏi của AI (owner 1/12). Bấm = gửi command như người dùng gõ;
 * reply_to_booking_ids gắn đúng lịch của khách được chọn để AI gọi lại đúng lịch.
 * @returns {{ label, command, reply_to_booking_ids? }[]}
 */
function aiChoices(result) {
  if (!result || typeof result !== 'object') return [];
  if (result.needs_guest_choice && Array.isArray(result.guests)) {
    const guests = result.guests.map(g => ({
      label: [g.name, g.therapist, g.start_time].filter(Boolean).join(' · '),
      command: `Chỉ khách ${g.name} (${[g.therapist, g.start_time].filter(Boolean).join(', ')})`,
      reply_to_booking_ids: [g.booking_id]
    }));
    const all = result.group_option && result.guests.length
      ? [{ label: 'Cả nhóm', command: 'Cả nhóm', reply_to_booking_ids: [result.guests[0].booking_id] }]
      : [];
    return [...guests, ...all];
  }
  // Nhiều lịch cùng khớp tên khách: nút nêu cả tên trên lịch lẫn tên hồ sơ (bookingNames.js)
  if (result.needs_booking_choice && Array.isArray(result.bookings)) {
    return result.bookings.map(b => ({
      label: [b.name, b.therapist, b.start_time].filter(Boolean).join(' · '),
      command: `Lịch của ${b.name} (${[b.therapist, b.start_time].filter(Boolean).join(', ')})`,
      reply_to_booking_ids: [b.booking_id]
    }));
  }
  if (result.needs_service_choice && Array.isArray(result.suggestions)) {
    return result.suggestions.map(s => ({ label: s.name, command: s.name }));
  }
  return [];
}

const plain = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'd').toLowerCase().trim();

/**
 * Lệnh này là khôi phục lịch đã hủy (#62) → server không cho create_booking trong lệnh đó.
 * Có dấu thì khớp đúng dấu (khách tên "Khôi Phúc", "Bố Huy" vẫn đặt lịch được); gõ không dấu thì phải đi kèm lịch / nhóm.
 * "Phục hồi" một mình là tên dịch vụ ("Ý phục hồi") nên không tính. Nói rõ tạo lịch mới → không phải khôi phục.
 * Đang trả lời câu AI hỏi lại cho lệnh khôi phục ở lượt trước → vẫn tính, trừ khi đặt cho khách khác.
 * @param body { command, conversation_history: [{ role: 'user' | 'model', text }] } như AI chat gửi lên
 */
const WORD = (list) => new RegExp(`(?<!\\p{L})(${list})(?!\\p{L})`, 'u');
const RESTORE_WORDS = WORD('khôi phục|hoàn tác|(hủy|huỷ|xóa|xoá|cancel) (nhầm|lầm|lộn)|bỏ hủy|bỏ huỷ|đặt lịch lại|restore|undo|hoan tac'
  + '|(phục hồi|lấy lại|mở lại|đặt lại|khoi phuc|phuc hoi|lay lai|mo lai|bo huy|huy nham) (lại |lai )?(lịch|lich|nhóm|nhom|booking)');
// "lịch mới hủy" = lịch vừa bị hủy, không phải lịch mới. Không dấu thì "huy" + giờ là khách tên Huy ("lich moi Huy 5h").
const CREATE_WORDS = WORD('(lịch|đặt|tạo) mới(?! (bị |vừa |được )?(hủy|huỷ|xóa|xoá|cancel)(?!\\p{L}))'
  + '|(lich|dat|tao) moi(?! (bi |vua |duoc )?(huy|xoa|cancel)(?!\\p{L})(?! \\d))'
  + '|(tạo|tao|đặt|dat) lịch(?! lại)|(tao|dat) lich(?! lai)');
const lower = (text) => String(text || '').normalize('NFC').toLowerCase().replace(/\s+/g, ' ');
// Có giờ (5h, 18h30, 6 giờ) thường là đặt lịch → các cách nói mơ hồ bên dưới chỉ tính là khôi phục khi không có giờ.
const CLOCK_TIME = /(?<![\d\p{L}])\d{1,2} ?(h|g|giờ|gio|:)(?!\p{L})/u;
// "lấy lại giúp em … vừa hủy", "tạo lại lịch vừa hủy": nhờ làm lại + nhắc lịch đã hủy
const REDO_WORDS = WORD('(lấy|mở|cho|tạo|đặt) lại');
const CANCELLED_WORDS = WORD('(vừa|mới|đã|bị|lỡ|lỡ tay) (bị )?(hủy|huỷ|xóa|xoá)|(hủy|huỷ|xóa|xoá|cancel) (nhầm|lầm|lộn)');
// Không dấu mà không có lịch / nhóm: đứng sau "anh", "chị"… là tên khách ("anh khoi phuc", "anh huy nham", "anh Dat lai") → không tính
const TITLES = 'chị|chi|anh|cô|co|chú|chu|bạn|ban|bác|bac';
const PLAIN_RESTORE = new RegExp(`(?<!(${TITLES}) )(?<!\\p{L})khoi phuc (lai )?(chi|anh|co|chu|ban|bac) \\p{L}`, 'u');
const PLAIN_REBOOK = new RegExp(`(?<!(${TITLES}) )(?<!\\p{L})(dat lai (lich|nhom|booking)|dat lich lai)(?!\\p{L})`, 'u');
// Bản không dấu của REDO_WORDS + CANCELLED_WORDS
const PLAIN_REDO = new RegExp(`(?<!(${TITLES}) )(?<!\\p{L})(lay|mo|cho|tao|dat) lai(?!\\p{L})`, 'u');
const PLAIN_CANCELLED = new RegExp(`(?<!(${TITLES}) )(?<!\\p{L})((vua|moi|da|bi|lo|lo tay) (bi )?(huy|xoa)|(huy|xoa) (nham|lam|lon))(?!\\p{L})`, 'u');
const PLAIN_MISTAKE = new RegExp(`(?<!(${TITLES}) )(?<!\\p{L})huy nham(?!\\p{L})`, 'u');

function saysRestore(text) {
  const t = lower(text);
  if (CREATE_WORDS.test(t)) return false;
  if (RESTORE_WORDS.test(t) || PLAIN_RESTORE.test(t) || PLAIN_REBOOK.test(t)) return true;
  return !CLOCK_TIME.test(t) && (PLAIN_MISTAKE.test(t) || (REDO_WORDS.test(t) && CANCELLED_WORDS.test(t))
    || (PLAIN_REDO.test(t) && PLAIN_CANCELLED.test(t)));
}

// "chị lấy 3h", "chị ơi": chữ sau "chị" không phải tên khách. So đúng dấu để khách tên Huy, Đạt không bị coi là "hủy", "đặt".
const NOT_A_NAME = new Set(['ơi', 'oi', 'lấy', 'lay', 'chọn', 'chon', 'muốn', 'muon', 'cần', 'nói', 'bảo', 'đó', 'này', 'ấy', 'kia', 'đặt', 'hủy', 'huỷ', 'chị', 'chi', 'anh']);
// Chữ của lệnh khôi phục / hủy ở lượt trước, bỏ đi trước khi tìm tên khách. Không dấu mà đứng sau "anh", "chị"… là tên khách → giữ.
const COMMAND_WORDS = new RegExp('(?<!\\p{L})(khôi phục|hủy|huỷ|đặt)(?!\\p{L})'
  + `|(?<!(${TITLES}) )(?<!\\p{L})(khoi phuc|(vua|moi|da|bi|lo|lo tay) huy|huy (?=(nham|lam|lon|lich|nhom|${TITLES})(?!\\p{L}))|dat (?=(lai|lich)(?!\\p{L})))`, 'gu');
/** Có giờ + tên khách chưa ai nhắc ở lượt trước ("chị Lan 3h 2ng") → lịch mới, không phải câu trả lời. Không chắc → coi là trả lời. */
function booksAnotherGuest(command, previousTexts) {
  const t = lower(command);
  if (!CLOCK_TIME.test(t) || WORD('nhom|lich|cai').test(plain(t))) return false;
  const names = [...t.matchAll(new RegExp(`(?<!\\p{L})(${TITLES}) (\\p{L}+)`, 'gu'))].map(m => m[2]).filter(n => !NOT_A_NAME.has(n)).map(plain);
  const mentioned = new Set(lower(previousTexts.join(' ')).replace(COMMAND_WORDS, ' ').split(/[^\p{L}]+/u).filter(w => !NOT_A_NAME.has(w)).map(plain));
  return names.length > 0 && names.every(n => !mentioned.has(n));
}

function asksToRestore({ command, conversation_history: history } = {}) {
  if (saysRestore(command)) return true;
  if (!Array.isArray(history) || CREATE_WORDS.test(lower(command))) return false;
  const last = (role) => history.filter(m => m?.role === role).at(-1)?.text;
  if (booksAnotherGuest(command, [last('user'), last('model')])) return false;
  const reply = lower(last('model'));
  return saysRestore(last('user')) && reply.includes('?') && !reply.includes('đã khôi phục');
}

const isPlaceholderService = (s) => plain(s.name) === 'giu cho';

/**
 * Dịch vụ gần đúng nhất với chữ người dùng nói (#42): khớp mã / tên → đúng dịch vụ đó; không thì các dịch vụ có
 * tên hoặc nhóm chứa chữ đó (VD "gội" → nhóm Gội Đầu). Không bao giờ gợi ý "Giữ chỗ". Tối đa 6.
 */
function closestServices(query, services = []) {
  const q = plain(query);
  if (!q) return [];
  const list = services.filter(s => !isPlaceholderService(s));
  const codes = (s) => (Array.isArray(s.shortcodes) ? s.shortcodes : []).map(plain);
  const exact = list.filter(s => codes(s).includes(q) || plain(s.name) === q);
  if (exact.length) return exact.slice(0, 6);
  return list.filter(s => plain(s.name).includes(q) || plain(s.category).includes(q) || codes(s).some(c => c.startsWith(q))).slice(0, 6);
}

/**
 * Ngày của các lịch Chat đã thấy trong một lệnh ({ id: ngày }), để check-in dừng khi lịch vừa bị dời ngày.
 * Lần tìm đầu tiên được giữ: tìm lại sau khi bị báo "vừa thay đổi" không được tính là nhân viên đã thấy ngày mới.
 * Tool tự đổi lịch (VD "dời sang hôm nay rồi check in") → theo ngày vừa ghi.
 */
function daysSeen(seen, tool, result) {
  const rows = [result?.bookings, result?.booking, result?.group_siblings].flat().filter(b => b?.id && b.booking_date);
  const found = Object.fromEntries(rows.map(b => [b.id, b.booking_date]));
  return tool === 'search_bookings' ? { ...found, ...seen } : { ...seen, ...found };
}

module.exports = {
  daysSeen, asksToRestore, serviceGuestChoice, aiChoices, closestServices, toCreateServices, toBookingChange, normalizeScope, guestChoice, matchContact, bareName };
