/**
 * Booking change: MỌI thay đổi trên lịch đã có (từ nhân viên, AI) đi qua module này — xem spec #8.
 */
const { toMinutes, toHHMM, endTime } = require('./timeOfDay');
const { placeBookings, guardWrite } = require('./bookingEngine');
const { isHoldBooking } = require('./holds');
const { validBase, entryOf, asSeen, overwrites, alreadySaved, expectOf, changedElsewhere } = require('./seenBooking');
const { bookingLength, buildServiceRows, guardRows, totalPrice, sameServiceList, SERVICE_LIST_SELECT, withServiceList } = require('./serviceList');

// Danh sách dịch vụ đọc kèm lịch khi sửa (đủ để tính thời lượng, giá, và hoàn tác)
const LIST_FOR_CHANGE = 'booking_services(position, service_id, price, duration_minutes)';

// Dịch vụ "Giữ chỗ" (dashboard tạo lịch không chọn dịch vụ) — bị bỏ khi lịch có dịch vụ thật
const PLACEHOLDER_SERVICE_NAME = 'giữ chỗ';
const isPlaceholderId = (id, catalog) => (catalog.find(s => s.id === id)?.name || '').trim().toLowerCase() === PLACEHOLDER_SERVICE_NAME;

/**
 * Danh sách dịch vụ mới từ service_ids (thuần, #38). Dịch vụ đã có trên lịch giữ giá + thời lượng lúc chọn;
 * dịch vụ mới lấy theo thực đơn. Có dịch vụ thật → bỏ "Giữ chỗ".
 * @returns {{ rows, changed } | { refused }}
 */
function planServiceList(booking, serviceIds, catalog = []) {
  if (!Array.isArray(serviceIds) || serviceIds.length === 0) return { refused: 'Lịch phải có ít nhất 1 dịch vụ' };
  const isPlaceholder = (id) => isPlaceholderId(id, catalog);
  const ids = serviceIds.some(id => !isPlaceholder(id)) ? serviceIds.filter(id => !isPlaceholder(id)) : serviceIds;
  const current = guardRows(booking);
  const unused = [...current];
  let rows;
  try {
    rows = ids.map(id => {
      const i = unused.findIndex(r => r.service_id === id);
      return i >= 0 ? unused.splice(i, 1)[0] : buildServiceRows([id], catalog)[0];
    });
  } catch (err) {
    return { refused: err.message };
  }
  return { rows, changed: JSON.stringify(rows) !== JSON.stringify(current) };
}

// Các ô đặt lịch của PUT /bookings/:id. Không gửi ô nào = chỉ sửa ghi chú / khách đặt, vị trí giữ nguyên
const PLACEMENT_KEYS = ['service_id', 'service_ids', 'branch_id', 'booking_date', 'start_time', 'end_time', 'employee_id'];
const placementSent = (change) => PLACEMENT_KEYS.some(k => change[k] !== undefined);
const INFO_KEYS = ['notes', 'internal_note', 'customer_id', 'temporary_name', 'customer_update'];

/**
 * Body của PUT /bookings/:id → change cho changeBooking (thuần). Có ô đặt lịch nào thì phải gửi đủ, trừ nhân viên:
 * không gửi employee_id = giữ người đang xếp trong database, null / rỗng = bỏ nhân viên.
 * @returns {{ change, seen?, base? } | { error }}
 * seen (tùy chọn) = [{ id, notes }] hoặc [{ id, customer_id, temporary_name, customer_name }]: giá trị lúc người dùng bắt đầu gõ.
 * base (tùy chọn) = các lịch như màn đang thấy, xem lib/seenBooking.js.
 */
function staffChange(body = {}) {
  const { seen, base } = body;
  if (seen !== undefined && !(Array.isArray(seen) && seen.length <= 50 && seen.every(v => v && typeof v === 'object' && typeof v.id === 'string'))) {
    return { error: 'seen must be an array of { id, … }' };
  }
  if (base !== undefined && !validBase(base)) return { error: 'base must be an array of { id, … }' };
  const cu = onlyFields(body.customer_update);
  if (cu.error) return cu;
  const result = changeOf({ ...body, customer_update: cu.value });
  // Gửi cả hồ sơ mà không nêu only = màn máy tính bản cũ: xem wholeProfile ở changeBooking
  const wholeProfile = !!body.customer_update && body.customer_update.only === undefined;
  return result.error ? result : { ...result, ...(wholeProfile && { wholeProfile }), ...(seen !== undefined && { seen }), ...(base !== undefined && { base }) };
}

// customer_update.only = tên các ô thật sự muốn đổi. Điện thoại gửi kèm cả hồ sơ cho máy chủ cũ (ô nào thiếu là bị xóa);
// máy chủ này chỉ lấy ô được nêu, phần còn lại của hồ sơ giữ bản đang lưu. Không có only → như trước.
const CUSTOMER_KEYS = ['name', 'phone', 'email', 'habits'];
function onlyFields(cu) {
  if (!cu || typeof cu !== 'object' || cu.only === undefined) return { value: cu };
  const { only } = cu;
  if (!Array.isArray(only) || !only.length || !only.every(k => CUSTOMER_KEYS.includes(k))) {
    return { error: `customer_update.only must list some of: ${CUSTOMER_KEYS.join(', ')}` };
  }
  return { value: Object.fromEntries(only.map(k => [k, cu[k]])) };
}
function changeOf(body) {
  const { service_id, service_ids, branch_id, booking_date, start_time, end_time } = body;
  const info = Object.fromEntries(INFO_KEYS.map(k => [k, body[k]]));
  if (!placementSent(body) && INFO_KEYS.some(k => body[k] !== undefined)) return { change: info };
  // service_ids (có thứ tự, #38) hoặc service_id (= danh sách 1 dịch vụ)
  if (service_ids !== undefined && !Array.isArray(service_ids)) return { error: 'service_ids must be an array' };
  if ((!service_id && service_ids === undefined) || !branch_id || !start_time) {
    return { error: 'service_id (or service_ids), branch_id, start_time are required' };
  }
  return {
    change: {
      ...info,
      ...(service_ids !== undefined ? { service_ids } : { service_id }),
      branch_id, booking_date, start_time, end_time,
      // employee_id rỗng / null = lịch chưa xếp nhân viên (cột "Chưa xếp NV")
      ...('employee_id' in body ? { employee_id: body.employee_id || null } : {}),
      // "Hoàn tác" trên điện thoại trả luôn ghi nhận ai đã chọn NV; các lần sửa khác không gửi
      ...(typeof body.employee_picked === 'boolean' ? { employee_picked: body.employee_picked } : {})
    }
  };
}

// Field không gửi (undefined) → giữ giá trị cũ của lịch
const pick = (change, booking, key) => (change[key] !== undefined ? change[key] : booking[key]);
// Đổi tên trong lịch chỉ là tên riêng của lịch, không bao giờ vào hồ sơ khách
const { keepOwnName } = require('./publicBooking');

/**
 * Bước lên kế hoạch (thuần, không đụng DB): lịch + dịch vụ + thay đổi → trạng thái đích của từng lịch.
 * @param scope  'booking' | 'group' | undefined; group = các lịch cùng nhóm (có thể gồm cả lịch đã hủy)
 * @param customer hồ sơ khách đặt hiện tại { name, phone, email, habits } (khi có customer_update)
 * @returns {{ targets: { id, set, placementChanged }[], customerUpdate: { id, data } | null } | { scopeRequired: true, groupSize } | { refused }}
 *   targets[0] luôn là lịch đang sửa; các phần tử sau là khách cùng nhóm (chỉ các field áp cho cả nhóm đã đổi).
 *   customerUpdate: SĐT / email / thói quen của khách đặt cần sửa (null = không sửa); không bao giờ có tên.
 *   placementChanged: NV / chi nhánh / ngày / giờ thật sự đổi → phải qua booking engine;
 *   không đổi (VD chỉ sửa ghi chú) → ghi thẳng, lịch vốn đã chồng nhau vẫn lưu được.
 */
