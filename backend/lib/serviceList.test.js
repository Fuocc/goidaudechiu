const test = require('node:test');
const assert = require('node:assert/strict');
const { orderedServices, bookingLength, buildServiceRows, totalPrice } = require('./serviceList');

const A = { id: 'a', name: 'Gội dưỡng sinh', duration_minutes: 60, price: 300000 };
const B = { id: 'b', name: 'Massage cổ vai', duration_minutes: 15, price: 150000 };

test('orderedServices: theo position, dù DB trả về lộn thứ tự', () => {
  const booking = {
    services: A,
    booking_services: [
      { position: 1, service_id: 'b', price: 150000, duration_minutes: 15, services: B },
      { position: 0, service_id: 'a', price: 280000, duration_minutes: 60, services: A }
    ]
  };
  assert.deepEqual(orderedServices(booking).map(s => [s.service_id, s.name, s.price, s.duration_minutes]),
    [['a', 'Gội dưỡng sinh', 280000, 60], ['b', 'Massage cổ vai', 150000, 15]]);
});

test('orderedServices: lịch chưa có danh sách (trước khi chạy SQL) → 1 dịch vụ từ services', () => {
  const booking = { service_id: 'a', total_price: 280000, services: A };
  assert.deepEqual(orderedServices(booking).map(s => [s.service_id, s.price, s.duration_minutes]), [['a', 280000, 60]]);
  assert.deepEqual(orderedServices({ booking_services: [], services: null }), []);
});

test('bookingLength: cộng thời lượng mọi dịch vụ, không chỉ dịch vụ đầu', () => {
  const booking = {
    services: A,
    booking_services: [
      { position: 0, service_id: 'a', duration_minutes: 60 },
      { position: 1, service_id: 'b', duration_minutes: 15 }
    ]
  };
  assert.equal(bookingLength(booking), 75);
});

test('bookingLength: chưa có danh sách → thời lượng dịch vụ chính, không có gì → 60', () => {
  assert.equal(bookingLength({ services: B }), 15);
  assert.equal(bookingLength({ services: null }), 60);
  assert.equal(bookingLength({}), 60);
});

test('buildServiceRows: giữ thứ tự staff chọn, chốt giá và thời lượng từ danh mục', () => {
  assert.deepEqual(buildServiceRows(['b', 'a'], [A, B]), [
    { service_id: 'b', price: 150000, duration_minutes: 15 },
    { service_id: 'a', price: 300000, duration_minutes: 60 }
  ]);
});

test('buildServiceRows: cùng 1 dịch vụ chọn 2 lần là 2 dòng (vd 2 lần massage cổ vai)', () => {
  assert.equal(buildServiceRows(['b', 'b'], [B]).length, 2);
});

test('buildServiceRows: danh sách rỗng hoặc dịch vụ lạ → báo lỗi tiếng Việt', () => {
  assert.throws(() => buildServiceRows([], [A]), /ít nhất 1 dịch vụ/);
  assert.throws(() => buildServiceRows(null, [A]), /ít nhất 1 dịch vụ/);
  assert.throws(() => buildServiceRows(['a', 'x'], [A]), /không tìm thấy dịch vụ/i);
});

test('totalPrice: tổng giá các dòng', () => {
  assert.equal(totalPrice([{ price: 300000 }, { price: 150000 }]), 450000);
  assert.equal(totalPrice([]), 0);
});

// --- #37 phần B: đọc danh sách dịch vụ ra API, so sánh, ghi lại khi hoàn tác ---
const { withServiceList, sameServiceList, guardRows } = require('./serviceList');

