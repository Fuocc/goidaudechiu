/**
 * Thông báo đẩy lên điện thoại nhân viên: lịch mới, đã hủy, đã dời (chủ 30/12) — docs/booking-rules.md › "Phone notifications".
 * Mỗi thay đổi được ghi nhận bằng note(); lịch (hoặc nhóm) yên 8 giây thì đọc lại từ database, so với điều nhân viên biết lần cuối rồi mới gửi.
 * Nhờ vậy hoàn tác kịp thì không gửi gì, đổi vài lần liền chỉ gửi một thông báo.
 */
const { SERVICE_LIST_SELECT } = require('./serviceList');
const { deviceOf } = require('./requestDevice');
const { isExpiredHold } = require('./holds');
const { toMinutes } = require('./timeOfDay');
const { kindOf, pushText, placeKey, byCreated, endsAt } = require('./pushText');

const QUIET_MS = 8000; // lâu hơn thông báo "Hoàn tác" trên màn (5 giây)
const MAX_MS = 30000;
const MAX_TTL = 28 * 24 * 3600;
const SELECT = `*, customers(name), employees(name), branches(name), ${SERVICE_LIST_SELECT}`;

// Máy này có phải chính máy đã đổi không → không báo. Chỗ duy nhất quyết định bỏ qua ai.
// authors = các máy đã đổi những lịch trong tin (null = không biết). Từ hai máy trở lên thì máy nào cũng cần biết phần của máy kia.
const isOwnChange = (sub, authors) => authors.size === 1 && authors.has(deviceOf(sub.endpoint));

/**
 * @param send (subscription, payload, options) → promise, như webpush.sendNotification
 * @param blockedAccounts (userIds) → Set các tài khoản không được nhận nữa (pushAccounts.js)
 */
