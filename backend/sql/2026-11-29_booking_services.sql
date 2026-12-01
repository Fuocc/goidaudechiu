-- Nhiều dịch vụ trong một lịch (spec #36, ticket #37, ADR 0002).
-- Một Booking giữ DANH SÁCH dịch vụ có thứ tự (làm nối tiếp, cùng NV, cùng giường). Mỗi dòng chốt giá và
-- thời lượng lúc chọn. bookings.service_id vẫn giữ và luôn = dịch vụ đầu tiên (web, availability, code cũ vẫn chạy).
--
-- File này:
--   1) tạo bảng booking_services (+ index, RLS bật, không policy → chỉ backend service_role đọc / ghi),
--   2) chép 1 dòng cho mọi lịch đang có (dịch vụ = service_id, giá = total_price, thời lượng = giờ kết thúc − giờ bắt đầu),
--   3) cập nhật booking_guard_write (và luôn giữ bookings.service_id = dịch vụ đầu tiên) để ghi danh sách dịch vụ CÙNG transaction với lịch:
--        - insert có "_services": [{ service_id, price, duration_minutes }] → ghi đúng danh sách đó (theo thứ tự),
--        - insert KHÔNG có "_services" (code cũ) → tự ghi 1 dòng từ service_id,
--        - update có "services": [...] → thay cả danh sách,
--        - update đổi service_id mà KHÔNG có "services" (code cũ) → thay bằng 1 dòng từ service_id mới.
--      Payload cũ vẫn chạy y như trước → chạy file này TRƯỚC khi deploy code mới là an toàn.
--
-- AN TOÀN:
--  - Cả file nằm trong 1 transaction (BEGIN … COMMIT): lỗi ở bất kỳ bước nào → không có gì được áp dụng.
--  - KHÔNG sửa / xóa dòng nào của bookings, KHÔNG đổi cột nào của bảng có sẵn. Chỉ thêm bảng mới + thay 1 hàm.
--  - Chạy lại nhiều lần vẫn an toàn (IF NOT EXISTS / CREATE OR REPLACE; bước chép bỏ qua lịch đã có dòng).
--
-- CHẠY THỬ (không lưu gì): đổi dòng COMMIT cuối file thành ROLLBACK rồi Run. Không báo lỗi → đổi lại COMMIT, Run thật.
-- GỠ: chạy khối "ROLLBACK SCRIPT" ở cuối file (xóa bảng mới, trả booking_guard_write về bản 2026-10-19).

BEGIN;

-- 0) Kiểm tra kiểu cột trước khi tạo khóa ngoại — sai thì dừng, không làm gì
DO $$
BEGIN
  IF coalesce((SELECT data_type FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'bookings' AND column_name = 'id'), '?') <> 'uuid'
  OR coalesce((SELECT data_type FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'services' AND column_name = 'id'), '?') <> 'uuid' THEN
    RAISE EXCEPTION 'bookings.id / services.id không phải uuid — dừng lại, báo Claude kiểm tra';
  END IF;
  IF to_regprocedure('public.booking_guard_write(jsonb)') IS NULL THEN
    RAISE EXCEPTION 'Chưa có booking_guard_write — chạy file 2026-10-19_booking_guard.sql trước';
  END IF;
END $$;

-- 1) Bảng
CREATE TABLE IF NOT EXISTS public.booking_services (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id       uuid NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  service_id       uuid NOT NULL REFERENCES public.services(id),
  position         integer NOT NULL CHECK (position >= 0),
  price            numeric NOT NULL DEFAULT 0,
  duration_minutes integer NOT NULL CHECK (duration_minutes > 0),
  created_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (booking_id, position)
);
CREATE INDEX IF NOT EXISTS booking_services_service_id_idx ON public.booking_services (service_id);
ALTER TABLE public.booking_services ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.booking_services FROM anon, authenticated;

