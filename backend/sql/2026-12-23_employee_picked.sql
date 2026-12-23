-- Ghi nhận "nhân viên / admin đã chọn người phục vụ" (#52, docs/booking-rules.md › "Who picked the therapist").
-- Check-in từ Home luôn hỏi nhân viên, trừ khi người đang xếp do nhân viên / admin chọn. Cột này nhớ điều đó.
--
-- File này CHỈ thêm 1 cột: bookings.employee_picked (true = nhân viên / admin chọn; false = tự xếp, hoặc chưa rõ).
-- Mọi lịch đang có nhận giá trị false (không biết ai chọn) → check-in hỏi lại 1 lần.
--
-- AN TOÀN:
--  - Cả file nằm trong 1 transaction (BEGIN … COMMIT): lỗi ở bất kỳ bước nào → không có gì được áp dụng.
--  - KHÔNG sửa / xóa dòng nào, KHÔNG đổi cột có sẵn, KHÔNG đổi hàm booking_guard_write (hàm ghi theo cột được gửi lên).
--  - Chạy lại nhiều lần vẫn an toàn (IF NOT EXISTS). Code cũ và code mới đều chạy được trước và sau khi chạy file.
--  - Chờ khóa bảng tối đa 5 giây; bảng đang bận thì báo lỗi và không làm gì → chạy lại sau.
--
-- CHẠY THỬ (không lưu gì): đổi dòng COMMIT cuối file thành ROLLBACK rồi Run. Không báo lỗi → đổi lại COMMIT, Run thật.
-- GỠ: chạy khối "ROLLBACK SCRIPT" ở cuối file.

BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS employee_picked boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.bookings.employee_picked IS
  'true = nhân viên / admin chọn người phục vụ; false = tự xếp hoặc chưa rõ. Chỉ backend ghi, qua booking_guard_write.';

-- Tự kiểm tra: cột đúng kiểu, hàm ghi lịch vẫn chạy — nếu không, cả file bị hủy
DO $$
BEGIN
  IF coalesce((SELECT data_type FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'bookings' AND column_name = 'employee_picked'), '?') <> 'boolean' THEN
    RAISE EXCEPTION 'bookings.employee_picked không phải boolean — dừng lại, báo Claude kiểm tra';
  END IF;
  IF public.booking_guard_write('{}'::jsonb) <> '{"ok": true, "ids": []}'::jsonb THEN
    RAISE EXCEPTION 'booking_guard_write tự kiểm tra thất bại';
  END IF;
END $$;

NOTIFY pgrst, 'reload schema'; -- để API của Supabase thấy cột mới ngay

COMMIT;

-- Kiểm tra sau khi chạy (phải trả 1 dòng: boolean | false):
--   SELECT data_type, column_default FROM information_schema.columns
--   WHERE table_schema = 'public' AND table_name = 'bookings' AND column_name = 'employee_picked';

-- ===========================================================================
-- ROLLBACK SCRIPT — chỉ chạy khi muốn GỠ file này: bỏ dấu "-- " đầu mỗi dòng từ BEGIN tới COMMIT bên dưới rồi Run.
-- Mất ghi nhận ai đã chọn; lịch, giờ, nhân viên, giường không đổi. Backend vẫn chạy, check-in từ Home sẽ luôn hỏi.
--
-- BEGIN;
-- ALTER TABLE public.bookings DROP COLUMN IF EXISTS employee_picked;
-- NOTIFY pgrst, 'reload schema';
-- COMMIT;
