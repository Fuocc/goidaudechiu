/**
 * Ký số dữ liệu hoàn tác (undo) của AI chat.
 *
 * Trước đây client gửi lại nguyên `snapshot` và backend ghi thẳng vào DB → bất kỳ tài khoản staff nào
 * cũng sửa được giá/trạng thái của mọi lịch qua /bookings/undo. Giờ:
 *  - Khi AI thực hiện thao tác, server gắn vào action: `after` (dấu vân tay trạng thái SAU thao tác của
 *    từng lịch), `iat`, `uid` và `sig` = HMAC(toàn bộ action). Client chỉ lưu và gửi lại nguyên văn.
 *  - Khi hoàn tác: chữ ký sai / quá hạn / khác người tạo → từ chối. Lịch nào có dấu vân tay hiện tại
 *    khác `after` (đã bị sửa sau đó, hoặc đã hoàn tác rồi) → bỏ qua, không ghi đè.
 * Không cần thêm bảng DB. Khóa ký: UNDO_SIGNING_SECRET, chưa đặt thì suy ra từ CLERK_SECRET_KEY.
 */
const crypto = require('crypto');
const supabase = require('../supabaseClient');

// Các trường được khôi phục khi hoàn tác (cũng là các trường dùng để tính dấu vân tay). Trừ employee_picked: chỉ là
// ghi nhận ai chọn NV, và tính vào thì nút Hoàn tác phát ra trước khi thêm cột sẽ bị từ chối
const { RESTORE_FIELDS, placementSent } = require('./bookingChange');
const UNDO_FINGERPRINT_FIELDS = RESTORE_FIELDS.filter(f => f !== 'employee_picked');
const UNDO_MAX_AGE_MS = 24 * 60 * 60 * 1000;

let cachedKey = null;
function signingKey() {
  if (cachedKey) return cachedKey;
  if (process.env.UNDO_SIGNING_SECRET) {
    cachedKey = Buffer.from(process.env.UNDO_SIGNING_SECRET, 'utf8');
  } else if (process.env.CLERK_SECRET_KEY) {
    // Suy ra một khóa con (không dùng trực tiếp khóa Clerk làm khóa ký)
    cachedKey = crypto.createHmac('sha256', process.env.CLERK_SECRET_KEY).update('yoi-undo-signing-v1').digest();
    console.warn('[undo] Chưa đặt UNDO_SIGNING_SECRET — đang dùng khóa suy ra từ CLERK_SECRET_KEY.');
  } else {
    throw new Error('Thiếu UNDO_SIGNING_SECRET để ký dữ liệu hoàn tác');
  }
  return cachedKey;
}