function planChange({ booking, service, catalog = [], change: asked, scope, group = [], customer = null }) {
  const change = keepOwnName(booking, asked, customer);
  // Nhân viên gửi danh sách dịch vụ (service_ids, có thứ tự) — #38
  let list = null;
  if (change.service_ids !== undefined) {
    list = planServiceList(booking, change.service_ids, catalog);
    if (list.refused) return { refused: list.refused };
  }
  const start_time = pick(change, booking, 'start_time');
  const booking_date = pick(change, booking, 'booking_date');
  const startChanged = toMinutes(start_time) !== toMinutes(booking.start_time);
  const timingChanged = booking_date !== booking.booking_date || startChanged;

  // Field áp cho cả nhóm (docs/booking-rules.md › "Group rules"); NV và giờ kết thúc luôn chỉ cho khách này
  // Dashboard luôn gửi lại mọi field: "" và null cùng nghĩa là trống → không tính là đổi
  const changed = (key) => change[key] !== undefined && (change[key] || null) !== (booking[key] || null);
  const serviceChanged = list ? list.changed : changed('service_id');
  const branchChanged = changed('branch_id');
  const notesChanged = changed('notes');
  const internalNoteChanged = changed('internal_note');
  // Đổi khách đặt (chọn khách khác / đổi tên) → gắn lại mọi khách; chỉ sửa SĐT / email / thói quen → chỉ sửa hồ sơ
  const contactLinkChanged = changed('customer_id') || changed('temporary_name');
  const contactChanged = contactLinkChanged || !!change.customer_update;
  const groupWideChanged = timingChanged || serviceChanged || branchChanged || notesChanged || internalNoteChanged || contactChanged;

  // Lịch thuộc nhóm đổi field áp cho cả nhóm mà không nói rõ phạm vi → hỏi lại (backend không tự đoán)
  const others = group.filter(g => g.id !== booking.id && g.status !== 'cancelled');
  if (others.length && groupWideChanged && !scope) return { scopeRequired: true, groupSize: others.length + 1 };

  // Thời lượng + giá: giữ dịch vụ → theo danh sách dịch vụ đang có của lịch (tổng, spec #36);
  // đổi sang 1 dịch vụ khác (kiểu cũ) hoặc lịch chưa có danh sách → theo dịch vụ đó
  // "Cả nhóm" + danh sách dịch vụ (owner 1/12): đổi sang → mọi khách cùng danh sách; thêm (add_service_ids) →
  // nối vào danh sách riêng của từng khách. Dịch vụ khách đã có giữ giá + thời lượng lúc chọn.
  const guestLists = new Map();
  if (list && scope === 'group' && others.length) {
    const add = Array.isArray(change.add_service_ids) ? change.add_service_ids : null;
    for (const g of others) {
      const own = guardRows(g).map(r => r.service_id);
      const ids = add ? [...(own.length ? own : [g.service_id].filter(Boolean)), ...add] : change.service_ids;
      const gl = planServiceList(g, ids, catalog);
      if (gl.refused) return { refused: gl.refused };
      if (gl.changed) guestLists.set(g.id, gl.rows);
    }
  }
  const keepList = !serviceChanged && Array.isArray(booking.booking_services) && booking.booking_services.length > 0;
  const length = list?.changed ? list.rows.reduce((sum, r) => sum + r.duration_minutes, 0)
    : keepList ? bookingLength(booking) : (service.duration_minutes || 60);
  // Dashboard gửi end_time (kéo dài / rút ngắn trên lịch) thì dùng đúng giờ đó
  // Danh sách dịch vụ đổi (#38) → giờ kết thúc luôn theo tổng danh sách mới (dashboard gửi lại end_time cũ)
  // Không gửi ô đặt lịch nào (chỉ ghi chú / khách đặt) → giữ giờ kết thúc đang lưu, kể cả đã kéo dài
  const end_time = !placementSent(change) ? booking.end_time : (!list?.changed && change.end_time) || endTime(start_time, length);
  const set = {
    service_id: list ? list.rows[0].service_id : pick(change, booking, 'service_id'),
    branch_id: pick(change, booking, 'branch_id'),
    employee_id: pick(change, booking, 'employee_id'),
    customer_id: pick(change, booking, 'customer_id'),
    temporary_name: pick(change, booking, 'temporary_name'),
    booking_date: pick(change, booking, 'booking_date'),
    start_time,
    end_time,
    // như luồng tạo lịch: giá dịch vụ (lịch nhiều dịch vụ: tổng), không nhân số khách
    total_price: list?.changed ? totalPrice(list.rows) : keepList ? totalPrice(guardRows(booking)) : (service.price || 0),
    notes: pick(change, booking, 'notes'),
    internal_note: pick(change, booking, 'internal_note')
  };
  // Danh sách đổi → ghi cùng lúc với giờ qua booking_guard_write (thay cả danh sách)
  if (list?.changed) set.services = list.rows;
  const placementChanged = set.employee_id !== booking.employee_id
    || set.branch_id !== booking.branch_id
    || set.booking_date !== booking.booking_date
    || startChanged
    || toMinutes(end_time) !== toMinutes(booking.end_time);
  // Sửa hồ sơ khách đặt (cùng cách ghi với PUT /customers/:id). Nhóm + "Chỉ khách này":
  // SĐT / email / thói quen là của cả nhóm → từ chối.
  let customerUpdate = null;
  const cu = change.customer_update;
  if (cu && typeof cu === 'object' && set.customer_id) {
    const data = { phone: cu.phone, email: cu.email, habits: cu.habits || null };
    if (others.length && scope === 'booking') {
      const same = (k) => (data[k] || null) === (customer?.[k] || null);
      if (!same('phone') || !same('email') || !same('habits')) {
        return { refused: 'SĐT / email / thói quen là của khách đặt (cả nhóm) — hãy chọn "Cả nhóm".' };
      }
    } else {
      customerUpdate = { id: set.customer_id, data };
    }
  }

  const targets = [{ id: booking.id, set, placementChanged }];

  // Cả nhóm: field áp cho cả nhóm đã đổi → chép sang mọi khách chưa hủy; NV mỗi người giữ nguyên.
  // Giờ (ADR 0001): cùng giờ bắt đầu mới, mỗi người giữ thời lượng đang đặt; chỉ đổi ngày → giữ giờ bắt đầu của mình.
  if (scope === 'group' && (groupWideChanged || guestLists.size)) {
    for (const g of others) {
      const s = {};
      let moved = false;
      const gRows = guestLists.get(g.id);
      const gServiceChanged = list ? !!gRows : serviceChanged;
      if (timingChanged || gServiceChanged) {
        // Đổi dịch vụ → thời lượng của danh sách / dịch vụ mới; không thì giữ thời lượng đang đặt của khách đó
        const length = gRows ? gRows.reduce((sum, r) => sum + r.duration_minutes, 0)
          : (gServiceChanged ? (service.duration_minutes || 60) : toMinutes(g.end_time) - toMinutes(g.start_time));
        const start = startChanged ? start_time : toHHMM(toMinutes(g.start_time));
        if (toMinutes(start) + length > 24 * 60) {
          return { refused: 'Áp cho cả nhóm làm lịch của khách khác trong nhóm vượt qua nửa đêm. Hãy chọn giờ khác hoặc "Chỉ khách này".' };
        }
        const end = endTime(start, length);
        if (timingChanged) Object.assign(s, { booking_date, start_time: start });
        s.end_time = end;
        moved = timingChanged || toMinutes(end) !== toMinutes(g.end_time);
      }
      if (branchChanged) { s.branch_id = set.branch_id; moved = true; }
      if (gRows) Object.assign(s, { service_id: gRows[0].service_id, total_price: totalPrice(gRows), services: gRows });
      else if (gServiceChanged) Object.assign(s, { service_id: set.service_id, total_price: set.total_price });
      // Mỗi field chỉ chép khi chính nó đổi (dashboard không gửi ghi chú nội bộ khi sửa ghi chú)
      if (notesChanged) s.notes = set.notes;
      if (internalNoteChanged) s.internal_note = set.internal_note;
      // Khách có tên riêng cũng về lại khách đặt chung
      if (contactLinkChanged) Object.assign(s, { customer_id: set.customer_id, temporary_name: set.temporary_name });
      targets.push({ id: g.id, set: s, placementChanged: moved });
    }
  }
  return { targets, customerUpdate };
}
/**
 * Bước lên kế hoạch check-in (thuần): khách đến → bắt đầu từ "bây giờ", giữ thời lượng dịch vụ, status = arrived.
 * Chỉ khách đang chờ (WAITING) được check-in; khách đã tới / đã xong / đã hủy giữ nguyên (docs/booking-rules.md › "Check-in only from waiting").
 * @param booking  lịch được bấm check-in, kèm services(duration_minutes) + booking_services (thời lượng = tổng)
 * @param group    các lịch cùng nhóm (kèm services; có thể gồm cả lịch đã hủy)
 * @param scope    'booking' | 'group' | undefined (lịch thuộc nhóm mà không gửi → hỏi)
 * @param start    "HH:MM" giờ check-in (đã làm tròn)
 * @returns {{ targets: { id, start, end }[] } | { scopeRequired: true, groupSize } | { already: ids } | { notWaiting: message } | { refused }}
 *   already = không còn ai để check-in: các khách đã tới trong phạm vi này
 */
