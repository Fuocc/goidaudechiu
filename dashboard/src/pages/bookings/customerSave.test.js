import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSaver } from './customerSave.js';

const LINDA = { name: 'Chị Linda', phone: '0968683368', email: null, habits: null };
const MIA = { id: 'm', name: 'Chị Mia', phone: '+84 968 683 368' };
const never = signal => new Promise((_, no) => signal.addEventListener('abort', () => no(new Error('aborted'))));

function setup(o = {}) {
  const log = [];
  const save = createSaver({
    find: async (q, signal) => { log.push(`find ${q}`); return o.find ? o.find(signal) : []; },
    create: async (data, signal) => { log.push(`create ${data.name}`); return o.create ? o.create(signal) : { id: 'new', ...data }; },
    ask: async (c) => { log.push(`ask ${c.name}`); return o.ask ? o.ask() : null; },
    limit: 60, lookupLimit: 20
  });
  return { save, log, o };
}

test('số chưa có: tạo khách, không hỏi', async () => {
  const { save, log } = setup();
  assert.equal((await save(LINDA)).customer.id, 'new');
  assert.deepEqual(log, ['find 968683368', 'create Chị Linda']);
});

test('số đã có: hỏi trước. Chọn khách này → không tạo; Vẫn tạo mới → tạo; đóng khay → không làm gì', async () => {
  const a = setup({ find: () => [MIA], ask: () => 'use' });
  assert.equal((await a.save(LINDA)).customer, MIA);
  assert.deepEqual(a.log, ['find 968683368', 'ask Chị Mia']);
  const b = setup({ find: () => [MIA], ask: () => 'new' });
  assert.equal((await b.save(LINDA)).customer.id, 'new');
  const c = setup({ find: () => [MIA], ask: () => null });
  assert.deepEqual(await c.save(LINDA), {});
  assert.equal(c.log.includes('create Chị Linda'), false);
});

test('tìm ra khách có đuôi số giống nhưng số khác → không hỏi', async () => {
  const { save, log } = setup({ find: () => [{ id: 'x', name: 'Anh X', phone: '+82968683368' }] });
  await save(LINDA);
  assert.equal(log.some(l => l.startsWith('ask')), false);
});

test('dò trùng bị lỗi hoặc quá lâu → vẫn lưu như thường', async () => {
  const a = setup({ find: () => { throw new Error('x'); } });
  assert.equal((await a.save(LINDA)).customer.id, 'new');
  const b = setup({ find: never });
  assert.equal((await b.save(LINDA)).customer.id, 'new');
});

test('máy chủ báo lỗi → ném lỗi ra cho form báo', async () => {
  await assert.rejects(setup({ create: () => { throw new Error('bận'); } }).save(LINDA), /bận/);
});

test('mạng treo → hết giờ thì thôi đợi, báo chưa rõ', async () => {
  const { save } = setup({ create: never });
  assert.deepEqual(await save(LINDA), { unsure: true });
});

test('lần trước chưa rõ mà thật ra đã lưu: bấm lại thì dùng khách đó, không tạo lần hai', async () => {
  const s = setup({ create: never });
  await s.save(LINDA);
  s.o.find = () => [{ id: 'saved', name: 'Chị Linda', phone: '0968683368' }];
  s.o.create = undefined;
  assert.equal((await s.save(LINDA)).customer.id, 'saved');
  assert.equal(s.log.filter(l => l.startsWith('create')).length, 1);
  assert.equal(s.log.some(l => l.startsWith('ask')), false);
});

test('lần trước chưa rõ và thật ra chưa lưu: bấm lại thì tạo', async () => {
  const s = setup({ create: never });
  await s.save(LINDA);
  s.o.create = undefined;
  assert.equal((await s.save(LINDA)).customer.id, 'new');
});

test('lần trước chưa rõ mà lần này không dò được: không tạo mò, vẫn báo chưa rõ', async () => {
  const s = setup({ create: never });
  await s.save(LINDA);
  s.o.find = () => { throw new Error('x'); };
  s.o.create = undefined;
  assert.deepEqual(await s.save(LINDA), { unsure: true });
  assert.equal(s.log.filter(l => l.startsWith('create')).length, 1);
});

test('đã trả lời "Vẫn tạo mới" thì bấm lại không hỏi về khách đó nữa; đổi số thì hỏi lại', async () => {
  const s = setup({ find: () => [MIA], ask: () => 'new', create: () => { throw new Error('bận'); } });
  await assert.rejects(s.save(LINDA));
  await assert.rejects(s.save(LINDA));
  assert.equal(s.log.filter(l => l.startsWith('ask')).length, 1);
  s.o.find = () => [{ id: 'k', name: 'Anh Khôi', phone: '0901234567' }];
  await assert.rejects(s.save({ ...LINDA, phone: '0901234567' }));
  assert.equal(s.log.at(-2), 'ask Anh Khôi');
});

test('thời gian đứng ở khay hỏi không tính vào giờ chờ mạng', async () => {
  const { save } = setup({ find: () => [MIA], ask: () => new Promise(r => setTimeout(() => r('new'), 90)) });
  assert.equal((await save(LINDA)).customer.id, 'new');
});

test('rớt mạng lúc tạo: báo lỗi, nhưng nhớ là có thể đã lưu; bấm lại mà không dò được thì không tạo lần hai', async () => {
  const s = setup({ create: () => { throw new TypeError('Failed to fetch'); } });
  await assert.rejects(s.save(LINDA));
  s.o.find = () => { throw new Error('x'); };
  s.o.create = undefined;
  assert.deepEqual(await s.save(LINDA), { unsure: true });
  assert.equal(s.log.filter(l => l.startsWith('create')).length, 1);
  s.o.find = () => [{ id: 'saved', name: 'Chị Linda', phone: '0968683368' }]; // thật ra đã lưu
  assert.equal((await s.save(LINDA)).customer.id, 'saved');
  // máy chủ từ chối rõ ràng: chưa lưu, lần sau tạo như thường dù không dò được
  const no = setup({ find: () => { throw new Error('x'); }, create: () => { throw Object.assign(new Error('sai'), { status: 400 }); } });
  await assert.rejects(no.save(LINDA));
  no.o.create = undefined;
  assert.equal((await no.save(LINDA)).customer.id, 'new');
});
