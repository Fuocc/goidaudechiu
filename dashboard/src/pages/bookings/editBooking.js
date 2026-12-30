import { guestRow } from '../home/quickSheet.js';

// Logic thuần cho màn "Chỉnh lịch" trên điện thoại (Figma Edit Booking, section 58731:840).
// Không dùng React: màn hình chỉ gọi các hàm này. Backend vẫn là nơi quyết định khi lưu.

// Trạng thái hiển thị: pending / confirmed đều là "Đã đặt"
export function screenStatus(status) {
  if (status === 'arrived' || status === 'completed' || status === 'cancelled') return status;
  return 'booked';
}

// Thứ tự và màu theo khay "Chọn trạng thái cho lịch hẹn này"
export const STATUS_OPTIONS = [
  { key: 'cancelled', label: 'Đã hủy', dot: '#e76665' },
  { key: 'booked', label: 'Đã đặt', dot: '#7197f6' },
  { key: 'arrived', label: 'Đã tới', dot: '#25836b' },
  { key: 'completed', label: 'Đã hoàn thành', dot: '#7e2583' }
];
export const statusMeta = (key) => STATUS_OPTIONS.find(o => o.key === key) || STATUS_OPTIONS[1];

// Đổi trạng thái gọi API nào. "Đã tới" chỉ đặt qua check-in (giờ bắt đầu = bây giờ),
// nên không dùng để quay lại "Đã tới" từ "Đã hoàn thành" / "Đã hủy".
export function statusChange(from, to) {
  if (from === to) return { kind: 'none' };
  if (to === 'cancelled') return { kind: 'cancel' };
  if (to === 'booked') return { kind: 'status', status: 'confirmed' };
  if (to === 'completed') return { kind: 'status', status: 'completed' };
  if (to === 'arrived') return from === 'booked' ? { kind: 'check_in' } : { kind: 'blocked' };
  return { kind: 'blocked' };
}

// "248,000đ" như Figma
export const vnd = (n) => `${Math.round(Number(n) || 0).toLocaleString('en-US')}đ`;

// Nút dưới cùng. Đã tới → "Thanh toán": đánh dấu hoàn thành, chưa ghi cách thanh toán.
export function primaryAction(status, total) {
  if (status === 'cancelled') return { label: 'Khôi phục lịch hẹn', to: 'booked', disabled: false };
  if (status === 'arrived') return { label: `Thanh toán ${vnd(total)}`, to: 'completed', disabled: false };
  if (status === 'completed') return { label: `Đã thanh toán ${vnd(total)}`, to: null, disabled: true };
  return { label: 'Khách đã tới', to: 'arrived', disabled: false };
}

const toMin = (t) => { const [h, m] = String(t).split(':').map(Number); return h * 60 + (m || 0); };
const parts12 = (t) => {
  const min = toMin(t);
  const h = Math.floor(min / 60) % 24;
  return { text: `${((h + 11) % 12) + 1}:${String(min % 60).padStart(2, '0')}`, ap: h < 12 ? 'AM' : 'PM' };
};

// "15:20" → "3:20 PM"
export const hm12 = (t) => { const p = parts12(t); return `${p.text} ${p.ap}`; };

// "20:00"–"21:00" → "8:00 – 9:00 PM"; khác buổi thì ghi cả hai
export function range12(a, b) {
  const x = parts12(a); const y = parts12(b);
  return x.ap === y.ap ? `${x.text} – ${y.text} ${y.ap}` : `${x.text} ${x.ap} – ${y.text} ${y.ap}`;
}

const WEEKDAY = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];

// "Thứ 5, 25 tháng 10, 3:20 PM"
export function dateLabel(dateStr, start) {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.split('-').map(Number);
  const wd = WEEKDAY[new Date(y, m - 1, d).getDay()];
  return `${wd}, ${d} tháng ${m}${start ? `, ${hm12(start)}` : ''}`;
}