const WAITING = ['pending', 'confirmed'];
function planCheckIn({ booking, group = [], scope, start, serviceIds, employeeId, catalog = [] }) {
  // Khách cùng nhóm nhưng khác ngày / chi nhánh thì chưa tới
  const members = group.filter(g => g.id !== booking.id && g.booking_date === booking.booking_date && g.branch_id === booking.branch_id);
  const others = members.filter(g => WAITING.includes(g.status));
  if (!WAITING.includes(booking.status)) {
    if (booking.status !== 'arrived') {
      return { notWaiting: booking.status === 'cancelled'
        ? 'Lịch này đã hủy nên chưa check-in. Khôi phục lịch trước rồi check-in lại.'
        : 'Lịch này đã hoàn thành, không check-in lại được.' };
    }
    if (scope === 'group' && others.length) return { targets: others.map(b => ({ id: b.id, start, end: endTime(start, bookingLength(b)) })) };
    const arrived = scope === 'group' ? members.filter(g => g.status === 'arrived') : [];
    return { already: [booking, ...arrived].map(b => b.id) };
  }
  if (others.length && !scope) return { scopeRequired: true, groupSize: others.length + 1 };

  // #52: dịch vụ / NV chọn lúc check-in từ Home → chỉ cho khách được chạm, ghi cùng lần với giờ mới
  const set = {};
  let length = bookingLength(booking);
  if (serviceIds !== undefined) {
    const list = planServiceList(booking, serviceIds, catalog);
    if (list.refused) return { refused: list.refused };
    if (list.changed) {
      length = list.rows.reduce((sum, r) => sum + r.duration_minutes, 0);
      Object.assign(set, { service_id: list.rows[0].service_id, total_price: totalPrice(list.rows), services: list.rows });
    }
  }
  if (employeeId !== undefined) set.employee_id = employeeId;

  const arriving = scope === 'group' ? [booking, ...others] : [booking];
  return {
    targets: arriving.map(b => (b.id === booking.id && Object.keys(set).length
      ? { id: b.id, start, end: endTime(start, length), set }
      : { id: b.id, start, end: endTime(start, bookingLength(b)) }))
  };
}

/**
 * Bước lên kế hoạch đổi trạng thái (thuần, không đụng DB): hủy, hoàn thành, khôi phục lịch đã hủy…
 * @param scope  'booking' | 'group' | undefined; group = các lịch cùng nhóm (kể cả đã hủy)
 * @returns {{ targets: { id, set, placementChanged }[] } | { scopeRequired: true, groupSize } | { refused }}
 *   placementChanged: rời trạng thái hủy → lịch chiếm lại chỗ, phải qua booking engine.
 */
function planStatusChange({ booking, status, scope, group = [] }) {
  if (status === booking.status) return { refused: 'Lịch hẹn đã ở trạng thái này rồi.' };

  // Khách cùng nhóm mà thay đổi này áp được:
  //  - rời trạng thái hủy (khôi phục) → các khách cũng đã hủy
  //  - hủy → khách chưa hủy, chưa đến, chưa xong (không hủy khách đang / đã làm)
  //  - còn lại → khách chưa hủy
  const leavingCancelled = booking.status === 'cancelled';
  const applies = leavingCancelled
    ? (g) => g.status === 'cancelled'
    : status === 'cancelled'
      ? (g) => !['cancelled', 'arrived', 'completed'].includes(g.status)
      : (g) => g.status !== 'cancelled';
  // Khách đã ở đúng trạng thái đích → bỏ qua (không ghi lại, không xoay tour lần nữa)
  const others = group.filter(g => g.id !== booking.id && g.status !== status && applies(g));
  if (others.length && !scope) return { scopeRequired: true, groupSize: others.length + 1 };

  if (scope !== 'group') return { targets: [{ id: booking.id, set: { status }, placementChanged: leavingCancelled }] };

  // Hủy cả nhóm bắt đầu từ khách đã đến / đã xong → bỏ qua cả khách đó (báo lại cho người gọi)
  const skipSelf = status === 'cancelled' && ['arrived', 'completed'].includes(booking.status);
  const inScope = skipSelf ? others : [booking, ...others];
  if (!inScope.length) return { refused: 'Khách đã đến / đã hoàn thành, không hủy cả nhóm được. Hãy chọn "Chỉ khách này" nếu vẫn muốn hủy khách này.' };
  return {
    targets: inScope.map(b => ({ id: b.id, set: { status }, placementChanged: leavingCancelled })),
    skippedIds: skipSelf ? [booking.id] : []
  };
}

// Field được khôi phục khi hoàn tác (cũng là field tính dấu vân tay — lib/undoToken.js)
const RESTORE_FIELDS = [
  'service_id', 'employee_id', 'employee_picked', 'bed_id', 'branch_id', 'customer_id', 'temporary_name',
  'num_guests', 'booking_date', 'start_time', 'end_time', 'status', 'total_price',
  'notes', 'internal_note', 'group_booking_id'
];
const RESTORE_STATUSES = ['pending', 'confirmed', 'arrived', 'completed', 'cancelled'];
const PLACEMENT_FIELDS = ['employee_id', 'bed_id', 'branch_id', 'booking_date', 'start_time', 'end_time'];

/**
 * Bước lên kế hoạch hoàn tác (thuần): mỗi lịch { current, snapshot } → phần cần ghi để về đúng snapshot.
 * Lịch quay lại chiếm chỗ (đổi giờ / NV / giường / chi nhánh / ngày, hoặc rời trạng thái hủy) → qua booking engine:
 * NV cũ giữ đúng người, giường cũ giữ nếu trống, không xét lại giờ nhận khách muộn nhất.
 * @returns {{ targets: { id, set, placementChanged }[], batches: { branchId, date, items }[], excludeIds: string[] }}
 *   batches: 1 lệnh booking engine cho mỗi (chi nhánh, ngày) đích
 *   excludeIds: lịch booking engine bỏ qua (đang xếp lại / về trạng thái hủy); khách không đổi vị trí vẫn giữ chỗ
 */
function planRestore(rows) {
  const same = (key, a, b) => (key === 'start_time' || key === 'end_time'
    ? toMinutes(a) === toMinutes(b)
    : (a ?? null) === (b ?? null));
  const targets = [];
  const batches = [];
  const excludeIds = [];
  for (const { current, snapshot } of rows) {
    const set = {};
    for (const key of RESTORE_FIELDS) {
      if (!(key in snapshot) || same(key, current[key], snapshot[key])) continue;
      if (key === 'status' && !RESTORE_STATUSES.includes(snapshot.status)) continue;
      set[key] = snapshot[key];
    }
    // Danh sách dịch vụ (spec #36): snapshot có danh sách khác hiện tại → ghi lại đúng danh sách cũ
    const services = Array.isArray(snapshot.booking_services) && snapshot.booking_services.length > 0
      && !sameServiceList(current, snapshot) ? guardRows(snapshot) : undefined;
    const status = set.status ?? current.status;
    const placementChanged = status !== 'cancelled'
      && (current.status === 'cancelled' || PLACEMENT_FIELDS.some(key => key in set));
    targets.push(services ? { id: current.id, set, services, placementChanged } : { id: current.id, set, placementChanged });
    if (placementChanged || status === 'cancelled') excludeIds.push(current.id);
    if (!placementChanged) continue;

    const eff = { ...current, ...set };
    let batch = batches.find(b => b.branchId === eff.branch_id && b.date === eff.booking_date);
    if (!batch) batches.push(batch = { branchId: eff.branch_id, date: eff.booking_date, items: [] });
    batch.items.push({
      ref: current.id, start: eff.start_time, end: eff.end_time, employeeId: eff.employee_id,
      bedId: eff.bed_id, name: eff.temporary_name, skipStartLimit: true
    });
  }
  return { targets, batches, excludeIds };
}

/**
 * Bước lên kế hoạch dồn lịch của 1 NV (thuần) — docs/booking-rules.md › "Booking rules" (AI reassign).
 * Chỉ lịch chưa bắt đầu (pending / confirmed, kể cả giữ chỗ); khách đã đến / đã xong giữ NV (lịch sử, đang làm).
 * Mỗi lịch: NV nhận nếu rảnh + trong ca, không thì người rảnh theo thứ tự tự xếp (trừ NV nghỉ); giữ giờ bắt đầu.
 * @returns item booking engine cho từng lịch (mỗi lịch xếp riêng: không ai nhận lịch này vẫn dồn được lịch khác)
 */
