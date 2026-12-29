// "Đang rảnh" trên Home: nhân viên đã có khách tới mà khách chưa chọn dịch vụ thì không ghi "Không còn lịch" (chủ 29/12)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as home from './homeSections.js';

const HOLD = [{ service_id: 'gc', name: 'Giữ chỗ' }], REAL = [{ service_id: 's1', name: 'Ý dễ chịu' }];
const employees = ['e1', 'e2'].map(id => ({ id, name: id }));
const schedules = employees.map(e => ({ employee_id: e.id, start_time: '09:00:00', end_time: '21:00:00' }));
const guest = (o = {}) => ({ id: 'b1', status: 'arrived', start_time: '10:00:00', end_time: '11:15:00', employee_id: 'e1', service_list: HOLD, temporary_name: 'Hoa', ...o });
const next = { id: 'n', status: 'confirmed', start_time: '15:00:00', end_time: '16:00:00', employee_id: 'e1', service_list: REAL };
const labels = (bookings, { now = '10:20', sch = schedules, longest = 0 } = {}) => Object.fromEntries(
  home.homeSections({ bookings, employees, schedules: sch, now, longest }).free.map(f => [f.employee.id, home.freeLabel(f, !!now)]));

test('khách đã tới chỉ có Giữ chỗ: nhân viên của khách ghi "Chuẩn bị làm cho Hoa", người khác vẫn "Không còn lịch"', () => {
  assert.deepEqual(labels([guest()]), { e1: 'Chuẩn bị làm cho Hoa', e2: 'Không còn lịch' });
});
test('khách trong nhóm cũng vậy; khách chưa có nhân viên không tính cho ai', () => {
  const g = { group_booking_id: 'g' };
  assert.deepEqual(labels([guest(g), guest({ ...g, id: 'b2', employee_id: null })]), { e1: 'Chuẩn bị làm cho Hoa', e2: 'Không còn lịch' });
});
test('còn lịch sau đó, hoặc đã quá giờ giữ chỗ: vẫn "Chuẩn bị làm cho …"', () => {
  assert.equal(labels([guest(), next]).e1, 'Chuẩn bị làm cho Hoa');
  assert.equal(labels([guest(), next], { now: '14:50', longest: 90 }).e1, 'Chuẩn bị làm cho Hoa');
  assert.equal(labels([guest()], { now: '12:00' }).e1, 'Chuẩn bị làm cho Hoa');
});
test('chưa tới, đã hủy, đã thanh toán, hoặc đổi sang nhân viên khác: không còn "Chuẩn bị làm cho …"', () => {
  for (const status of ['cancelled', 'completed']) assert.equal(labels([guest({ status })]).e1, 'Không còn lịch');
  assert.equal(labels([guest({ status: 'confirmed', start_time: '12:00:00' })]).e1, 'Rảnh tới 12:00 PM');
  assert.deepEqual(labels([guest({ employee_id: 'e2' })]), { e1: 'Không còn lịch', e2: 'Chuẩn bị làm cho Hoa' });
});
test('có dịch vụ thật: đang làm, không nằm ở Đang rảnh; nghỉ hoặc ngoài ca thì vẫn không hiện', () => {
  assert.equal('e1' in labels([guest({ service_list: REAL })]), false);
  for (const o of [{ is_day_off: true }, { start_time: '14:00:00' }]) {
    assert.equal('e1' in labels([guest()], { sch: [{ ...schedules[0], ...o }, schedules[1]] }), false);
  }
});
test('các chữ cũ không đổi; ngày khác không ghi gì', () => {
  assert.equal(labels([next]).e1, 'Rảnh tới 3:00 PM');
  assert.equal(labels([next], { now: '14:20', longest: 90 }).e1, 'Rảnh 40 phút tới 3:00 PM');
  assert.equal(labels([guest()], { now: null }).e1, '');
});
test('tên khách giống ở "Lịch chưa sắp xếp": không tên là "Khách", trong nhóm là "Khách của …"', () => {
  const g = { group_booking_id: 'g' }, list = [guest(g), guest({ ...g, id: 'b2', employee_id: 'e2', temporary_name: '' })];
  assert.equal(labels([guest({ temporary_name: '' })]).e1, 'Chuẩn bị làm cho Khách');
  assert.equal(labels([guest({ temporary_name: null, customers: { name: 'Khách lạ' } })]).e1, 'Chuẩn bị làm cho Khách lạ');
  const s = home.homeSections({ bookings: list, employees, schedules, now: '10:20' });
  assert.deepEqual(s.free.map(f => home.freeLabel(f, true)), s.unassigned[0].rows.map(r => `Chuẩn bị làm cho ${r.guest}`));
  assert.equal(home.freeLabel(s.free[1], true), 'Chuẩn bị làm cho Khách của Hoa');
});
test('hai khách cùng chờ một nhân viên: ghi người bắt đầu trước, không theo thứ tự tải về', () => {
  const late = guest({ id: 'b2', temporary_name: 'Lan', start_time: '10:15:00' });
  assert.equal(labels([late, guest()]).e1, 'Chuẩn bị làm cho Hoa');
  assert.equal(labels([guest(), late]).e1, 'Chuẩn bị làm cho Hoa');
});