// Khách đặt của nhóm, một quy tắc cho mọi màn (thứ tự khách ở groupView.js): tên nhiều khách cùng mang, rồi tới người có hồ sơ,
// rồi người mang đúng tên hồ sơ; vẫn bằng nhau thì theo thứ tự members (#61)
export function groupContact(members = []) {
  const ownName = b => b.temporary_name || b.customers?.name || '';
  const sharing = b => members.filter(m => ownName(m) === ownName(b)).length;
  const hasProfile = b => (b.customer_id || b.customers ? 1 : 0);
  const plain = b => (hasProfile(b) && !b.temporary_name ? 1 : 0);
  return [...members].sort((a, b) => sharing(b) - sharing(a) || hasProfile(b) - hasProfile(a) || plain(b) - plain(a))[0];
}
export const contactName = (members = []) => {
  const c = groupContact(members);
  return c?.temporary_name || c?.customers?.name || '';
};

// Dòng dưới tên khách: nhóm → "Nhóm của {người đặt} (n người)"; không có hồ sơ → "Khách lạ"; có hồ sơ → tên và SĐT như ở "Lịch mới" (chủ 27/12)
export function guestLine(booking, members = []) {
  if (members.length > 1) {
    const contact = contactName(members) || booking?.temporary_name || booking?.customers?.name || '';
    return `Nhóm của ${contact} (${members.length} người)`;
  }
  return booking?.customers ? guestRow({ customer: booking.customers }).join(' · ') : 'Khách lạ';
}

const empOf = (b) => b.employee_id || b.employees?.id || null;

// Nhân viên rảnh trong khung giờ của lịch (chỉ nhân viên có ca hôm đó).
// Rảnh: không có lịch nào tới hết ca → "Rảnh cả buổi", có → "Rảnh đến {giờ lịch kế}".
// Bận: "Rảnh sau {giờ xong lịch / giờ vào ca}", hoặc "Hết ca lúc {giờ}" nếu không còn kịp trong ca.
// Bấm giờ có chấm vàng (Figma S5 → D6): khay "… đã có lịch lúc này" / "… vào ca lúc …" để đổi sang người rảnh.
// rows = staffAvailability lúc giờ mới (khay chỉ hiện người rảnh, trừ người đang bận).
export function busyStaffSheet({ employees = [], schedules = [], bookings = [], bookingId, employeeId, start, end }) {
  const emp = employees.find(e => e.id === employeeId);
  const name = emp?.name || 'Nhân viên';
  const s = toMin(start); const e = toMin(end);
  const base = { variant: 'staff_busy', busyEmployee: name, busyEmployeeId: employeeId, canPickStaff: true,
    rows: staffAvailability({ employees, schedules, bookings, bookingId, start, end }) };
  const clash = bookings.find(b => b.id !== bookingId && b.status !== 'cancelled' && empOf(b) === employeeId
    && toMin(b.start_time) < e && s < toMin(b.end_time));
  if (clash) {
    const who = clash.temporary_name || clash.customers?.name || 'Khách';
    return { ...base, title: `${name} đã có lịch lúc này`, subtitle: `${who} · ${range12(clash.start_time, clash.end_time)}` };
  }
  const sc = schedules.find(x => x.employee_id === employeeId && !x.is_day_off && x.start_time && x.end_time);
  if (!sc) return { ...base, title: `${name} không có ca hôm nay`, subtitle: '' };
  const late = e > toMin(sc.end_time);
  return { ...base, title: `${name} ${late ? 'hết' : 'vào'} ca lúc ${hm12(late ? sc.end_time : sc.start_time)}`, subtitle: range12(sc.start_time, sc.end_time) };
}

// Màn "Chọn nhân viên" (Figma S2): người rảnh không ghi gì; người bận ghi "Bận tới …"; hết ca giữ chữ cũ
export function staffPickerRows(rows) {
  return rows.map(r => ({ id: r.id, name: r.name, free: r.free, info: r.free ? '' : (r.busyUntil ? `Bận tới ${r.busyUntil}` : r.label) }));
}

// Màu ô chữ cái nhân viên: 4 tông trong Figma S1/S2 (nền, chữ), cố định theo mã nhân viên
const STAFF_TONES = [
  { bg: '#FCF3E9', fg: '#E6A02A' }, { bg: '#E7EFE6', fg: '#25836B' },
  { bg: '#EFE6EF', fg: '#7E2583' }, { bg: '#EFE9E6', fg: '#834025' }
];
export function staffTone(key) {
  let h = 0;
  for (const ch of String(key ?? '')) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return STAFF_TONES[h % STAFF_TONES.length];
}