function planReassign({ bookings, fromEmployeeId, toEmployeeId = null }) {
  return bookings
    .filter(b => b.status === 'pending' || b.status === 'confirmed')
    .map(b => ({
      ref: b.id, branchId: b.branch_id, date: b.booking_date, start: b.start_time, end: b.end_time,
      employeeId: toEmployeeId || null, autoEmployee: true, fallbackAuto: true,
      excludeEmployeeIds: [fromEmployeeId], bedId: b.bed_id, skipStartLimit: true
    }));
}

const UPDATED_SELECT = `
  *,
  customers(name, phone, email, habits),
  services(name, duration_minutes, price),
  employees(name),
  beds(name),
  branches(name),
  ${SERVICE_LIST_SELECT}
`;

/**
 * Phần ghi của 1 lịch: dịch vụ không đổi thì bỏ service_id — booking_guard_write thấy service_id
 * (không kèm danh sách) sẽ thay danh sách bằng đúng 1 dịch vụ, làm mất dịch vụ thứ 2 trở đi.
 */
function writeSet(from, set) {
  if (!('service_id' in set) || (set.service_id || null) !== (from.service_id || null)) return set;
  const { service_id: _same, ...rest } = set;
  return rest;
}

/**
 * 1 dòng "updates" cho booking_guard_write: danh sách dịch vụ (#38) đi cạnh set ("services"), không nằm trong
 * các cột cần ghi — DB đọc r->'services' để thay danh sách, còn set chỉ gồm cột của bảng bookings.
 */
function guardUpdate(id, from, set) {
  const { services, ...columns } = set;
  const row = { id, set: writeSet(from, columns) };
  if (services) row.services = services;
  return row;
}

/**
 * Đổi 1 lịch đã có: kiểm tra → (tùy chọn) cập nhật hồ sơ khách → ghi (đổi vị trí thì qua booking engine)
 * → đọc lại + broadcast. Lịch thuộc nhóm: scope 'group' áp field áp cho cả nhóm (ngày / giờ, chi nhánh,
 * dịch vụ, ghi chú, ghi chú nội bộ, khách đặt) cho mọi khách chưa hủy, 'booking' chỉ khách này. NV luôn chỉ cho khách này.
 *
 * @param opts.source   'staff' | 'ai'
 * @param opts.scope    'booking' | 'group' | undefined (lịch thuộc nhóm đổi field áp cho cả nhóm mà không gửi → SCOPE_REQUIRED)
 * @param opts.change   service_id | service_ids (danh sách có thứ tự, #38), branch_id, employee_id, booking_date, start_time, end_time, notes,
 *                      employee_picked (true / false = nói rõ ai chọn NV; không gửi → tự suy ra), internal_note, customer_id, temporary_name, customer_update ({ name, phone, email, habits })
 * @param opts.seen     [{ id, notes | customer_id, temporary_name, customer_name }] — giá trị lúc bắt đầu gõ; đã khác → FIELD_CHANGED, không ghi gì
 * @param opts.base     các lịch như màn đang thấy (lib/seenBooking.js); lần lưu sẽ đè thứ người khác vừa đổi → BOOKING_CHANGED, không ghi gì
 *                      đã được chính lần lưu này ghi rồi (gửi lại) → ok kèm already: true, không ghi gì
 * @param opts.confirm  true = đã bấm "Vẫn lưu" cho vướng mắc; hoặc (conflicts) => boolean (token xác nhận của AI)
 * @returns { ok: true, booking, before, groupUpdatedIds, groupBookings, snapshot, customerChange? } | { ok: false, code: 'SCOPE_REQUIRED', groupSize }
 *        | { ok: false, code: 'BOOKING_CONFLICT', conflicts } | { ok: false, status, error }
 */
