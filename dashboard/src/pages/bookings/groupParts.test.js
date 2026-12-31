import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leftParts, partLabel, partsText, placeParts } from './groupParts.js';

const services = [{ id: 'yn1g', name: 'Gội 1 giờ', shortcodes: ['yn1g'] }, { id: 'yvn', name: 'Vai', shortcodes: ['yvn'] }], staff = [{ id: 'e1', name: 'Vy' }];
const part = (id, ids, more = {}) => ({ id, name: id, codes: { ids, time: null, staffId: null, own: true, ...more } });
const guests = [{ id: 'Lan', name: 'Lan' }, { id: 'Tú', name: 'Tú' }];

test('phần còn lại: bỏ các khách đã xong; giờ chỉ giữ khi chưa ai lưu', () => {
  const jobs = [part('Lan', ['yvn'], { time: '20:00' }), part('Sen', ['yn1g'], { time: '20:00' })];
  assert.deepEqual(leftParts(jobs, ['Lan'], true), [part('Sen', ['yn1g'])]);
  assert.deepEqual(leftParts(jobs, [], true), jobs);
  assert.deepEqual(leftParts(jobs, ['Lan'], false), [jobs[1]], 'lỗi mạng: gửi lại y nguyên');
});
test('viết phần còn thiếu thành chữ và thành câu', () => {
  assert.equal(partsText([part('Sen', ['yn1g', 'yvn'], { staffId: 'e1' }), part('Mây', ['yvn'])], { services, staff }), '1yn1g+yvn Vy 1yvn');
  assert.equal(partLabel(part('Sen', ['yn1g'], { staffId: 'e1' }), { services, staff }), 'Gội 1 giờ, nhân viên Vy');
});
test('khách còn thì đúng khách đó, không hỏi; không còn thì hỏi; đóng khay thì không lưu gì', async () => {
  const asked = [], choose = key => async (p, list) => { asked.push([p.name, list.map(g => g.id)]); return key; };
  const parts = [part('Tú', ['yvn']), part('Sen', ['yn1g'])];
  assert.deepEqual(await placeParts(parts, guests, choose('guest:Tú')), [part('Tú', ['yvn', 'yn1g'])]);
  assert.deepEqual(asked, [['Sen', ['Lan', 'Tú']]]);
  assert.equal(await placeParts(parts, guests, choose(null)), null);
  assert.deepEqual(await placeParts(parts, guests, choose('skip')), [part('Tú', ['yvn'])]);
});
test('một khách một nhân viên: khách đã có nhân viên của dòng này không nằm trong lựa chọn', async () => {
  const seen = [], parts = [part('Lan', [], { staffId: 'e1' }), part('Sen', [], { staffId: 'e2' })];
  await placeParts(parts, guests, async (_p, list) => { seen.push(list.map(g => g.id)); return 'skip'; });
  assert.deepEqual(seen, [['Tú']]);
});