// JSON ổn định (sắp xếp key, bỏ key undefined như JSON.stringify) để chữ ký không đổi sau khi
// action đi một vòng qua client (JSON.parse/stringify, localStorage).
function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(v => (v === undefined ? 'null' : stableStringify(v))).join(',')}]`;
  if (value && typeof value === 'object') {
    const keys = Object.keys(value).filter(k => value[k] !== undefined).sort();
    return `{${keys.map(k => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value === undefined ? null : value);
}

// fields: chỉ tính trên vài ô (action.fields, lưu ghi chú / khách đặt cả nhóm); không có → mọi ô như trước
function fingerprintRow(row, fields = UNDO_FINGERPRINT_FIELDS) {
  if (!row) return null;
  const picked = {};
  for (const field of fields) picked[field] = row[field] ?? null;
  return crypto.createHash('sha256').update(stableStringify(picked)).digest('base64url');
}

function computeSig(action) {
  const { type, booking_ids, snapshot, after, iat, uid, all_or_nothing, fields, customer } = action; // không có 3 ô cuối → chữ ký như trước
  return crypto.createHmac('sha256', signingKey())
    .update(stableStringify({ type, booking_ids, snapshot, after, iat, uid, all_or_nothing, fields, customer }))
    .digest('base64url');
}

// Đọc trạng thái hiện tại của các lịch → { id: dấu vân tay | null nếu không còn }
async function fingerprintsFor(ids) {
  const result = Object.fromEntries(ids.map(id => [id, null]));
  if (ids.length === 0) return result;
  const { data, error } = await supabase.from('bookings').select('*').in('id', ids);
  if (error) throw error;
  for (const row of data || []) result[row.id] = fingerprintRow(row);
  return result;
}

/**
 * Gắn after/iat/uid/sig vào action vừa thực hiện. Phải gọi NGAY sau khi tool chạy xong (trước tool kế
 * tiếp) để `after` là trạng thái sau đúng thao tác này — nếu 1 lệnh sửa cùng lịch 2 lần, hoàn tác theo
 * thứ tự ngược vẫn khớp từng bước. Lỗi khi ký → trả action chưa ký (hoàn tác sẽ bị từ chối), không làm
 * hỏng lệnh AI.
 * @param rows các lịch thao tác đó vừa đọc lại sau khi ghi (check-in). Có thì `after` lấy từ đây, không đọc lần nữa:
 *             người khác sửa sau lần đọc đó → dấu vân tay khác → hoàn tác bị từ chối, không đè phần họ sửa.
 */
async function signUndoAction(action, userId, rows) {
  try {
    const ids = Array.isArray(action.booking_ids) ? action.booking_ids : [];
    const signed = { ...action, after: rows ? Object.fromEntries(ids.map(id => [id, fingerprintRow(rows.find(r => r.id === id), action.fields)])) : await fingerprintsFor(ids), iat: Date.now(), uid: userId || null };
    signed.sig = computeSig(signed);
    return signed;
  } catch (err) {
    console.error('[undo] Không ký được dữ liệu hoàn tác:', err.message);
    return action;
  }
}

/**
 * Undo cho một lần check-in từ dashboard (checkInBooking thành công): mọi khách của lần đó về đúng như trước,
 * hoặc không khách nào (all_or_nothing) — khác undo của AI, vốn bỏ qua từng lịch đã đổi.
 * Không có gì hoàn tác được (snapshot rỗng) → undefined, dashboard không hiện nút.
 */
const checkInUndo = async (result, userId) => (result.snapshot.length ? signUndoAction({
  type: 'check_in', booking_ids: result.snapshot.map(b => b.id), snapshot: result.snapshot, all_or_nothing: true
}, userId, result.bookings) : undefined);

/**
 * Undo cho một lần lưu cả nhóm từ dashboard (changeBooking thành công): mỗi khách về đúng ghi chú, giờ, dịch vụ, khách đặt
 * của khách đó. Chỉ lưu ghi chú / khách đặt → chỉ trả đúng các ô đó (fields): đổi giờ hay check-in sau đó không cản hoàn tác.
 * Lưu có ô đặt lịch → so cả lịch: khách nào đã sửa sau đó thì bỏ qua khách đó.
 * Không khách nào khác đổi theo → undefined, dashboard hoàn tác như lưu một lịch.
 */
const groupSaveUndo = async (result, change, userId) => {
  if (!result.groupUpdatedIds?.length) return undefined;
  const fields = placementSent(change) ? undefined
    : change.customer_update || change.customer_id !== undefined || change.temporary_name !== undefined
      ? ['customer_id', 'temporary_name', 'notes', 'internal_note'].filter(k => k.startsWith('customer') || k === 'temporary_name' || change[k] !== undefined)
      : ['notes', 'internal_note'].filter(k => change[k] !== undefined);
  const snapshot = fields
    ? result.snapshot.map(b => Object.fromEntries(['id', ...fields].map(k => [k, b[k] ?? null])))
    : result.snapshot;
  return signUndoAction({
    type: 'update', booking_ids: result.snapshot.map(b => b.id), snapshot, fields, customer: result.customerChange
  }, userId, [result.booking, ...result.groupBookings]);
};

/**
 * Chọn lịch khôi phục được từ snapshot của action. Lịch đã đổi sau thao tác (dấu vân tay khác `after`), đã hoàn tác rồi
 * hoặc đã bị xóa → bỏ qua, không ghi đè. all_or_nothing: một lịch bị bỏ qua thì bỏ qua hết.
 * @param currentById Map(id → dòng hiện tại trong DB)
 */
function pickRestorable(action, currentById) {
  const ids = action.booking_ids;
  const rows = [];
  const skipped = [];
  for (const row of Array.isArray(action.snapshot) ? action.snapshot : []) {
    if (!row || typeof row.id !== 'string' || !ids.includes(row.id)) continue; // chỉ lịch thuộc đúng action này
    const current = currentById.get(row.id);
    if (current && fingerprintRow(current, action.fields) === action.after[row.id]) rows.push({ current, snapshot: row });
    else skipped.push(row.id);
  }
  if (action.all_or_nothing && skipped.length) return { rows: [], skipped: [...rows.map(r => r.current.id), ...skipped] };
  return { rows, skipped };
}

/** Kiểm tra chữ ký + hạn + người tạo. Trả { ok: true } hoặc { ok: false, error } */
function verifyUndoAction(action, userId) {
  if (!action || typeof action.sig !== 'string' || !action.after || typeof action.iat !== 'number') {
    return { ok: false, error: 'Thao tác này được tạo trước bản cập nhật bảo mật nên không thể hoàn tác tự động. Vui lòng sửa lịch thủ công.' };
  }
  let expected;
  try {
    expected = computeSig(action);
  } catch (err) {
    return { ok: false, error: 'Máy chủ chưa cấu hình khóa hoàn tác.' };
  }
  const a = Buffer.from(action.sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, error: 'Dữ liệu hoàn tác không hợp lệ.' };
  }
  if (Date.now() - action.iat > UNDO_MAX_AGE_MS) {
    return { ok: false, error: 'Thao tác đã quá 24 giờ, không thể hoàn tác.' };
  }
  if (action.uid && userId && action.uid !== userId) {
    return { ok: false, error: 'Chỉ người đã ra lệnh mới hoàn tác được thao tác này.' };
  }
  return { ok: true };
}

module.exports = {
  UNDO_MAX_AGE_MS,
  fingerprintRow,
  signUndoAction,
  checkInUndo,
  groupSaveUndo,
  pickRestorable,
  verifyUndoAction,
  signingKey,       // dùng chung cho token xác nhận của AI (lib/confirmToken.js)
  stableStringify
};