async function changeBooking(supabase, { source, bookingId, scope, change, wholeProfile = false, seen, base, confirm = false, broadcast = () => { } }) {
  if (scope !== undefined && scope !== 'booking' && scope !== 'group') throw new Error(`Scope không hợp lệ: ${scope}`);
  const fail = (status, error) => ({ ok: false, status, error });

  const { data: booking, error: bkErr } = await supabase.from('bookings').select(`*, ${LIST_FOR_CHANGE}`).eq('id', bookingId).single();
  if (bkErr || !booking) return fail(404, 'Booking not found');

  // Lịch giữ chỗ tạm thời do khách đang đặt online: không cho sửa (xóa internal_note sẽ làm job dọn giữ chỗ bỏ sót)
  if (isHoldBooking(booking)) {
    return fail(409, 'Đây là lịch giữ chỗ tạm thời của khách đang đặt online, không thể chỉnh sửa.');
  }

  const serviceId = pick(change, booking, 'service_id');
  const branchId = pick(change, booking, 'branch_id');
  const employeeId = pick(change, booking, 'employee_id');
  // NV được CHỌN trong lần sửa này (khác NV đang xếp) → giữ đúng người cho khách này, bận / ngoài ca thì hỏi "Vẫn lưu?"
  const employeeChosen = change.employee_id !== undefined && (change.employee_id || null) !== (booking.employee_id || null);
  // "Ai chọn NV" (docs/booking-rules.md › "Who picked the therapist"): người gọi nói rõ thì theo đó (Hoàn tác trả ghi nhận cũ;
  // Chat nêu đúng tên người đang xếp); không thì đổi người = nhân viên chọn, còn lại giữ ghi nhận cũ
  const employeePicked = change.employee_picked ?? (employeeChosen || !!booking.employee_picked);

  // Danh sách dịch vụ (#38): đọc thực đơn của các dịch vụ được chọn; dịch vụ lạ / danh sách rỗng → bước lên kế hoạch từ chối
  let catalog = [];
  let service;
  if (change.service_ids !== undefined) {
    const ids = Array.isArray(change.service_ids) ? [...new Set(change.service_ids.filter(id => typeof id === 'string'))] : [];
    if (ids.length) {
      const { data: rows, error: catErr } = await supabase.from('services').select('id, name, duration_minutes, price').in('id', ids);
      if (catErr) throw catErr;
      catalog = rows || [];
    }
    service = catalog[0] || {};
  } else {
    const { data: svc, error: svcErr } = await supabase.from('services').select('id, duration_minutes, price').eq('id', serviceId).single();
    if (svcErr || !svc) return fail(404, 'Service not found');
    service = svc;
  }

  const { data: branch, error: brErr } = await supabase.from('branches').select('id').eq('id', branchId).single();
  if (brErr || !branch) return fail(404, 'Branch not found');

  if (employeeChosen && employeeId) {
    const { data: emp, error: empErr } = await supabase.from('employees').select('id, branch_id, is_active').eq('id', employeeId).single();
    if (empErr || !emp) return fail(404, 'Employee not found');
    if (!emp.is_active) return fail(409, 'Employee is inactive');
    if (emp.branch_id !== branchId) return fail(409, 'Nhân viên được chọn không làm ở chi nhánh này. Hãy chọn nhân viên khác hoặc để trống để tự xếp.');
  }

  // Khách cùng nhóm (kể cả đã hủy — bước lên kế hoạch tự bỏ qua)
  let group = [];
  if (booking.group_booking_id) {
    const { data: members, error: grpErr } = await supabase.from('bookings').select(`*, ${LIST_FOR_CHANGE}`)
      .eq('group_booking_id', booking.group_booking_id).neq('id', booking.id);
    if (grpErr) throw grpErr;
    group = members || [];
  }

  // Hồ sơ khách đặt hiện tại — để biết lần sửa hồ sơ có đổi tên / SĐT… không
  let customer = null;
  const customerId = pick(change, booking, 'customer_id');
  const newName = change.temporary_name && (change.temporary_name !== booking.temporary_name || customerId !== booking.customer_id);
  if ((change.customer_update || newName) && customerId) {
    const { data: cust, error: custLoadErr } = await supabase
      .from('customers').select('id, name, phone, email, habits').eq('id', customerId).single();
    if (custLoadErr || !cust) return fail(404, 'Customer not found');
    // Màn máy tính bản cũ (tab còn mở) gắn khách khác mà gửi kèm SĐT / email / thói quen của khách trước: bỏ, chỉ giữ tên
    if (wholeProfile && change.customer_update && customerId !== booking.customer_id) {
      change = { ...change, customer_update: { name: change.customer_update.name } };
    }
    // Điện thoại chỉ gửi tên: ô nào của hồ sơ không gửi thì giữ bản đang lưu, không phải bản lúc mở màn
    const sent = Object.fromEntries(Object.entries(change.customer_update || {}).filter(([, v]) => v !== undefined));
    const { id: _id, name: _name, ...saved } = cust;
    if (change.customer_update) change = { ...change, customer_update: { ...saved, ...sent } };
    customer = cust;
  }

  const seenMain = entryOf(base, booking.id);
  if (seenMain) {
    if (seenMain.status !== undefined && seenMain.status !== booking.status) return changedElsewhere(booking.status);
    const again = savedAlready({ booking, group, base, service, catalog, change, scope, customer });
    if (again) {
      const { data: rows, error: againErr } = await supabase.from('bookings').select(UPDATED_SELECT).in('id', again.map(r => r.now.id));
      if (againErr) throw againErr;
      const now = (rows || []).map(withServiceList);
      return {
        ok: true, already: true, booking: now.find(b => b.id === booking.id), before: again[0].seenRow,
        groupUpdatedIds: again.slice(1).map(r => r.now.id), groupBookings: now.filter(b => b.id !== booking.id), snapshot: []
      };
    }
  }

  const plan = planChange({ booking, service, catalog, change, scope, group, customer });
  if (plan.scopeRequired) return { ok: false, code: 'SCOPE_REQUIRED', groupSize: plan.groupSize };
  if (plan.refused) return fail(400, plan.refused);

  // Mỗi lịch trong lệnh: trạng thái cũ (from) + phần đổi (set) → vị trí đích (eff)
  const rows = plan.targets.map(t => {
    const from = t.id === booking.id ? booking : group.find(g => g.id === t.id);
    return { ...t, from, eff: { ...from, ...t.set } };
  });
  const [target] = rows;
  const siblings = rows.slice(1);
  const placed = rows.filter(r => r.placementChanged);
  // Lần lưu này đè lên thứ người khác vừa đổi (kể cả khách vừa vào nhóm mà màn chưa thấy) → không ghi gì
  if (seenMain) {
    // Khách màn không thấy: đã thanh toán thì không bao giờ bị "Cả nhóm" đè; chưa thì chỉ chặn khi màn có thấy nhóm (khách vừa vào, cùng ngày, cùng chi nhánh)
    const joined = r => r.from.status === 'completed'
      || (base.length > 1 && r.from.booking_date === booking.booking_date && r.from.branch_id === booking.branch_id);
    const clash = rows.find(r => { const seenRow = entryOf(base, r.id); return seenRow ? overwrites({ from: r.from, set: r.set, seen: seenRow }) : joined(r); });
    if (clash) return changedElsewhere(clash.from.status === entryOf(base, clash.id)?.status ? undefined : clash.from.status);
  }
  const expect = seenMain ? rows.map(r => expectOf(r.from)) : undefined;
  // Vị trí không đổi nhưng người đang xếp vừa được xác nhận (Chat nêu tên) → chỉ ghi lại ghi nhận
  if (!target.placementChanged && booking.employee_id && employeePicked !== !!booking.employee_picked) {
    target.set.employee_picked = employeePicked;
  }
  // Booking engine xếp NV + giường theo 1 chi nhánh, 1 ngày → nhóm ở nhiều chi nhánh / ngày không đổi vị trí chung được
  if (placed.some(r => r.eff.branch_id !== target.eff.branch_id || r.eff.booking_date !== target.eff.booking_date)) {
    return fail(409, 'Nhóm đang ở nhiều chi nhánh / ngày, hãy đổi từng khách ("Chỉ khách này").');
  }

  // Đổi chi nhánh: NV đang xếp làm ở chi nhánh mới thì giữ (bận / ngoài ca → tự xếp người rảnh khác), không thì tự xếp
  let newBranchStaff = new Set();
  if (placed.some(r => r.eff.branch_id !== r.from.branch_id)) {
    const { data: staff, error: staffErr } = await supabase.from('employees').select('id')
      .eq('branch_id', target.eff.branch_id).eq('is_active', true);
    if (staffErr) throw staffErr;
    newBranchStaff = new Set((staff || []).map(e => e.id));
  }

  // Lệnh lưu tới trễ (mạng chậm, điện thoại đã bỏ cuộc và lưu bản khác) → so lại ngay trước khi ghi, đã khác thì không ghi gì
  // Cả nhóm: khách cùng ngày, cùng chi nhánh mà màn chưa thấy (vừa vào nhóm) cũng là đã khác
  const unseen = seen?.length && scope === 'group' && group.some(g => g.status !== 'cancelled'
    && g.booking_date === booking.booking_date && g.branch_id === booking.branch_id && !seen.some(v => v.id === g.id));
  if (unseen || (seen?.length && await fieldChanged(supabase, seen))) {
    return { ok: false, status: 409, code: 'FIELD_CHANGED', error: 'Phần này vừa được sửa ở nơi khác nên chưa lưu.' };
  }

  // Cập nhật hồ sơ khách trong CÙNG lệnh — làm trước (hay lỗi nhất, VD trùng SĐT);
  // ghi lịch lỗi / bị chặn vì trùng lịch thì ghi lại thông tin khách cũ.
  let customerRollback = null;
  const rollbackCustomer = async () => {
    if (!customerRollback) return;
    const { error: rbErr } = await supabase.from('customers').update(customerRollback.data).eq('id', customerRollback.id);
    if (rbErr) console.error('[bookingChange] Không hoàn lại được thông tin khách:', rbErr.message);
  };
  if (plan.customerUpdate) {
    const { error: custErr } = await supabase.from('customers').update(plan.customerUpdate.data).eq('id', plan.customerUpdate.id);
    if (custErr) return fail(400, `Không cập nhật được thông tin khách: ${custErr.message}`);
    customerRollback = {
      id: customer.id,
      data: { phone: customer.phone, email: customer.email, habits: customer.habits }
    };
  }

  // Đổi vị trí → qua booking engine: NV bận / ngoài ca / hết giường / không ai rảnh → BOOKING_CONFLICT để hỏi "Vẫn lưu?".
  // Giường cũ bận ở giờ mới → tự đổi sang giường trống khác; đổi chi nhánh → luôn lấy giường của chi nhánh mới.
  // Cả nhóm: mọi khách trong CÙNG 1 lệnh (cả khách chỉ đổi ghi chú / khách đặt) → vướng mắc báo chung, xác nhận 1 lần,
  // ghi trong 1 transaction, không lưu nửa vời.
  try {
    if (placed.length || siblings.length) {
      const items = placed.map(r => {
        const { eff, from } = r;
        const branchMoved = eff.branch_id !== from.branch_id;
        // Giờ nhận khách muộn nhất chỉ xét khi đặt giờ bắt đầu mới (đổi ngày / giờ / chi nhánh); chỉ đổi NV / kéo dài → không hỏi lại
        const startMoved = branchMoved || eff.booking_date !== from.booking_date || toMinutes(eff.start_time) !== toMinutes(from.start_time);
        // NV được chọn → giữ đúng người; đổi chi nhánh mà để trống NV → tự xếp người rảnh của chi nhánh mới
        const chosen = r.id === booking.id && employeeChosen && eff.employee_id;
        const kept = !(r.id === booking.id && employeeChosen) && newBranchStaff.has(from.employee_id) ? from.employee_id : null;
        const employee = !branchMoved || chosen
          ? { employeeId: eff.employee_id }
          : { employeeId: kept, fallbackAuto: true, autoEmployee: true };
        return {
          ref: r.id, start: eff.start_time, end: eff.end_time, ...employee,
          employeePicked: r.id === booking.id ? employeePicked : !!from.employee_picked, // tự xếp người khác → engine bỏ
          bedId: branchMoved ? null : from.bed_id, name: eff.temporary_name, skipStartLimit: !startMoved
        };
      });
      const result = await placeBookings(supabase, {
        source,
        branchId: target.eff.branch_id,
        date: target.eff.booking_date,
        items,
        excludeIds: items.map(it => it.ref),
        lockDates: [...new Set(rows.flatMap(r => [r.from.booking_date, r.eff.booking_date]))],
        override: typeof confirm === 'function' ? confirm : confirm === true,
        expect, expectSoft: true,
        // Lịch đổi vị trí → gắn NV + giường do engine xếp; lịch chỉ đổi ghi chú / khách đặt… → ghi đúng phần đổi
        build: (assignments) => {
          const byRef = new Map(assignments.map(a => [a.ref, a]));
          return {
            updates: rows.map(r => {
              const a = byRef.get(r.id);
              const row = guardUpdate(r.id, r.from, r.set);
              if (a) row.set = { ...row.set, employee_id: a.employee_id, employee_picked: a.employee_picked, bed_id: a.bed_id };
              return row;
            })
          };
        }
      });
      if (!result.ok) {
        await rollbackCustomer();
        if (result.stale) return changedElsewhere(staleStatus(result.stale, rows));
        if (result.refused) return { ok: false, status: 400, code: result.refused.code, error: result.refused.message };
        // Nhiều khách → ghi kèm tên khách để "Vẫn lưu?" nói rõ vướng mắc của ai
        const guestName = new Map(items.map(it => [it.ref, it.name]));
        const conflicts = siblings.length
          ? result.conflicts.map(c => ({ ...c, guest_name: guestName.get(c.ref) || null }))
          : result.conflicts;
        return { ok: false, code: 'BOOKING_CONFLICT', conflicts };
      }
    } else {
      // Vị trí KHÔNG đổi (NV / chi nhánh / ngày / giờ ghi lại đúng giá trị cũ) và chỉ 1 lịch → không cần khóa
      // + kiểm tra trùng; vẫn ghi qua booking_guard_write để danh sách dịch vụ đổi cùng service_id (1 transaction)
      const { data: written, error: upErr } = await guardWrite(supabase, { updates: [guardUpdate(booking.id, booking, target.set)], ...(expect && { expect }) });
      if (upErr) throw upErr;
      if (written?.stale) {
        await rollbackCustomer();
        return changedElsewhere(staleStatus(written.stale, rows));
      }
      if (!written?.ok) throw new Error('booking_guard_write không ghi được lịch');
    }
  } catch (writeErr) {
    await rollbackCustomer();
    throw writeErr;
  }

  const { data: updatedRow, error: selErr } = await supabase.from('bookings').select(UPDATED_SELECT).eq('id', booking.id).single();
  if (selErr) throw selErr;
  const updated = withServiceList(updatedRow);
  // Tham số thứ ba = lịch trước khi đổi: thông báo điện thoại cần để biết đã dời / hủy (lib/pushNews.js)
  broadcast('booking.updated', updated, booking);

  const groupUpdatedIds = siblings.map(s => s.id);
  let groupBookings = [];
  if (groupUpdatedIds.length) {
    const { data: moved, error: movedErr } = await supabase.from('bookings').select(UPDATED_SELECT).in('id', groupUpdatedIds);
    if (movedErr) throw movedErr;
    groupBookings = (moved || []).map(withServiceList);
    groupBookings.forEach(m => broadcast('booking.updated', m, siblings.find(s => s.id === m.id)?.from));
  }

  // snapshot = mọi dòng trong lệnh trước khi đổi — để AI hoàn tác
  return { ok: true, booking: updated, before: booking, groupUpdatedIds, groupBookings, snapshot: rows.map(r => r.from), customerChange: customerChange(plan.customerUpdate, customer) };
}