function createPushNews({ supabase, send, blockedAccounts = async () => new Set(), clock = Date.now, setTimer = setTimeout, clearTimer = clearTimeout }) {
  const waiting = new Map(); // mã nhóm hoặc mã lịch → { first: Map(mã lịch → lịch trước khi đổi | null), by: Map(mã lịch → Set(máy đã đổi)), since, timer }

  const read = async (query) => { const { data, error } = await query; if (error) throw error; return data || []; };

  // before = lịch trước khi đổi; không có = lịch vừa tạo. device = máy vừa đổi (requestDevice.js), null = không biết
  function note(row, before, device = null) {
    const id = row?.id || before?.id;
    if (!id) return;
    const key = before?.group_booking_id || row.group_booking_id || id;
    let item = waiting.get(key);
    if (!item) waiting.set(key, item = { first: new Map(), by: new Map(), since: clock() });
    if (!item.first.has(id)) item.first.set(id, before || null);
    if (!item.by.has(id)) item.by.set(id, new Set());
    item.by.get(id).add(device || null);
    clearTimer(item.timer);
    item.timer = setTimer(() => flush(key), Math.max(0, Math.min(QUIET_MS, item.since + MAX_MS - clock())));
  }

  // Lịch trước khi đổi chỉ có mã → điền tên để viết chữ
  async function withNames(rows) {
    if (!rows.length) return [];
    const names = async (table, ids) => {
      const list = [...new Set(ids.filter(Boolean))];
      return new Map(list.length ? (await read(supabase.from(table).select('id, name').in('id', list))).map(r => [r.id, { name: r.name }]) : []);
    };
    const listOf = b => (b.booking_services?.length ? b.booking_services : b.service_id ? [{ service_id: b.service_id, position: 0 }] : []);
    const [branches, employees, customers, services] = await Promise.all([
      names('branches', rows.map(b => b.branch_id)), names('employees', rows.map(b => b.employee_id)),
      names('customers', rows.map(b => b.customer_id)), names('services', rows.flatMap(b => listOf(b).map(s => s.service_id)))
    ]);
    return rows.map(b => ({
      ...b, branches: branches.get(b.branch_id), employees: employees.get(b.employee_id), customers: customers.get(b.customer_id),
      booking_services: listOf(b).map(s => ({ ...s, services: services.get(s.service_id) }))
    }));
  }

  // "Trang rảnh lại" phải đúng: một nhân viên, trong ca suốt giờ của lịch đã hủy, không có lịch khác (mọi chi nhánh) trùng giờ đó
  async function isFree(guests, now) {
    const [{ employee_id, booking_date, start_time }] = guests;
    if (!employee_id || guests.some(g => g.employee_id !== employee_id)) return false;
    try {
      const [bookings, shifts, people] = await Promise.all([
        read(supabase.from('bookings').select('id, status, start_time, end_time, internal_note, hold_expires_at, created_at').eq('employee_id', employee_id).eq('booking_date', booking_date).neq('status', 'cancelled')),
        read(supabase.from('employee_schedules').select('start_time, end_time, is_day_off').eq('employee_id', employee_id).eq('date', booking_date)),
        read(supabase.from('employees').select('is_active').eq('id', employee_id))
      ]);
      const from = toMinutes(start_time), to = Math.max(...guests.map(g => toMinutes(g.end_time)));
      const [shift] = shifts;
      return people[0]?.is_active === true
        && !!shift && !shift.is_day_off && !!shift.start_time && !!shift.end_time && toMinutes(shift.start_time) <= from && to <= toMinutes(shift.end_time)
        && !bookings.some(b => !isExpiredHold(b, now) && toMinutes(b.start_time) < to && from < toMinutes(b.end_time));
    } catch (err) {
      console.error('[push] Không kiểm tra được nhân viên có rảnh lại không:', err.message);
      return false; // vẫn báo hủy, chỉ bỏ câu đó
    }
  }

  async function messagesFor(key, first, now) {
    const ids = [...first.keys()];
    const [mine, group] = await Promise.all([
      read(supabase.from('bookings').select(SELECT).in('id', ids)),
      read(supabase.from('bookings').select(SELECT).eq('group_booking_id', key))
    ]);
    const rows = new Map([...group, ...mine].map(b => [b.id, b]));
    const changes = ids.map(id => ({ id, before: first.get(id), after: rows.get(id) || null }))
      .map(c => ({ ...c, kind: kindOf(c.before, c.after, now) })).filter(c => c.kind);
    if (!changes.length) return [];

    // Hủy: nói theo chỗ và người nhân viên đang biết, kể cả khi lịch vừa dời rồi mới hủy
    const old = new Map((await withNames(changes.filter(c => c.before).map(c => c.before))).map(b => [b.id, b]));
    const bunches = new Map();
    for (const c of changes) {
      const was = old.get(c.id);
      const row = c.kind !== 'cancelled' ? c.after : !c.after ? was : {
        ...c.after, ...Object.fromEntries(['booking_date', 'start_time', 'end_time', 'branch_id', 'branches', 'employee_id', 'employees'].map(k => [k, was[k]]))
      };
      const same = [c.kind, placeKey(row), c.kind === 'moved' ? placeKey(c.before) : ''].join('#');
      if (!bunches.has(same)) bunches.set(same, { kind: c.kind, guests: [], from: was });
      bunches.get(same).guests.push(row);
    }
    const inGroup = mine.some(b => b.group_booking_id === key) || changes.some(c => c.before?.group_booking_id === key);
    return Promise.all([...bunches.values()].map(async ({ kind, guests, from }) => {
      guests.sort(byCreated);
      // Cả nhóm = một thông báo nói hết, không còn khách chưa hủy nào nằm ngoài thay đổi này.
      // Khách khác giờ / ngày / chi nhánh thành nhiều thông báo: mỗi cái theo lịch của mình, để cái sau không che cái trước
      const whole = bunches.size === 1 && !group.some(b => b.status !== 'cancelled' && !guests.some(g => g.id === b.id));
      const [lead] = guests;
      return {
        ids: guests.map(g => g.id),
        payload: {
          ...pushText({ kind, guests, from, group: [...group, ...guests.filter(g => !rows.has(g.id))], whole, now, free: kind === 'cancelled' && await isFree(guests, now),
            newStaff: kind === 'moved' && guests.some(g => (old.get(g.id).employee_id || null) !== (g.employee_id || null)) }),
          url: `/?booking=${lead.id}`,
          // Cùng tag thì thông báo mới thay thông báo cũ của chính lịch đó; lịch khác nhau thì xếp chồng
          tag: `booking-${whole && inGroup ? key : lead.id}`
        },
        branches: [...new Set([lead.branch_id, kind === 'moved' && from.branch_id].filter(Boolean))],
        ends: endsAt(lead)
      };
    }));
  }

  async function deliver({ payload, branches, ends, authors }, subs, now) {
    // Lọc chi nhánh đã tắt ở server: service worker nhận push là phải hiện. Dời chi nhánh: tắt cả hai mới bỏ qua
    const to = subs.filter(s => !isOwnChange(s, authors) && !(branches.length && Array.isArray(s.muted_branch_ids) && branches.every(id => s.muted_branch_ids.includes(id))));
    const options = {
      TTL: Math.min(MAX_TTL, Math.max(60, Math.round((ends - now) / 1000) || 0)),
      topic: payload.tag.replace(/^booking-/, '').replace(/[^A-Za-z0-9_]/g, '').slice(0, 32) // máy đang tắt: chỉ nhận bản mới nhất của mỗi lịch
    };
    await Promise.all(to.map(s => Promise.resolve().then(() => send({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), options))
      .catch(async (err) => {
        // Thiết bị đã hủy đăng ký → xóa (bình thường, không cần log)
        if (err.statusCode === 410 || err.statusCode === 404) await supabase.from('push_subscriptions').delete().eq('id', s.id);
        else console.error('[push] Gửi Web Push thất bại:', err.statusCode || '', err.message);
      })));
  }

  async function flush(key) {
    const item = waiting.get(key);
    waiting.delete(key); // đổi nữa từ đây là một lượt mới
    if (!item) return;
    clearTimer(item.timer);
    try {
      const now = clock();
      const messages = await messagesFor(key, item.first, now);
      if (!messages.length) return;
      const subs = [...new Map((await read(supabase.from('push_subscriptions').select('*'))).map(s => [s.endpoint, s])).values()];
      const blocked = await blockedAccounts(subs.map(s => s.user_id)).catch(() => new Set()); // không kiểm tra được thì vẫn gửi
      const live = subs.filter(s => !blocked.has(s.user_id)); // thiếu cột user_id hoặc chưa gắn tài khoản: vẫn gửi như trước
      for (const m of messages) await deliver({ ...m, authors: new Set(m.ids.flatMap(id => [...item.by.get(id)])) }, live, now);
    } catch (err) {
      console.error('[push] Không gửi được thông báo:', err.message);
    }
  }

  return { note, flush };
}

module.exports = { createPushNews, QUIET_MS, MAX_MS };
