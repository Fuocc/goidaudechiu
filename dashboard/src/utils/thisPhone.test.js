import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { phoneHeader, rememberPhone } from './thisPhone.js';

const { deviceOf } = createRequire(import.meta.url)('../../../backend/lib/requestDevice.js');
const endpoint = 'https://fcm.googleapis.com/fcm/send/abc:XYZ-1_2';

test('lệnh thay đổi kèm mã của máy này, giống mã server tự tính; lệnh đọc thì không', async () => {
  assert.deepEqual(phoneHeader('PUT'), {}); // chưa biết máy: vẫn lưu, ai cũng nhận
  await rememberPhone({ endpoint });
  for (const m of ['POST', 'PUT', 'DELETE']) assert.deepEqual(phoneHeader(m), { 'X-Dashboard-Source': deviceOf(endpoint) });
  assert.deepEqual([phoneHeader('GET'), phoneHeader(undefined)], [{}, {}]);
  assert.ok(!phoneHeader('PUT')['X-Dashboard-Source'].includes('fcm'));
  await rememberPhone(null);
  assert.deepEqual(phoneHeader('PUT'), {});
});