// Trạng thái mới của lịch vừa đổi ngay lúc ghi (cho câu báo); chỉ đổi giờ / NV… → undefined
const staleStatus = (stale, rows) => stale.find(s => s.status !== rows.find(r => r.id === s.id)?.from.status)?.status;

/**
 * Chính lần lưu này đã được ghi rồi (gửi lại vì không có trả lời)? Lập lại kế hoạch từ bản màn đang thấy rồi so với bản đang lưu.
 * @returns [{ now, seenRow, set }] (lịch đang sửa trước) hoặc null
 */
function savedAlready({ booking, group, base, service, catalog, change, scope, customer }) {
  const seenOf = b => asSeen(b, entryOf(base, b.id), catalog);
  const seenGroup = group.map(seenOf);
  const plan = planChange({ booking: seenOf(booking), group: seenGroup, service, catalog, change, scope, customer });
  if (!plan.targets || customerChange(plan.customerUpdate, customer)) return null;
  const nowOf = new Map([booking, ...group].map(b => [b.id, b]));
  const rows = plan.targets.map(t => ({ now: nowOf.get(t.id), seenRow: seenOf(nowOf.get(t.id)), set: t.set }));
  if (rows.some(r => (entryOf(base, r.now.id)?.status ?? r.now.status) !== r.now.status)) return null;
  // Đổi chi nhánh thì app có thể tự xếp NV → không so, trừ khi lần lưu này chọn hẳn một người khác
  const [{ set, seenRow }] = rows;
  const employee = change.employee_id !== undefined
    && (set.branch_id === seenRow.branch_id || (!!change.employee_id && change.employee_id !== seenRow.employee_id));
  return alreadySaved(rows, { employee }) ? rows : null;
}

// Có lịch nào trong seen đã khác lúc người dùng bắt đầu gõ không (lịch không còn cũng là khác).
// Tên: so tên đang hiện (tên riêng, không có thì tên hồ sơ). App bản cũ vừa đổi tên thì tưởng tên đó nằm trong hồ sơ.
async function fieldChanged(supabase, seen) {
  const { data, error } = await supabase.from('bookings')
    .select('id, notes, customer_id, temporary_name, customers(name)').in('id', seen.map(v => v.id));
  if (error) throw error;
  const byId = new Map((data || []).map(b => [b.id, b]));
  return seen.some(v => {
    const now = byId.get(v.id);
    if (!now) return true;
    const named = 'temporary_name' in v || 'customer_name' in v;
    if (named && (v.temporary_name || v.customer_name || null) !== (now.temporary_name || now.customers?.name || null)) return true;
    const values = { notes: now.notes, customer_id: now.customer_id };
    return Object.keys(values).some(k => v[k] !== undefined && (v[k] || null) !== (values[k] || null));
  });
}

// Phần hồ sơ khách mà lần lưu đã đổi (cho hoàn tác) → { id, before, after } | undefined
function customerChange(update, customer) {
  const keys = update ? Object.keys(update.data).filter(k => (update.data[k] || null) !== (customer[k] || null)) : [];
  const pickKeys = (from) => Object.fromEntries(keys.map(k => [k, from[k] || null]));
  return keys.length ? { id: update.id, before: pickKeys(customer), after: pickKeys(update.data) } : undefined;
}

/**
 * Hoàn tác phần hồ sơ khách. Ô nào của hồ sơ đã khác lúc vừa lưu → giữ nguyên hết.
 * @returns 'restored' | 'changed' (đã sửa sau đó / không còn / không ghi được) | undefined khi không có gì để trả
 */
async function restoreCustomer(supabase, change) {
  if (!change) return undefined;
  const { data: now, error } = await supabase.from('customers').select('id, name, phone, email, habits').eq('id', change.id).maybeSingle();
  if (error) throw error;
  if (!now || Object.keys(change.after).some(k => (now[k] || null) !== change.after[k])) return 'changed';
  const { error: writeErr } = await supabase.from('customers').update(change.before).eq('id', change.id);
  if (writeErr) console.error('[undo] Không trả lại được hồ sơ khách:', writeErr.message);
  return writeErr ? 'changed' : 'restored';
}

/**
 * Đổi trạng thái 1 lịch / cả nhóm (hủy = status cancelled, không xóa). Rời trạng thái hủy → lịch chiếm lại chỗ
 * ở đúng giờ + NV cũ, qua booking engine (tất cả hoặc không, 1 lần "Vẫn lưu?"). Hoàn thành → NV xuống cuối tour.
 *
 * @param opts.source  'staff' | 'ai'
 * @param opts.scope   'booking' | 'group' | undefined (lịch thuộc nhóm mà không gửi → SCOPE_REQUIRED)
 * @param opts.status  'pending' | 'confirmed' | 'completed' | 'cancelled'
 * @param opts.base    [{ id, status }] trạng thái như màn đang thấy; đã khác → BOOKING_CHANGED, không ghi gì. Đã ở đúng trạng thái muốn đổi → ok kèm already: true
 * @param opts.confirm true = đã bấm "Vẫn lưu" cho vướng mắc khi khôi phục; AI: hàm (conflicts) → true khi token xác nhận khớp
 * @returns { ok: true, booking, before, updatedIds, skippedIds, snapshot } | { ok: false, code: 'SCOPE_REQUIRED', groupSize }
 *        | { ok: false, code: 'BOOKING_CONFLICT', conflicts } | { ok: false, status, error }
 */
