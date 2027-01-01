// Ảnh khách (#56): kho riêng trong Supabase Storage, mỗi khách một file. Chỉ backend vào được, không có link công khai.
// Cần backend/sql/2027-01-01_customer_photo.sql; chưa chạy thì lưu ảnh báo lỗi 503, mọi thứ khác vẫn chạy.
const express = require('express');
const supabase = require('../supabaseClient');

const MAX_BYTES = 512 * 1024; // điện thoại đã thu nhỏ còn vài chục KB
const files = () => supabase.storage.from('customer-photos');
const fileOf = id => `${id}.jpg`;
const isJpeg = body => Buffer.isBuffer(body) && body.length > 3 && body[0] === 0xff && body[1] === 0xd8 && body[2] === 0xff;

const readBody = express.raw({ type: 'image/jpeg', limit: MAX_BYTES });

// PUT /customers/:id/photo. Ghi đè đúng file của khách đó nên gửi lại bao nhiêu lần cũng vẫn một ảnh
async function save(req, res) {
  const { id } = req.params;
  if (!isJpeg(req.body)) return res.status(415).json({ error: 'Ảnh phải là JPEG.' });
  try {
    const { data: customer, error: findErr } = await supabase.from('customers').select('id').eq('id', id).maybeSingle();
    if (findErr) throw findErr;
    if (!customer) return res.status(404).json({ error: 'Không thấy khách này.' });
    const { error } = await files().upload(fileOf(id), req.body, { contentType: 'image/jpeg', upsert: true, cacheControl: '0' });
    if (error) throw error;
    const { data, error: markErr } = await supabase.from('customers').update({ photo_at: new Date().toISOString() }).eq('id', id).select('id, photo_at');
    if (markErr) throw markErr;
    if (!data?.length) { // khách vừa bị xóa trong lúc gửi
      await remove(id);
      return res.status(404).json({ error: 'Không thấy khách này.' });
    }
    res.json(data[0]);
  } catch (err) {
    console.error('[customers] Không lưu được ảnh:', err.message);
    res.status(503).json({ error: 'Chưa lưu được ảnh.' });
  }
}

// GET /customers/:id/photo
async function read(req, res) {
  const { data, error } = /^[\w-]+$/.test(req.params.id) ? await files().download(fileOf(req.params.id)) : {};
  if (error || !data) return res.status(404).json({ error: 'Không có ảnh.' });
  res.type('image/jpeg').send(Buffer.from(await data.arrayBuffer()));
}

// Xóa khách xong thì xóa ảnh. Khách đã xóa rồi nên lỗi ở đây chỉ ghi lại; ảnh còn sót vẫn nằm trong kho riêng
async function remove(id) {
  const { error } = await files().remove([fileOf(id)]).catch(err => ({ error: err }));
  if (error) console.warn(`[customers] Chưa xóa được ảnh ${fileOf(id)}:`, error.message);
}

module.exports = { MAX_BYTES, read, readBody, remove, save };