export function staffAvailability({ employees = [], schedules = [], bookings = [], bookingId, start, end }) {
  const s = toMin(start); const e = toMin(end);
  const rows = [];
  employees.forEach((emp, order) => {
    const shifts = schedules
      .filter(sc => sc.employee_id === emp.id && !sc.is_day_off && sc.start_time && sc.end_time)
      .map(sc => ({ from: toMin(sc.start_time), to: toMin(sc.end_time) }));
    if (!shifts.length) return;
    const shift = shifts.find(x => x.from <= s && s < x.to) || shifts.find(x => x.from > s) || shifts[shifts.length - 1];
    const mine = bookings
      .filter(b => b.id !== bookingId && empOf(b) === emp.id && b.status !== 'cancelled')
      .map(b => ({ from: toMin(b.start_time), to: toMin(b.end_time) }))
      .sort((a, b) => a.from - b.from);
    const clashes = mine.filter(b => b.from < e && s < b.to);
    const inShift = shift.from <= s && e <= shift.to;
    if (!clashes.length && inShift) {
      const next = mine.find(b => b.from >= e && b.from < shift.to);
      rows.push({ id: emp.id, name: emp.name, free: true, rank: next ? 1 : 0, at: next ? -next.from : 0, order,
        label: next ? `Rảnh đến ${hm12(`${Math.floor(next.from / 60)}:${next.from % 60}`)}` : 'Rảnh cả buổi' });
      return;
    }
    const after = Math.max(shift.from, s, ...clashes.map(c => c.to));
    const fits = after + (e - s) <= shift.to;
    const at = `${Math.floor(after / 60)}:${after % 60}`;
    const endAt = `${Math.floor(shift.to / 60)}:${shift.to % 60}`;
    rows.push({ id: emp.id, name: emp.name, free: false, rank: fits ? 2 : 3, at: after, order,
      busyUntil: fits ? hm12(at) : '', label: fits ? `Rảnh sau ${hm12(at)}` : `Hết ca lúc ${hm12(endAt)}` });
  });
  return rows
    .sort((a, b) => a.rank - b.rank || a.at - b.at || a.order - b.order)
    .map(({ id, name, free, label, busyUntil = '' }) => ({ id, name, free, label, busyUntil }));
}

// Một dòng vướng mắc: phần chữ xám (lead) + phần đậm (value)
function conflictLine(c, { start, end }) {
  switch (c.type) {
    case 'employee_busy':
      return { lead: `${c.employee_name} đã có lịch`, value: `${c.customer_name} · ${range12(c.start_time, c.end_time)}` };
    case 'off_shift':
      if (!c.shift_start || !c.shift_end) return { lead: `${c.employee_name} không có ca hôm nay`, value: '' };
      if (end && toMin(end) > toMin(c.shift_end)) {
        return { lead: `${c.employee_name} hết ca lúc ${hm12(c.shift_end)}:`, value: range12(c.shift_start, c.shift_end) };
      }
      return { lead: `${c.employee_name} vào ca lúc ${hm12(c.shift_start)}:`, value: range12(c.shift_start, c.shift_end) };
    case 'no_bed': return { lead: 'Hết giường trống lúc', value: start ? hm12(start) : '' };
    case 'no_employee': return { lead: 'Không có nhân viên trống', value: '' };
    case 'after_last_booking': return { lead: 'Sau giờ nhận khách cuối lúc', value: hm12(c.last_booking_time) };
    case 'late_check_in':
      return { lead: `Trễ quá ${c.grace} phút sau giờ nhận khách cuối`, value: hm12(c.last_booking_time) };
    default: return { lead: c.message || 'Có vướng mắc', value: '' };
  }
}

const uniqueLines = (lines) => {
  const seen = new Set();
  return lines.filter(l => { const k = `${l.lead}|${l.value}`; if (seen.has(k)) return false; seen.add(k); return true; });
};