async function changeStatus(supabase, { source, bookingId, scope, status, base, confirm = false, broadcast = () => { } }) {
  if (scope !== undefined && scope !== 'booking' && scope !== 'group') throw new Error(`Scope không hợp lệ: ${scope}`);
  const fail = (code, error) => ({ ok: false, status: code, error });

  const { data: booking, error: bkErr } = await supabase.from('bookings').select('*').eq('id', bookingId).maybeSingle();
  if (bkErr) throw bkErr;
  if (!booking) return fail(404, 'Booking not found');
  // Giữ chỗ tạm thời của khách đang đặt online: job dọn giữ chỗ tự xóa khi hết hạn
  if (isHoldBooking(booking)) return fail(409, 'Đây là lịch giữ chỗ tạm thời của khách đang đặt online, không thể đổi trạng thái.');

  let group = [];
  if (booking.group_booking_id) {
    const { data: members, error: grpErr } = await supabase.from('bookings').select('*')
      .eq('group_booking_id', booking.group_booking_id).neq('id', booking.id);
    if (grpErr) throw grpErr;
    group = members || [];
  }

  const seenMain = entryOf(base, booking.id);
  if (seenMain && seenMain.status !== booking.status) {
    // Đã ở đúng trạng thái này rồi (gửi lại vì không có trả lời, hoặc máy khác vừa làm đúng việc đó). Lưu cả nhóm là tất cả hoặc không:
    // còn khách chưa đổi → không phải lần gửi trước của máy này
    const twins = scope === 'group' ? group.filter(g => g.status === status) : [];
    const left = scope === 'group' && planStatusChange({ booking: { ...booking, status: seenMain.status }, group, status, scope }).targets?.some(t => t.id !== booking.id);
    if (booking.status !== status || left) return changedElsewhere(booking.status);
    const { data: done, error: doneErr } = await supabase.from('bookings').select(UPDATED_SELECT).eq('id', booking.id).single();
    if (doneErr) throw doneErr;
    return { ok: true, already: true, booking: withServiceList(done), before: { ...booking, status: seenMain.status }, updatedIds: [booking.id, ...twins.map(g => g.id)], skippedIds: [], snapshot: [] };
  }

  const plan = planStatusChange({ booking, group, status, scope });
  if (plan.scopeRequired) return { ok: false, code: 'SCOPE_REQUIRED', groupSize: plan.groupSize };
  if (plan.refused) return fail(400, plan.refused);

  const rowOf = new Map([booking, ...group].map(b => [b.id, b]));
  const targets = plan.targets.map(t => ({ ...t, from: rowOf.get(t.id) }));
  const ids = targets.map(t => t.id);
  // Khách màn không thấy mà đã thanh toán → cũng là đã khác, không đổi trạng thái theo cả nhóm
  const clash = seenMain && targets.find(t => (entryOf(base, t.id)?.status ?? (t.from.status === 'completed' ? null : t.from.status)) !== t.from.status);
  if (clash) return changedElsewhere(clash.from.status);
  const expect = seenMain ? targets.map(t => expectOf(t.from)) : undefined;

  if (targets[0].placementChanged) {
    // Khôi phục: chiếm lại chỗ ở đúng giờ + NV cũ; giường cũ bận → tự đổi giường khác.
    // Booking engine xếp theo 1 chi nhánh + 1 ngày → nhóm đã tách ra nhiều ngày / chi nhánh thì khôi phục từng khách.
    if (new Set(targets.map(t => `${t.from.branch_id}|${t.from.booking_date}`)).size > 1) {
      return fail(409, 'Các khách trong nhóm đang ở nhiều ngày / chi nhánh, hãy khôi phục từng khách ("Chỉ khách này").');
    }
    const items = targets.map(t => ({
      ref: t.id, start: t.from.start_time, end: t.from.end_time, employeeId: t.from.employee_id,
      bedId: t.from.bed_id, name: t.from.temporary_name, skipStartLimit: true
    }));
    const result = await placeBookings(supabase, {
      source,
      branchId: booking.branch_id,
      date: booking.booking_date,
      items,
      excludeIds: ids,
      override: typeof confirm === 'function' ? confirm : confirm === true,
      expect, expectSoft: true,
      build: (assignments) => ({ updates: assignments.map(a => ({ id: a.ref, set: { status, bed_id: a.bed_id } })) })
    });
    if (!result.ok) {
      if (result.stale) return changedElsewhere(staleStatus(result.stale, targets));
      if (result.refused) return { ok: false, status: 400, code: result.refused.code, error: result.refused.message };
      const guestName = new Map(items.map(it => [it.ref, it.name]));
      const conflicts = targets.length > 1
        ? result.conflicts.map(c => ({ ...c, guest_name: guestName.get(c.ref) || null }))
        : result.conflicts;
      return { ok: false, code: 'BOOKING_CONFLICT', conflicts };
    }
  } else if (expect) {
    // Chỉ đổi trạng thái, nhưng ghi qua booking_guard_write để so lại trạng thái trong cùng transaction: máy khác vừa thanh toán / hủy thì không đè
    const { data: written, error: upErr } = await guardWrite(supabase, { updates: ids.map(id => ({ id, set: { status } })), expect: expect.map(({ id, statuses }) => ({ id, statuses })) });
    if (upErr) throw upErr;
    if (written?.stale) return changedElsewhere(staleStatus(written.stale, targets));
    if (!written?.ok) throw new Error('booking_guard_write không ghi được trạng thái');
  } else {
    // Ngoại lệ có chủ ý với "mọi vị trí qua booking engine": chỉ ghi status, vị trí không đổi
    // (hủy thì giải phóng chỗ — booking engine và lịch trống đã bỏ qua lịch cancelled)
    const { error: upErr } = await supabase.from('bookings').update({ status }).in('id', ids);
    if (upErr) throw upErr;
  }

  // Hoàn thành → NV xuống cuối thứ tự tour của chi nhánh (mỗi khách 1 lần)
  if (status === 'completed') {
    for (const t of targets) {
      if (t.from.employee_id && t.from.branch_id) await rotateTour(supabase, t.from.branch_id, t.from.employee_id);
    }
  }

  const { data: rawRows, error: selErr } = await supabase.from('bookings').select(UPDATED_SELECT).in('id', ids);
  if (selErr) throw selErr;
  const rows = (rawRows || []).map(withServiceList);
  rows.forEach(r => broadcast('booking.updated', r, targets.find(t => t.id === r.id)?.from));

  return {
    ok: true,
    // Hủy cả nhóm bỏ qua chính khách đã đến → trả về khách đầu tiên được đổi
    booking: (rows || []).find(r => r.id === booking.id) || (rows || [])[0],
    before: booking,
    updatedIds: ids,
    skippedIds: plan.skippedIds || [],
    snapshot: targets.map(t => t.from) // các dòng trước khi đổi — để AI hoàn tác
  };
}

/**
 * Hoàn tác thao tác AI: đưa các lịch về đúng snapshot, không hỏi "Vẫn lưu?" (docs/booking-rules.md › "Booking rules": Undo).
 * Mọi dòng ghi qua booking engine (khóa theo ngày, 1 lệnh cho mỗi chi nhánh + ngày đích): NV cũ giữ đúng người
 * dù đã có lịch khác; giường cũ đã có người → lấy giường trống khác, không chồng giường.
 * Người gọi đã lọc lịch bị sửa sau thao tác của AI (dấu vân tay — lib/undoToken.js).
 *
 * @param opts.rows  [{ current, snapshot }] — dòng hiện tại + dòng trước thao tác của AI
 * @returns { restoredIds, failedIds, clashes } — clashes: lịch về giờ cũ nhưng NV đã có khách khác lúc đó, để báo cho người bấm
 */