-- 2) Chép 1 dòng cho mọi lịch đang có (bỏ qua lịch không có service_id hoặc đã có dòng)
INSERT INTO public.booking_services (booking_id, service_id, position, price, duration_minutes)
SELECT b.id, b.service_id, 0,
       coalesce(b.total_price, s.price, 0),
       CASE WHEN b.end_time > b.start_time
            THEN public.booking_guard_min(b.end_time) - public.booking_guard_min(b.start_time)
            ELSE coalesce(nullif(s.duration_minutes, 0), 60) END
FROM public.bookings b
JOIN public.services s ON s.id = b.service_id
WHERE NOT EXISTS (SELECT 1 FROM public.booking_services x WHERE x.booking_id = b.id);

-- 3) Hàm phụ: thay danh sách dịch vụ của 1 lịch.
--    list = [{ service_id, price?, duration_minutes? }] theo thứ tự; thiếu giá / thời lượng → lấy từ services.
--    Danh sách rỗng / null + fallback_service → 1 dòng từ dịch vụ đó (thời lượng = fallback_minutes nếu > 0).
CREATE OR REPLACE FUNCTION public.booking_services_replace(p_booking uuid, list jsonb, fallback_service uuid, fallback_price numeric, fallback_minutes integer)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  DELETE FROM booking_services WHERE booking_id = p_booking;
  IF list IS NOT NULL AND jsonb_typeof(list) = 'array' AND jsonb_array_length(list) > 0 THEN
    INSERT INTO booking_services (booking_id, service_id, position, price, duration_minutes)
    SELECT p_booking, (e.v->>'service_id')::uuid, (e.i - 1)::integer,
           coalesce((e.v->>'price')::numeric, s.price, 0),
           coalesce(nullif((e.v->>'duration_minutes')::integer, 0), nullif(s.duration_minutes, 0), 60)
    FROM jsonb_array_elements(list) WITH ORDINALITY AS e(v, i)
    JOIN services s ON s.id = (e.v->>'service_id')::uuid
    ORDER BY e.i;
    IF (SELECT count(*) FROM booking_services WHERE booking_id = p_booking) <> jsonb_array_length(list) THEN
      RAISE EXCEPTION 'booking_services: có dịch vụ không tồn tại trong danh sách %', list;
    END IF;
    -- bookings.service_id luôn = dịch vụ đầu tiên
    UPDATE bookings SET service_id = (list->0->>'service_id')::uuid
    WHERE id = p_booking AND service_id IS DISTINCT FROM (list->0->>'service_id')::uuid;
  ELSIF list IS NOT NULL AND fallback_service IS NULL THEN
    RAISE EXCEPTION 'booking_services: lịch phải có ít nhất 1 dịch vụ';
  ELSIF fallback_service IS NOT NULL THEN
    INSERT INTO booking_services (booking_id, service_id, position, price, duration_minutes)
    SELECT p_booking, s.id, 0, coalesce(fallback_price, s.price, 0),
           coalesce(nullif(fallback_minutes, 0), nullif(s.duration_minutes, 0), 60)
    FROM services s WHERE s.id = fallback_service;
  END IF;
END;
$$;

