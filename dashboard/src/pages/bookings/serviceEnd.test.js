import test from 'node:test';
import assert from 'node:assert/strict';
import { bottomAction, menuAtOpen, msToServiceEnd, serviceEnded } from './serviceEnd.js';
import { homeSections } from '../home/homeSections.js';
import { primaryAction } from './editBooking.js';
import { quickActions } from '../home/quickActions.js';

const at = (hm, day = '2027-03-01') => new Date(`${day}T${hm}:00+07:00`);
const gc = { service_id: 'gc', name: 'Giữ chỗ', duration_minutes: 60, price: 0 };
const bk = (o = {}) => ({
  id: 'a', status: 'arrived', booking_date: '2027-03-01', start_time: '14:00:00', end_time: '15:00:00', employee_id: 'e1',
  service_list: [{ service_id: 's', name: 'Gội', duration_minutes: 60, price: 1000 }], ...o
});

test('hết giờ dịch vụ = đúng lúc Home thôi tính nhân viên đang làm', () => {
  for (const hm of ['14:00', '14:59', '15:00', '15:01']) {
    const busy = homeSections({ bookings: [bk()], now: hm }).serving.length > 0;
    assert.equal(serviceEnded([bk()], at(hm)), !busy, hm);
  }
  assert.equal(msToServiceEnd([bk()], at('14:59')), 60000);
  assert.equal(msToServiceEnd([bk()], at('15:00')), 0);
});

test('đổi dịch vụ hoặc đổi giờ → theo giờ kết thúc mới', () => {
  assert.equal(serviceEnded([bk({ end_time: '15:30:00' })], at('15:10')), false);
  assert.equal(serviceEnded([bk({ start_time: '13:00:00', end_time: '14:00:00' })], at('14:10')), true);
});

test('quanh nửa đêm: lịch kết thúc 24:00 thì hết lúc sang ngày mới; lịch ngày khác thì coi như đã xong, như Home', () => {
  const late = bk({ start_time: '23:00:00', end_time: '24:00:00' });
  assert.equal(serviceEnded([late], at('23:59')), false);
  assert.equal(msToServiceEnd([late], at('23:59')), 60000);
  assert.equal(serviceEnded([late], at('00:00', '2027-03-02')), true);
  assert.equal(serviceEnded([late], at('09:00', '2027-03-02')), true);
  assert.equal(serviceEnded([bk({ booking_date: '2027-03-02' })], at('14:30')), true);
});

test('giờ Việt Nam, không theo múi giờ của máy', () => {
  assert.equal(serviceEnded([bk()], new Date('2027-03-01T07:59:59Z')), false);
  assert.equal(serviceEnded([bk()], new Date('2027-03-01T08:00:00Z')), true);
});

test('Lịch nhóm: chờ người đã tới xong cuối cùng; người còn chờ, đã hủy, đã thanh toán không giữ lại', () => {
  const later = bk({ id: 'b', end_time: '15:30:00' });
  const others = ['confirmed', 'cancelled', 'completed'].map((status, i) => bk({ id: `x${i}`, status, end_time: '20:00:00' }));
  assert.equal(serviceEnded([bk(), later, ...others], at('15:10')), false);
  assert.equal(msToServiceEnd([bk(), later, ...others], at('15:10')), 20 * 60000);
  assert.equal(serviceEnded([bk(), later, ...others], at('15:30')), true);
});

test('chưa có dịch vụ (chỉ "Giữ chỗ") → không có giờ xong, giữ "Thanh toán"', () => {
  assert.equal(serviceEnded([bk({ service_list: [gc] })], at('14:10')), true);
  assert.equal(serviceEnded([bk({ service_list: [gc] }), bk({ id: 'b' })], at('14:10')), false, 'khách kia trong nhóm còn đang làm');
  assert.equal(serviceEnded([bk({ end_time: null })], at('14:10')), true);
});

test('nút dưới cùng: chưa xong thì "Đóng", xong thì "Thanh toán"; các nút khác không đổi', () => {
  assert.deepEqual(bottomAction(primaryAction('arrived', 1000), false), { label: 'Đóng', close: true, to: null, disabled: false });
  assert.deepEqual(bottomAction(primaryAction('arrived', 1000), true), primaryAction('arrived', 1000));
  for (const s of ['booked', 'cancelled', 'completed']) assert.deepEqual(bottomAction(primaryAction(s, 1000), false), primaryAction(s, 1000));
});

test('khay thao tác nhanh: chốt lúc mở, để mở qua giờ xong vẫn không mọc ra "Thanh toán"; mở lại mới có', () => {
  const row = { booking: bk() };
  const menu = menuAtOpen(row.booking, at('14:59'));
  assert.equal(serviceEnded([row.booking], at('15:01')), true);
  assert.equal(quickActions(row, [], menu).primary, null);
  assert.equal(quickActions(row, [], menuAtOpen(row.booking, at('15:01'))).primaryIntent, 'status:completed');
});