async function restoreBookings(supabase, { rows, broadcast = () => { } }) {
  if (!rows.length) return { restoredIds: [], failedIds: [], clashes: [] };
  const plan = planRestore(rows);
  const setOf = new Map(plan.targets.map(t => [t.id, t.set]));
  const servicesOf = new Map(plan.targets.filter(t => t.services).map(t => [t.id, t.services]));
  const effOf = new Map(rows.map(({ current }) => [current.id, { ...current, ...setOf.get(current.id) }]));
  const lockDates = [...new Set(rows.flatMap(({ current }) => [current.booking_date, effOf.get(current.id).booking_date]))];

  // Lịch không chiếm lại chỗ (ghi chú, dịch vụ, về trạng thái hủy…) ghi cùng lệnh đầu tiên
  const placedIds = new Set(plan.batches.flatMap(b => b.items.map(it => it.ref)));
  const others = plan.targets.filter(t => !placedIds.has(t.id) && (Object.keys(t.set).length || t.services)).map(t => t.id);
  const [first] = rows;
  const batches = plan.batches.length || !others.length
    ? plan.batches
    : [{ branchId: effOf.get(first.current.id).branch_id, date: effOf.get(first.current.id).booking_date, items: [] }];

  const restoredIds = plan.targets.filter(t => !placedIds.has(t.id) && !others.includes(t.id)).map(t => t.id);
  const failedIds = [];
  const clashes = [];
  for (const [i, batch] of batches.entries()) {
    const ids = [...batch.items.map(it => it.ref), ...(i === 0 ? others : [])];
    const result = await placeBookings(supabase, {
      source: 'staff',
      branchId: batch.branchId,
      date: batch.date,
      items: batch.items,
      excludeIds: plan.excludeIds,
      lockDates,
      override: true, // hoàn tác không bao giờ hỏi "Vẫn lưu?"
      build: (assignments) => {
        const byRef = new Map(assignments.map(a => [a.ref, a]));
        return {
          updates: ids.map(id => {
            const a = byRef.get(id);
            const set = a ? { ...setOf.get(id), employee_id: a.employee_id, bed_id: a.bed_id } : setOf.get(id);
            return servicesOf.has(id) ? { id, set, services: servicesOf.get(id) } : { id, set };
          })
        };
      }
    });
    (result.ok ? restoredIds : failedIds).push(...ids);
    clashes.push(...(result.accepted || []).filter(c => c.type === 'employee_busy').map(c => ({
      booking_id: c.ref, employee_name: c.employee_name, customer_name: c.customer_name, start_time: c.start_time, end_time: c.end_time
    })));
  }

  if (restoredIds.length) {
    const { data: restored, error } = await supabase.from('bookings').select(UPDATED_SELECT).in('id', restoredIds);
    if (error) throw error;
    (restored || []).forEach(r => broadcast('booking.updated', withServiceList(r), rows.find(({ current }) => current.id === r.id)?.current));
  }
  return { restoredIds, failedIds, clashes };
}

/**
 * Dồn lịch trong ngày của 1 NV (nghỉ đột xuất / chuyển chi nhánh) sang NV khác — xem planReassign.
 * Mỗi lịch xếp riêng qua booking engine (không bao giờ thành lịch chồng nhau); không ai nhận → giữ nguyên, báo lại.
 * @returns { moved: [{ booking_id, new_employee_id }], unassignedIds }
 */
async function reassignEmployee(supabase, { source, fromEmployeeId, toEmployeeId, date, broadcast = () => { } }) {
  const { data: bookings, error } = await supabase.from('bookings').select('*')
    .eq('booking_date', date).eq('employee_id', fromEmployeeId).neq('status', 'cancelled')
    .order('start_time', { ascending: true });
  if (error) throw error;

  const moved = [];
  const unassignedIds = [];
  for (const { branchId, date: day, ...item } of planReassign({ bookings: bookings || [], fromEmployeeId, toEmployeeId })) {
    const result = await placeBookings(supabase, {
      source,
      branchId,
      date: day,
      items: [{ ...item, employeePicked: !!toEmployeeId }], // người nhận được nêu tên = nhân viên chọn
      excludeIds: [item.ref],
      build: (assignments) => ({
        updates: assignments.map(a => ({ id: a.ref, set: { employee_id: a.employee_id, employee_picked: a.employee_picked, bed_id: a.bed_id } }))
      })
    });
    if (!result.ok) {
      unassignedIds.push(item.ref);
      continue;
    }
    const { data: updated, error: selErr } = await supabase.from('bookings').select(UPDATED_SELECT).eq('id', item.ref).single();
    if (selErr) throw selErr;
    broadcast('booking.updated', withServiceList(updated));
    moved.push({ booking_id: item.ref, new_employee_id: result.assignments[0].employee_id });
  }
  return { moved, unassignedIds };
}

async function rotateTour(supabase, branchId, employeeId) {
  const tourKey = `tour_order_${branchId}`;
  const { data: settingData } = await supabase.from('settings').select('value').eq('key', tourKey).maybeSingle();
  if (!settingData || !Array.isArray(settingData.value)) return;
  const tour = settingData.value.filter(id => id !== employeeId);
  if (tour.length === settingData.value.length) return;
  tour.push(employeeId);
  await supabase.from('settings').upsert({ key: tourKey, value: tour }, { onConflict: 'key' });
}

/**
 * Tách khỏi nhóm (thuần) — docs/booking-rules.md › "Group rules": Tách khỏi nhóm (owner 30/11).
 * Chỉ đổi liên kết nhóm + số khách; khách giữ tên, khách đặt, dịch vụ, giờ, NV, giường, trạng thái (không xếp lại chỗ).
 * Nhóm còn lại có ≤ 1 khách chưa hủy → nhóm kết thúc, mọi lịch còn lại thành lịch thường.
 * @returns {{ targets: { id, set }[], dissolved: boolean } | { refused: string }}
 */
function planLeaveGroup({ booking, group = [] }) {
  if (!booking?.group_booking_id) return { refused: 'Lịch này không thuộc nhóm nào.' };
  const rest = group.filter(g => g.id !== booking.id);
  const dissolved = rest.filter(g => g.status !== 'cancelled').length <= 1;
  return {
    dissolved,
    targets: [
      { id: booking.id, set: { group_booking_id: null, num_guests: 1 } },
      ...rest.map(g => ({ id: g.id, set: dissolved ? { group_booking_id: null, num_guests: 1 } : { num_guests: rest.length } }))
    ]
  };
}

/**
 * Tách 1 khách khỏi nhóm, ghi cả nhóm trong 1 giao dịch (booking_guard_write, không xếp lại chỗ).
 * @returns { ok: true, booking, dissolved, updatedIds, snapshot } | { ok: false, status, error }
 *   snapshot = các dòng trước khi tách — để "Hoàn tác" (POST /bookings/undo) đưa về nhóm cũ
 */
async function leaveGroup(supabase, { bookingId, broadcast = () => { } }) {
  const fail = (code, error) => ({ ok: false, status: code, error });
  const { data: booking, error: bkErr } = await supabase.from('bookings').select('*').eq('id', bookingId).maybeSingle();
  if (bkErr) throw bkErr;
  if (!booking) return fail(404, 'Booking not found');
  if (isHoldBooking(booking)) return fail(409, 'Đây là lịch giữ chỗ tạm thời của khách đang đặt online, không thể tách khỏi nhóm.');

  let group = [];
  if (booking.group_booking_id) {
    const { data: members, error: grpErr } = await supabase.from('bookings').select('*')
      .eq('group_booking_id', booking.group_booking_id).neq('id', booking.id);
    if (grpErr) throw grpErr;
    group = members || [];
  }
  const plan = planLeaveGroup({ booking, group });
  if (plan.refused) return fail(400, plan.refused);

  const ids = plan.targets.map(t => t.id);
  const { data: before, error: snapErr } = await supabase.from('bookings')
    .select('*, booking_services(position, service_id, price, duration_minutes)').in('id', ids);
  if (snapErr) throw snapErr;

  const result = await placeBookings(supabase, {
    source: 'staff',
    branchId: booking.branch_id,
    date: booking.booking_date,
    items: [],
    lockDates: [...new Set([booking, ...group].map(b => b.booking_date))],
    build: () => ({ updates: plan.targets.map(t => ({ id: t.id, set: t.set })) })
  });
  if (!result.ok) return fail(409, 'Không tách được khỏi nhóm, hãy thử lại.');

  const { data: rows, error } = await supabase.from('bookings').select(UPDATED_SELECT).in('id', ids);
  if (error) throw error;
  const updated = (rows || []).map(withServiceList);
  updated.forEach(r => broadcast('booking.updated', r));
  return {
    ok: true,
    booking: updated.find(r => r.id === booking.id),
    dissolved: plan.dissolved,
    updatedIds: ids,
    snapshot: before || []
  };
}

/**
 * Danh sách dịch vụ cho lịch MỚI (#40, nhân viên tạo / AI tạo): theo thứ tự đã chọn, bỏ "Giữ chỗ" khi có dịch vụ thật.
 * @returns {{ rows, duration, price } | { refused }} duration + price = tổng các dòng
 */
function planNewServices(serviceIds, catalog = []) {
  const plan = planServiceList({}, serviceIds, catalog);
  if (plan.refused) return plan;
  return {
    rows: plan.rows,
    duration: plan.rows.reduce((sum, r) => sum + r.duration_minutes, 0),
    price: totalPrice(plan.rows)
  };
}

module.exports = { planServiceList, isPlaceholderId, planNewServices, planLeaveGroup, leaveGroup, guardUpdate, planChange, staffChange, WAITING, planCheckIn, planStatusChange, planRestore, planReassign, changeBooking, changeStatus, restoreBookings, restoreCustomer, placementSent, reassignEmployee, writeSet, RESTORE_FIELDS };
