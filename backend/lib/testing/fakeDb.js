// Supabase giả: đủ cho các lệnh đọc của booking engine / booking change + booking_guard_write (chỉ phần ghi).
// guard = false → hàm ghi bản cũ, bỏ qua "expect" (chưa chạy 2026-12-25_booking_guard_expect.sql);
// guard = 'status' → bản đầu của file đó, chỉ so trạng thái + ngày, bỏ qua NV / chi nhánh / giờ.
// onWrite(tables) chạy ngay trước mỗi lần ghi thật → giả lập người khác vừa đổi lịch.
// services = thực đơn khác; beds = số giường của br1; hours = ca làm của mọi người.
// column = false → database chưa có cột employee_picked (chưa chạy file SQL), báo lỗi như Postgres.
function fakeDb({ date, bookings = [], customers = [], column = true, guard = true, onWrite = () => { }, shifts = ['e1', 'e2', 'e3', 'e4'],
  services, beds, hours = ['09:00', '22:00'] } = {}) {
  const tables = {
    bookings: bookings.map(b => ({ ...b })),
    employees: [
      { id: 'e1', name: 'Mai', branch_id: 'br1', is_active: true }, { id: 'e2', name: 'Vy', branch_id: 'br1', is_active: true },
      { id: 'e3', name: 'Tí', branch_id: 'br2', is_active: true }, { id: 'e4', name: 'Lan', branch_id: 'br1', is_active: true }
    ],
    services: services || [{ id: 's1', name: 'Ý dễ chịu', duration_minutes: 60, price: 300000 }],
    branches: [{ id: 'br1', opening_hours: null }, { id: 'br2', opening_hours: null }],
    beds: beds ? Array.from({ length: beds }, (_, i) => ({ id: `g${i + 1}`, branch_id: 'br1', is_active: true })) : [{ id: 'g1', branch_id: 'br1', is_active: true }, { id: 'g2', branch_id: 'br1', is_active: true }, { id: 'g3', branch_id: 'br2', is_active: true }],
    employee_schedules: shifts.map(id => ({ employee_id: id, date, start_time: hours[0], end_time: hours[1], is_day_off: false })),
    settings: [],
    customers: customers.map(c => ({ ...c }))
  };
  const writes = [];
  const from = (name) => {
    let rows = tables[name].map(r => ({ ...r }));
    if (name === 'bookings' && customers.length) rows.forEach(r => { r.customers = tables.customers.find(c => c.id === r.customer_id) || null; });
    const q = {
      select: () => q, order: () => q, limit: () => q,
      eq: (k, v) => { rows = rows.filter(r => r[k] === v); return q; },
      neq: (k, v) => { rows = rows.filter(r => r[k] !== v); return q; },
      in: (k, v) => { rows = rows.filter(r => v.includes(r[k])); return q; },
      update: (set) => ({ in: async (k, v) => { tables[name].filter(r => v.includes(r[k])).forEach(r => Object.assign(r, set)); return { error: null }; }, eq: async (k, v) => { tables[name].filter(r => r[k] === v).forEach(r => Object.assign(r, set)); return { error: null }; } }),
      single: async () => ({ data: rows[0] || null, error: rows[0] ? null : { message: 'not found' } }),
      maybeSingle: async () => ({ data: rows[0] || null, error: null }),
      then: (ok, bad) => Promise.resolve({ data: rows, error: null }).then(ok, bad)
    };
    return q;
  };
  const rpc = async (_fn, { p }) => {
    if (p.guard_version) return { data: { ok: true, ids: [], ...(guard === true && { guard_version: 2 }) }, error: null };
    const sets = [...(p.inserts || []), ...(p.updates || []).map(u => u.set)];
    if (!column && sets.some(s => 'employee_picked' in s)) {
      return { data: null, error: { code: '42703', message: 'column "employee_picked" does not exist' } };
    }
    if (p.inserts?.length || p.updates?.length) onWrite(tables, writes.length);
    if (guard) {
      const stale = (p.expect || []).flatMap(e => {
        const row = tables.bookings.find(b => b.id === e.id);
        const place = ['employee_id', 'branch_id', 'start_time', 'end_time'].filter(k => guard === true && k in e);
        const same = row && e.statuses.includes(row.status) && (!e.booking_date || e.booking_date === row.booking_date)
          && place.every(k => String(e[k]) === String(row[k]));
        return same ? [] : [{ id: e.id, status: row?.status ?? null }];
      });
      if (stale.length) return { data: { ok: false, conflicts: [], stale }, error: null };
    }
    if (p.inserts?.length || p.updates?.length) writes.push(p);
    const ids = [];
    for (const r of p.inserts || []) {
      const id = `new${tables.bookings.length}`;
      tables.bookings.push({ id, status: 'confirmed', ...(column ? { employee_picked: false } : {}), ...r });
      ids.push(id);
    }
    for (const u of p.updates || []) {
      Object.assign(tables.bookings.find(b => b.id === u.id), u.set, u.services && { booking_services: u.services.map((s, position) => ({ position, ...s })) });
      ids.push(u.id);
    }
    return { data: { ok: true, ids }, error: null };
  };
  return { from, rpc, writes, row: (id) => tables.bookings.find(b => b.id === id), customer: (id) => tables.customers.find(c => c.id === id), all: () => tables.bookings };
}

module.exports = { fakeDb };
