-- Ảnh khách (#56, docs/booking-rules.md › "Customer photo").
--
-- File này CHỈ thêm 2 thứ:
--  1. Cột customers.photo_at (giờ lưu ảnh; trống = khách chưa có ảnh). Mọi khách đang có: trống.
--  2. Kho ảnh riêng "customer-photos" trong Supabase Storage: mỗi khách một file <mã khách>.jpg, chỉ JPEG, tối đa 512 KB.
--     Kho không công khai, không có đường link: chỉ backend đọc / ghi được, và backend chỉ đưa ảnh cho người đã đăng nhập.
--
-- AN TOÀN:
--  - Cả file nằm trong 1 transaction (BEGIN … COMMIT): lỗi ở bất kỳ bước nào → không có gì được áp dụng.
--  - KHÔNG sửa / xóa khách nào, KHÔNG đổi cột có sẵn, KHÔNG đổi hàm search_customers.
--  - Chạy lại nhiều lần vẫn an toàn. Code cũ và code mới đều chạy được trước và sau khi chạy file;
--    chưa chạy file thì khách vẫn lưu như thường, chỉ ảnh là báo chưa lưu được.
--  - Chờ khóa bảng tối đa 5 giây; bảng đang bận thì báo lỗi và không làm gì → chạy lại sau.
--
-- CHẠY THỬ (không lưu gì): đổi dòng COMMIT cuối file thành ROLLBACK rồi Run. Không báo lỗi → đổi lại COMMIT, Run thật.
-- GỠ: xem khối "ROLLBACK SCRIPT" ở cuối file.

BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS photo_at timestamptz;
COMMENT ON COLUMN public.customers.photo_at IS
  'Giờ lưu ảnh khách; trống = chưa có ảnh. Ảnh nằm ở Storage customer-photos/<id>.jpg. Chỉ backend ghi.';

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('customer-photos', 'customer-photos', false, 524288, ARRAY['image/jpeg'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Tự kiểm tra: sai một điều thì cả file bị hủy
DO $$
DECLARE
  f regprocedure := to_regprocedure('public.search_customers(text, integer)');
BEGIN
  IF coalesce((SELECT data_type FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'customers' AND column_name = 'photo_at'), '?') <> 'timestamp with time zone' THEN
    RAISE EXCEPTION 'customers.photo_at không đúng kiểu — dừng lại, báo Claude kiểm tra';
  END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'storage.objects'::regclass) THEN
    RAISE EXCEPTION 'Storage chưa bật khóa theo dòng (RLS) — dừng lại, báo Claude kiểm tra';
  END IF;
  -- Một quyền đọc / ghi chung cho mọi kho sẽ mở luôn kho này
  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects'
      AND roles && ARRAY['public', 'anon', 'authenticated']::name[]
      AND coalesce(qual, '') || coalesce(with_check, '') !~ 'bucket_id') THEN
    RAISE EXCEPTION 'Đang có quyền Storage chung cho mọi kho, ảnh khách sẽ không riêng tư — dừng lại, báo Claude kiểm tra';
  END IF;
  -- Ô tìm khách dùng hàm này: phải còn chạy, và phải trả luôn cột mới thì danh sách tìm mới có ảnh
  IF f IS NULL THEN
    RAISE EXCEPTION 'Không thấy hàm search_customers(text, integer) — dừng lại, báo Claude kiểm tra';
  END IF;
  PERFORM * FROM public.search_customers(q => 'a', max_rows => 1);
  IF (SELECT prorettype FROM pg_proc WHERE oid = f) <> 'public.customers'::regtype THEN
    RAISE EXCEPTION 'search_customers không trả nguyên dòng customers nên sẽ thiếu ảnh — dừng lại, báo Claude kiểm tra';
  END IF;
END $$;

NOTIFY pgrst, 'reload schema'; -- để API của Supabase thấy cột mới ngay

COMMIT;

-- Kiểm tra sau khi chạy (phải trả 1 dòng: customer-photos | false | 524288 | {image/jpeg}):
--   SELECT id, public, file_size_limit, allowed_mime_types FROM storage.buckets WHERE id = 'customer-photos';

-- ===========================================================================
-- ROLLBACK SCRIPT — chỉ khi muốn GỠ file này. MẤT hết ảnh khách đã lưu; tên, số điện thoại, lịch không đổi.
-- Backend vẫn chạy: khách mới lưu như thường, chỉ ảnh là báo chưa lưu được.
--
-- Bước 1. Bỏ dấu "-- " đầu mỗi dòng từ BEGIN tới COMMIT bên dưới rồi Run.
-- BEGIN;
-- SET LOCAL lock_timeout = '5s';
-- ALTER TABLE public.customers DROP COLUMN IF EXISTS photo_at;
-- NOTIFY pgrst, 'reload schema';
-- COMMIT;
--
-- Bước 2. Supabase › Storage › customer-photos › Empty bucket, rồi Delete bucket.
--   (Phải làm ở màn Storage: xóa bằng SQL không xóa được file thật.)
