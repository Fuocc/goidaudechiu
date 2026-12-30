const express = require('express');
const router = express.Router();
const supabase = require('../supabaseClient');
const { saveDayOrder } = require('../lib/staffOrder');

// Get all settings
router.get('/', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('settings')
      .select('*');
    
    if (error) {
      // If table doesn't exist, we might get an error. 
      // In that case, return empty object or default

      return res.json({});
    }
    
    const settings = data.reduce((acc, curr) => {
      acc[curr.key] = curr.value;
      return acc;
    }, {});
    
    res.json(settings);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Update a setting
router.post('/', async (req, res) => {
  try {
    const { key, value } = req.body;
    
    const { data, error } = await supabase
      .from('settings')
      .upsert({ key, value }, { onConflict: 'key' });
    
    if (error) throw error;
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/settings/staff-order — nhân viên kéo đổi thứ tự "Đang rảnh" trên Home, chỉ cho hôm nay (lib/staffOrder.js)
 * Body: { branch_id, date, order: [employee_id], base: rev đang thấy | null }
 * Máy khác vừa đổi → 409 ORDER_CHANGED kèm bản mới nhất (value), không ghi gì.
 */
router.post('/staff-order', async (req, res) => {
  try {
    const { branch_id: branchId, date, order, base } = req.body || {};
    const result = await saveDayOrder(supabase, { branchId, date, order, base });
    if (!result.ok) return res.status(result.status).json({ code: result.code, error: result.error, value: result.value });
    req.app.get('broadcastSSE')?.('staff.order', { branch_id: branchId });
    res.json({ value: result.value });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