-- 4) booking_guard_write: như bản 2026-10-19, thêm ghi danh sách dịch vụ (xem đầu file).
--    Khóa có tiền tố "_" trong insert không phải cột → không đưa vào câu INSERT.
CREATE OR REPLACE FUNCTION public.booking_guard_write(p jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  d date;
  chk jsonb;
  r jsonb;
  cols text;
  sets text;
  new_id uuid;
  ids uuid[] := '{}';
  conflicts jsonb := '[]'::jsonb;
  excl uuid[];
  s_min integer;
  e_min integer;
  buf integer;
  row_b bookings;
BEGIN
  -- 1) Khóa theo ngày, thứ tự cố định
  FOR d IN
    SELECT DISTINCT x::date FROM jsonb_array_elements_text(coalesce(p->'lock_dates', '[]'::jsonb)) x ORDER BY 1
  LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended('booking_guard:' || d::text, 0));
  END LOOP;

  excl := coalesce(
    (SELECT array_agg(x::uuid) FROM jsonb_array_elements_text(coalesce(p->'exclude_ids', '[]'::jsonb)) x),
    '{}'::uuid[]);

  -- 2) Kiểm tra lại sau khi đã khóa
  FOR chk IN SELECT * FROM jsonb_array_elements(coalesce(p->'checks', '[]'::jsonb))
  LOOP
    s_min := booking_guard_min((chk->>'start_time')::time);
    e_min := booking_guard_min((chk->>'end_time')::time);
    buf := coalesce((chk->>'employee_buffer')::integer, 0);

    IF nullif(chk->>'employee_id', '') IS NOT NULL THEN
      conflicts := conflicts || coalesce((
        SELECT jsonb_agg(jsonb_build_object(
          'type', 'employee_busy', 'ref', chk->'ref', 'id', b.id, 'employee_id', b.employee_id,
          'customer_name', coalesce(b.temporary_name, c.name, 'Khách'),
          'start_time', to_char(b.start_time, 'HH24:MI'), 'end_time', to_char(b.end_time, 'HH24:MI')))
        FROM bookings b LEFT JOIN customers c ON c.id = b.customer_id
        WHERE b.booking_date = (chk->>'date')::date
          AND b.employee_id = (chk->>'employee_id')::uuid
          AND b.status <> 'cancelled'
          AND b.id <> ALL (excl)
          AND NOT booking_guard_hold_expired(b)
          AND s_min < booking_guard_min(b.end_time) + buf
          AND booking_guard_min(b.start_time) < e_min
      ), '[]'::jsonb);
    END IF;

    IF nullif(chk->>'bed_id', '') IS NOT NULL THEN
      conflicts := conflicts || coalesce((
        SELECT jsonb_agg(jsonb_build_object(
          'type', 'bed_busy', 'ref', chk->'ref', 'id', b.id, 'bed_id', b.bed_id,
          'customer_name', coalesce(b.temporary_name, c.name, 'Khách'),
          'start_time', to_char(b.start_time, 'HH24:MI'), 'end_time', to_char(b.end_time, 'HH24:MI')))
        FROM bookings b LEFT JOIN customers c ON c.id = b.customer_id
        WHERE b.booking_date = (chk->>'date')::date
          AND b.bed_id = (chk->>'bed_id')::uuid
          AND b.status <> 'cancelled'
          AND b.id <> ALL (excl)
          AND NOT booking_guard_hold_expired(b)
          AND s_min < booking_guard_min(b.end_time)
          AND booking_guard_min(b.start_time) < e_min
      ), '[]'::jsonb);
    END IF;
  END LOOP;

  IF jsonb_array_length(conflicts) > 0 THEN
    RETURN jsonb_build_object('ok', false, 'conflicts', conflicts);
  END IF;

  -- 3) Ghi lịch: chỉ các cột được gửi lên; khóa bắt đầu bằng "_" không phải cột
  FOR r IN SELECT * FROM jsonb_array_elements(coalesce(p->'inserts', '[]'::jsonb))
  LOOP
    SELECT string_agg(format('%I', k), ', ') INTO cols FROM jsonb_object_keys(r) k WHERE left(k, 1) <> '_';
    EXECUTE format('INSERT INTO bookings (%s) SELECT %s FROM jsonb_populate_record(NULL::bookings, $1) RETURNING *', cols, cols)
      USING r INTO row_b;
    new_id := row_b.id;
    ids := ids || new_id;
    PERFORM booking_services_replace(new_id, r->'_services', row_b.service_id, row_b.total_price,
      CASE WHEN row_b.end_time > row_b.start_time
           THEN booking_guard_min(row_b.end_time) - booking_guard_min(row_b.start_time) END);
  END LOOP;

  FOR r IN SELECT * FROM jsonb_array_elements(coalesce(p->'updates', '[]'::jsonb))
  LOOP
    SELECT string_agg(format('%1$I = src.%1$I', k), ', ') INTO sets FROM jsonb_object_keys(r->'set') k;
    IF sets IS NULL AND r->'services' IS NULL THEN CONTINUE; END IF;
    IF sets IS NOT NULL THEN
      EXECUTE format('UPDATE bookings b SET %s FROM jsonb_populate_record(NULL::bookings, $1) src WHERE b.id = $2', sets)
        USING r->'set', (r->>'id')::uuid;
    END IF;
    IF r->'services' IS NOT NULL THEN
      PERFORM booking_services_replace((r->>'id')::uuid, r->'services', NULL, NULL, NULL);
    ELSIF (r->'set') ? 'service_id' THEN
      SELECT * INTO row_b FROM bookings WHERE id = (r->>'id')::uuid;
      PERFORM booking_services_replace(row_b.id, NULL, row_b.service_id, row_b.total_price,
        CASE WHEN row_b.end_time > row_b.start_time
             THEN booking_guard_min(row_b.end_time) - booking_guard_min(row_b.start_time) END);
    END IF;
    ids := ids || (r->>'id')::uuid;
  END LOOP;

  RETURN jsonb_build_object('ok', true, 'ids', to_jsonb(ids));