test('withServiceList: thêm service_list có thứ tự (tên, mã, màu, giá, thời lượng), giữ services kiểu cũ, bỏ dữ liệu thô', () => {
  const row = {
    id: 'bk1', service_id: 'a', total_price: 450000,
    services: { name: 'Gội dưỡng sinh', duration_minutes: 60, price: 300000, color: '#111' },
    booking_services: [
      { position: 1, service_id: 'b', price: 150000, duration_minutes: 15, services: { id: 'b', name: 'Massage cổ vai', shortcodes: ['mcv'], color: '#222' } },
      { position: 0, service_id: 'a', price: 300000, duration_minutes: 60, services: { id: 'a', name: 'Gội dưỡng sinh', shortcodes: ['yvv', 'gds'], color: '#111' } }
    ]
  };
  const out = withServiceList(row);
  assert.deepEqual(out.service_list, [
    { service_id: 'a', name: 'Gội dưỡng sinh', shortcodes: ['yvv', 'gds'], color: '#111', price: 300000, duration_minutes: 60 },
    { service_id: 'b', name: 'Massage cổ vai', shortcodes: ['mcv'], color: '#222', price: 150000, duration_minutes: 15 }
  ]);
  assert.equal(out.services.name, 'Gội dưỡng sinh', 'dịch vụ đầu giữ kiểu cũ cho code cũ');
  assert.equal('booking_services' in out, false);
  assert.equal(row.booking_services.length, 2, 'không sửa object gốc');
});

test('withServiceList: lịch chưa có danh sách → 1 dịch vụ từ services; null / undefined đi qua nguyên vẹn', () => {
  const out = withServiceList({ service_id: 'a', total_price: 280000, services: { name: 'Gội dưỡng sinh', duration_minutes: 60, shortcodes: ['yvv'] } });
  assert.deepEqual(out.service_list, [{ service_id: 'a', name: 'Gội dưỡng sinh', shortcodes: ['yvv'], color: null, price: 280000, duration_minutes: 60 }]);
  assert.equal(withServiceList(null), null);
});

test('guardRows: dạng ghi qua booking_guard_write, theo thứ tự', () => {
  const booking = { booking_services: [
    { position: 1, service_id: 'b', price: 150000, duration_minutes: 15 },
    { position: 0, service_id: 'a', price: 300000, duration_minutes: 60 }
  ] };
  assert.deepEqual(guardRows(booking), [
    { service_id: 'a', price: 300000, duration_minutes: 60 },
    { service_id: 'b', price: 150000, duration_minutes: 15 }
  ]);
});

test('sameServiceList: cùng dịch vụ, thứ tự, giá, thời lượng mới là giống nhau', () => {
  const list = (...rows) => ({ booking_services: rows.map((r, i) => ({ position: i, ...r })) });
  const a = { service_id: 'a', price: 300000, duration_minutes: 60 };
  const b = { service_id: 'b', price: 150000, duration_minutes: 15 };
  assert.equal(sameServiceList(list(a, b), list(a, b)), true);
  assert.equal(sameServiceList(list(a, b), list(b, a)), false, 'đổi thứ tự');
  assert.equal(sameServiceList(list(a, b), list(a)), false, 'bớt dịch vụ');
  assert.equal(sameServiceList(list(a), list({ ...a, price: 1 })), false, 'đổi giá');
});

// #41 — thông báo / push ghi đủ tên mọi dịch vụ của lịch
const { serviceNames } = require('./serviceList');

test('serviceNames: lịch API (service_list) → mọi tên theo thứ tự, cách bằng ", "', () => {
  assert.equal(serviceNames({ service_list: [{ name: 'Ý dễ chịu' }, { name: 'Massage cổ vai' }] }), 'Ý dễ chịu, Massage cổ vai');
});

test('serviceNames: lịch thô từ DB (booking_services) → theo position', () => {
  const raw = { booking_services: [
    { position: 1, service_id: 'b', services: { name: 'Massage cổ vai' } },
    { position: 0, service_id: 'a', services: { name: 'Gội dưỡng sinh' } }
  ] };
  assert.equal(serviceNames(raw), 'Gội dưỡng sinh, Massage cổ vai');
});

test('serviceNames: lịch cũ chỉ có services → tên dịch vụ đó; không có gì → chuỗi rỗng', () => {
  assert.equal(serviceNames({ services: { name: 'Gội dưỡng sinh' } }), 'Gội dưỡng sinh');
  assert.equal(serviceNames({}), '');
});
