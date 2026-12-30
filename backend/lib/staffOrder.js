/**
 * Thứ tự nhân viên kéo tay trên Home, chỉ cho một ngày (chủ 30/12) — docs/booking-rules.md › "Order set by hand on Home".
 * Lưu ở settings.staff_order_<branch_id>:
 *   { rev, days: { 'YYYY-MM-DD': { queue: [employee_id], had: ["booking_id|employee_id"] } } }
 *   rev đổi mỗi lần lưu: máy đang thấy bản cũ thì không lưu đè được.
 *   had = các lịch những người trong queue đã có lúc kéo, của ai ghi người đó → có lịch khác ngoài danh sách này là đã dùng chỗ.
 */
const crypto = require('crypto');
const { counted, hadKey } = require('./tourOrder');
const { vnToday } = require('./timeOfDay');

const MAX = 100;
const keyOf = (branchId) => `staff_order_${branchId}`;
const dayOf = (value, date) => (Array.isArray(value?.days?.[date]?.queue) && Array.isArray(value.days[date].had) ? value.days[date] : null);

const bad = (error) => ({ ok: false, status: 400, error });

async function readRow(supabase, branchId) {
  const { data, error } = await supabase.from('settings').select('value').eq('key', keyOf(branchId)).maybeSingle();
  if (error) throw error;
  return data || null;
}

async function loadDayOrder(supabase, branchId, date) {
  if (!branchId) return null;
  return dayOf((await readRow(supabase, branchId))?.value, date);
}

/**
 * @param opts.order nhân viên từ đầu danh sách tới chỗ vừa thả, theo thứ tự
 * @param opts.base  rev mà màn đang thấy (null = chưa có thứ tự nào)
 * @returns { ok: true, value } | { ok: false, status, code?, error, value? } — value = bản đang lưu
 */
async function saveDayOrder(supabase, opts) {
  try { return await save(supabase, opts); } catch (err) {
    if (err?.code === '22P02') return bad('Thứ tự nhân viên không hợp lệ.'); // mã không phải uuid
    throw err;
  }
}

async function save(supabase, { branchId, date, order, base = null, now = new Date() }) {
  if (typeof branchId !== 'string' || !branchId || !Array.isArray(order) || !order.length || order.length > MAX
    || order.some(id => typeof id !== 'string') || new Set(order).size !== order.length || (base !== null && typeof base !== 'string')) {
    return bad('Thứ tự nhân viên không hợp lệ.');
  }
  const today = vnToday(now);
  if (date !== today) return bad('Chỉ đổi được thứ tự của hôm nay.');

  const [row, staffRes, bookingsRes] = await Promise.all([
    readRow(supabase, branchId),
    supabase.from('employees').select('id').eq('branch_id', branchId).eq('is_active', true),
    supabase.from('bookings').select('id, employee_id, status, internal_note, hold_expires_at, created_at')
      .eq('booking_date', date).neq('status', 'cancelled').in('employee_id', order)
  ]);
  for (const r of [staffRes, bookingsRes]) if (r.error) throw r.error;
  const here = new Set((staffRes.data || []).map(e => e.id));
  const queue = order.filter(id => here.has(id)); // người vừa chuyển chi nhánh / nghỉ hẳn thì bỏ qua
  if (!queue.length) return bad('Thứ tự nhân viên không hợp lệ.');

  const changed = async () => ({
    ok: false, status: 409, code: 'ORDER_CHANGED', error: 'Thứ tự nhân viên vừa được đổi ở máy khác.', value: (await readRow(supabase, branchId))?.value ?? null
  });
  const old = row?.value;
  if ((old?.rev ?? null) !== base) {
    // Gửi lại vì lần trước không có trả lời: đã lưu đúng thứ tự này rồi thì coi như xong
    if (dayOf(old, date)?.queue.join() === queue.join()) return { ok: true, value: old };
    return changed();
  }

  const days = Object.fromEntries(Object.entries(old?.days || {}).filter(([d]) => d > today));
  days[date] = { queue, had: (bookingsRes.data || []).filter(b => counted(b, now.getTime())).map(hadKey) };
  const value = { rev: crypto.randomUUID(), days };
  // So rev ngay trong lệnh ghi: hai máy lưu cùng lúc thì chỉ một máy được
  if (base) {
    const { data, error } = await supabase.from('settings').update({ value }).eq('key', keyOf(branchId)).eq('value->>rev', base).select('key');
    if (error) throw error;
    return data?.length ? { ok: true, value } : changed();
  }
  const { error } = row
    ? await supabase.from('settings').upsert({ key: keyOf(branchId), value }, { onConflict: 'key' }) // dòng hỏng, không có rev
    : await supabase.from('settings').insert({ key: keyOf(branchId), value });
  if (error?.code === '23505') return changed();
  if (error) throw error;
  return { ok: true, value };
}

module.exports = { loadDayOrder, saveDayOrder };