END;
$$;

-- Chỉ backend (service_role) được gọi
REVOKE ALL ON FUNCTION public.booking_guard_write(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.booking_services_replace(uuid, jsonb, uuid, numeric, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.booking_guard_write(jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.booking_services_replace(uuid, jsonb, uuid, numeric, integer) TO service_role;

COMMIT;

-- ===========================================================================
-- ROLLBACK SCRIPT — chỉ chạy khi muốn GỠ file này: bỏ dấu "-- " đầu mỗi dòng từ BEGIN tới COMMIT bên dưới rồi Run.
-- Xóa bảng booking_services (mất danh sách dịch vụ đã lưu; bookings.service_id vẫn còn dịch vụ đầu tiên)
-- và trả booking_guard_write về đúng bản 2026-10-19. Không đụng dòng nào của bookings.
--
-- BEGIN;
-- CREATE OR REPLACE FUNCTION public.booking_guard_write(p jsonb)
-- RETURNS jsonb
-- LANGUAGE plpgsql
-- SECURITY INVOKER
-- SET search_path = public
-- AS $$
-- DECLARE
--   d date;
--   chk jsonb;
--   r jsonb;
--   cols text;
--   sets text;
--   new_id uuid;
--   ids uuid[] := '{}';
--   conflicts jsonb := '[]'::jsonb;
--   excl uuid[];
--   s_min integer;
--   e_min integer;
--   buf integer;
-- BEGIN
--   -- 1) Khóa theo ngày, thứ tự cố định
--   FOR d IN
--     SELECT DISTINCT x::date FROM jsonb_array_elements_text(coalesce(p->'lock_dates', '[]'::jsonb)) x ORDER BY 1
--   LOOP
--     PERFORM pg_advisory_xact_lock(hashtextextended('booking_guard:' || d::text, 0));
--   END LOOP;
--
--   excl := coalesce(
--     (SELECT array_agg(x::uuid) FROM jsonb_array_elements_text(coalesce(p->'exclude_ids', '[]'::jsonb)) x),
--     '{}'::uuid[]);
--
--   -- 2) Kiểm tra lại sau khi đã khóa
--   FOR chk IN SELECT * FROM jsonb_array_elements(coalesce(p->'checks', '[]'::jsonb))
--   LOOP
--     s_min := booking_guard_min((chk->>'start_time')::time);
--     e_min := booking_guard_min((chk->>'end_time')::time);
--     buf := coalesce((chk->>'employee_buffer')::integer, 0);
--
--     IF nullif(chk->>'employee_id', '') IS NOT NULL THEN
--       conflicts := conflicts || coalesce((
--         SELECT jsonb_agg(jsonb_build_object(
--           'type', 'employee_busy', 'ref', chk->'ref', 'id', b.id, 'employee_id', b.employee_id,
--           'customer_name', coalesce(b.temporary_name, c.name, 'Khách'),
--           'start_time', to_char(b.start_time, 'HH24:MI'), 'end_time', to_char(b.end_time, 'HH24:MI')))
--         FROM bookings b LEFT JOIN customers c ON c.id = b.customer_id
--         WHERE b.booking_date = (chk->>'date')::date
--           AND b.employee_id = (chk->>'employee_id')::uuid
--           AND b.status <> 'cancelled'
--           AND b.id <> ALL (excl)
--           AND NOT booking_guard_hold_expired(b)
--           AND s_min < booking_guard_min(b.end_time) + buf
--           AND booking_guard_min(b.start_time) < e_min
--       ), '[]'::jsonb);
--     END IF;
--
--     IF nullif(chk->>'bed_id', '') IS NOT NULL THEN
--       conflicts := conflicts || coalesce((
--         SELECT jsonb_agg(jsonb_build_object(
--           'type', 'bed_busy', 'ref', chk->'ref', 'id', b.id, 'bed_id', b.bed_id,
--           'customer_name', coalesce(b.temporary_name, c.name, 'Khách'),
--           'start_time', to_char(b.start_time, 'HH24:MI'), 'end_time', to_char(b.end_time, 'HH24:MI')))
--         FROM bookings b LEFT JOIN customers c ON c.id = b.customer_id
--         WHERE b.booking_date = (chk->>'date')::date
--           AND b.bed_id = (chk->>'bed_id')::uuid
--           AND b.status <> 'cancelled'
--           AND b.id <> ALL (excl)
--           AND NOT booking_guard_hold_expired(b)
--           AND s_min < booking_guard_min(b.end_time)
--           AND booking_guard_min(b.start_time) < e_min
--       ), '[]'::jsonb);
--     END IF;
--   END LOOP;
--
--   IF jsonb_array_length(conflicts) > 0 THEN
--     RETURN jsonb_build_object('ok', false, 'conflicts', conflicts);
--   END IF;
--
--   -- 3) Ghi: chỉ các cột được gửi lên (cột không gửi giữ DEFAULT khi insert / giữ nguyên khi update)
--   FOR r IN SELECT * FROM jsonb_array_elements(coalesce(p->'inserts', '[]'::jsonb))
--   LOOP
--     SELECT string_agg(format('%I', k), ', ') INTO cols FROM jsonb_object_keys(r) k;
--     EXECUTE format('INSERT INTO bookings (%s) SELECT %s FROM jsonb_populate_record(NULL::bookings, $1) RETURNING id', cols, cols)
--       USING r INTO new_id;
--     ids := ids || new_id;
--   END LOOP;
--
--   FOR r IN SELECT * FROM jsonb_array_elements(coalesce(p->'updates', '[]'::jsonb))
--   LOOP
--     SELECT string_agg(format('%1$I = src.%1$I', k), ', ') INTO sets FROM jsonb_object_keys(r->'set') k;
--     IF sets IS NULL THEN CONTINUE; END IF;
--     EXECUTE format('UPDATE bookings b SET %s FROM jsonb_populate_record(NULL::bookings, $1) src WHERE b.id = $2', sets)
--       USING r->'set', (r->>'id')::uuid;
--     ids := ids || (r->>'id')::uuid;
--   END LOOP;
--
--   RETURN jsonb_build_object('ok', true, 'ids', to_jsonb(ids));
-- END;
-- $$;
-- REVOKE ALL ON FUNCTION public.booking_guard_write(jsonb) FROM PUBLIC, anon, authenticated;
-- GRANT EXECUTE ON FUNCTION public.booking_guard_write(jsonb) TO service_role;
-- DROP FUNCTION IF EXISTS public.booking_services_replace(uuid, jsonb, uuid, numeric, integer);
-- DROP TABLE IF EXISTS public.booking_services;
-- COMMIT;
