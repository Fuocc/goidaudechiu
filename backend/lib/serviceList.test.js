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
