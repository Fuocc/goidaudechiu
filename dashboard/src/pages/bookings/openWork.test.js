import test from 'node:test';
import assert from 'node:assert/strict';
import { openWork } from './openWork.js';

test('check-in nhóm từ Home: gửi ngay khi Lịch nhóm mở, không đợi màn trượt vào xong (chủ 27/12)', () => {
  assert.deepEqual(openWork('status:arrived'), { to: 'arrived', wait: 0 });
});

test('việc khác làm trên màn vừa mở vẫn đợi màn trượt vào; màn chọn mở sẵn thì không có gì phải làm', () => {
  assert.deepEqual(openWork('status:completed'), { to: 'completed', wait: 380 });
  assert.deepEqual(openWork('note'), { note: true, wait: 380 });
  for (const intent of [null, undefined, 'time', 'service', 'staff', 'service+staff']) assert.equal(openWork(intent), null);
});