// Khay vướng mắc khi lưu (409 BOOKING_CONFLICT), theo các khay trong Figma:
// staff_busy: một nhân viên đã có lịch → chọn nhân viên trống; no_staff: không còn ai trống;
// group: vướng mắc của cả nhóm, chia theo khách; issues: còn lại, liệt kê từng vấn đề.
export function conflictSheet(conflicts = [], { name = '', start, end } = {}) {
  const ctx = { start, end };
  if (conflicts.some(c => c.guest_name)) {
    const groups = [];
    conflicts.forEach(c => {
      const guest = c.guest_name || name;
      let g = groups.find(x => x.guest === guest);
      if (!g) { g = { guest, lines: [] }; groups.push(g); }
      g.lines.push(conflictLine(c, ctx));
    });
    groups.forEach(g => { g.lines = uniqueLines(g.lines); });
    const n = groups.reduce((a, g) => a + g.lines.length, 0);
    return { variant: 'group', title: `Lịch của nhóm ${name} có ${n} vấn đề`, groups };
  }
  const busy = conflicts.filter(c => c.type === 'employee_busy');
  if (busy.length && busy.length === conflicts.length && new Set(busy.map(c => c.employee_name)).size === 1) {
    const c = busy[0];
    return {
      variant: 'staff_busy', title: `${c.employee_name} đã có lịch lúc này`, busyEmployee: c.employee_name,
      busyEmployeeId: c.employee_id, subtitle: `${c.customer_name} · ${range12(c.start_time, c.end_time)}`
    };
  }
  if (conflicts.length && conflicts.every(c => c.type === 'no_employee')) {
    return { variant: 'no_staff', title: 'Không có nhân viên trống' };
  }
  const lines = uniqueLines(conflicts.map(c => conflictLine(c, ctx)));
  return { variant: 'issues', title: `Lịch của ${name} có ${lines.length} vấn đề`, lines };
}

// Các dòng trong khay "Lưu thay đổi trước khi thoát?". serviceLines = changeLines(...) của phần Dịch vụ.
export function editChangeLines(before, after, { serviceLines = [], employeeName = () => '', dateText = dateLabel } = {}) {
  const lines = [];
  const hhmm = t => String(t || '').slice(0, 5);
  if (before.booking_date !== after.booking_date) {
    lines.push({ lead: 'Đổi ngày sang', value: dateText(after.booking_date) });
  }
  if (hhmm(before.start_time) !== hhmm(after.start_time) && after.start_time) {
    lines.push({ lead: `Đổi ${hm12(before.start_time)} sang`, value: hm12(after.start_time) });
  }
  if ((before.employee_id || '') !== (after.employee_id || '')) {
    lines.push({ lead: 'Đổi nhân viên sang', value: after.employee_id ? (employeeName(after.employee_id) || '') : 'Nhân viên trống' });
  }
  if ((before.notes || '') !== (after.notes || '')) lines.push({ lead: 'Sửa ghi chú', value: '' });
  serviceLines.forEach(l => {
    const i = l.text.indexOf(': ');
    lines.push(i < 0 ? { lead: l.text, value: '' } : { lead: l.text.slice(0, i + 1), value: l.text.slice(i + 2) });
  });
  return lines;
}

// Gọi API, gặp 409 thì hỏi bằng khay rồi gửi lại:
// SCOPE_REQUIRED → ask.scope(group_size) trả 'group' / 'booking' / null;
// BOOKING_CONFLICT → ask.conflict(conflicts, payload) trả null (không lưu), { employee_id } (lưu với NV khác)
// hoặc { allow: true } (vẫn lưu), có thể kèm employee_id (VD "Vẫn lưu, chọn nhân viên sau"). Trả kết quả đã lưu, hoặc null nếu người dùng chọn không lưu.
export async function runWithPrompts(call, initial, ask) {
  let p = { ...initial };
  for (let i = 0; i < 6; i++) {
    try {
      return await call(p);
    } catch (err) {
      const code = err?.status === 409 ? err.data?.code : null;
      if (code === 'SCOPE_REQUIRED' && !p.scope) {
        const scope = await ask.scope(err.data.group_size);
        if (!scope) return null;
        p = { ...p, scope };
      } else if (code === 'BOOKING_CONFLICT' && !p.allow_conflict) {
        const r = await ask.conflict(err.data.conflicts || [], p);
        if (!r) return null;
        // Đổi nhân viên → thử lại (backend kiểm tra lại); "Vẫn lưu" hoặc không đổi gì → lưu dù vướng
        const next = { ...p };
        if (r.employee_id !== undefined && r.employee_id !== p.employee_id) next.employee_id = r.employee_id;
        if (r.allow || next.employee_id === p.employee_id) next.allow_conflict = true;
        p = next;
      } else {
        throw err;
      }
    }
  }
  return null;
}
