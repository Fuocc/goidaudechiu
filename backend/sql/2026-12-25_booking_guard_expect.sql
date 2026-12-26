-- Check-in chỉ được ghi khi lịch còn đang chờ (docs/booking-rules.md › "Check-in from Home").
-- Hai lần check-in cùng một khách (mạng chậm, bấm lại) không được đặt lại giờ bắt đầu, và không được kéo lịch đã xong / đã hủy về "Đã tới".
--
-- File này CHỈ thay hàm booking_guard_write: như bản 2026-11-29, thêm khóa tùy chọn "expect" trong lệnh gửi lên:
--   "expect": [{ "id": uuid, "statuses": ["pending", "confirmed"],
--                "booking_date": "YYYY-MM-DD", "employee_id": uuid | null, "branch_id": uuid, "start_time": "HH:MM", "end_time": "HH:MM" }]
--   (các khóa từ booking_date trở đi là tùy chọn: khóa nào được gửi thì mới so khóa đó)
-- Trong cùng transaction với lần ghi, hàm khóa từng lịch đó rồi so trạng thái và các khóa được gửi. So cả nhân viên, chi nhánh, giờ (26/12):
-- người khác vừa đổi nhân viên thì check-in không được ghi theo kết quả kiểm tra trùng của nhân viên cũ. Một lịch đã khác → KHÔNG ghi gì, trả
--   { "ok": false, "conflicts": [], "stale": [{ "id", "status" }] }   (status null = lịch không còn)
-- Không gửi "expect" → chạy y như trước.
-- Gửi { "guard_version": true } → trả { "ok": true, "ids": [], "guard_version": 2 }, không ghi gì: code hỏi trước để biết database đã so đủ chưa.
--
-- AN TOÀN:
--  - Hàm đang chạy không phải bản 2026-11-29 (có thay đổi khác) → file tự dừng, không đổi gì.
--  - Cả file nằm trong 1 transaction (BEGIN … COMMIT): lỗi ở bất kỳ bước nào → không có gì được áp dụng.
--  - KHÔNG đổi bảng, KHÔNG sửa / xóa dòng nào. Chạy lại nhiều lần vẫn an toàn (CREATE OR REPLACE).
--  - Code đang chạy không gửi "expect" → chạy file này TRƯỚC khi deploy code mới là an toàn, không đổi hành vi nào.
--    Bản đầu của file này (25/12, chỉ so trạng thái + ngày) đã lỡ chạy → cứ chạy bản này đè lên, vẫn an toàn.
--    Deploy code mới mà chưa chạy file → code mới từ chối mọi check-in (không ghi gì) cho tới khi file được chạy.
--
-- CHẠY THỬ (không lưu gì): đổi dòng COMMIT cuối file thành ROLLBACK rồi Run. Không báo lỗi → đổi lại COMMIT, Run thật.
-- GỠ: chạy khối "ROLLBACK SCRIPT" ở cuối file (trả hàm về bản 2026-11-29).

BEGIN;
SET LOCAL lock_timeout = '5s';

-- Dừng nếu hàm đang chạy không phải bản mà file này sửa từ đó (2026-11-29), để không đè mất thay đổi khác.
-- So nội dung hàm, bỏ qua chú thích và khoảng trắng. Bản của chính file này cũng được nhận → chạy lại vẫn an toàn.
DO $$
DECLARE
  live text;
BEGIN
  IF to_regprocedure('public.booking_services_replace(uuid, jsonb, uuid, numeric, integer)') IS NULL
     OR to_regprocedure('public.booking_guard_write(jsonb)') IS NULL THEN
    RAISE EXCEPTION 'Chưa chạy 2026-11-29_booking_services.sql — dừng lại, báo Claude kiểm tra';
  END IF;
  SELECT md5(regexp_replace(regexp_replace(prosrc, '--[^\n]*', '', 'g'), '\s+', '', 'g')) INTO live
    FROM pg_proc WHERE oid = 'public.booking_guard_write(jsonb)'::regprocedure;
  IF live NOT IN (
    '835d771d967a4abb318bbae89836ae4e', -- bản 2026-11-29
    '06fc1ace83a1e0b67723355b1290d5d3', -- bản đầu của file này (25/12)
    '885c8e9058cfaef0166094a6878d30ab'  -- bản của file này
  ) THEN
    RAISE EXCEPTION 'booking_guard_write đang chạy không phải bản 2026-11-29 (mã %) — dừng lại, chưa đổi gì, báo Claude kiểm tra', live;
  END IF;
END $$;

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
  stale jsonb := '[]'::jsonb;
BEGIN
  -- 0) Chỉ hỏi phiên bản, không ghi gì (bản cũ không hiểu khóa này nên không trả guard_version)
  IF p ? 'guard_version' THEN
    RETURN jsonb_build_object('ok', true, 'ids', '[]'::jsonb, 'guard_version', 2);
  END IF;

  -- 1) Khóa theo ngày, thứ tự cố định
  FOR d IN
    SELECT DISTINCT x::date FROM jsonb_array_elements_text(coalesce(p->'lock_dates', '[]'::jsonb)) x ORDER BY 1
  LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended('booking_guard:' || d::text, 0));
  END LOOP;

  -- 1b) Lịch phải còn đúng như người gọi thấy (check-in): giữ khóa dòng tới hết lần ghi, một lịch đã khác thì không ghi gì
  FOR r IN
    SELECT e.v FROM jsonb_array_elements(coalesce(p->'expect', '[]'::jsonb)) AS e(v) ORDER BY e.v->>'id'
  LOOP
    SELECT * INTO row_b FROM bookings WHERE id = (r->>'id')::uuid FOR UPDATE;
    IF NOT FOUND THEN
      stale := stale || jsonb_build_array(jsonb_build_object('id', r->'id', 'status', NULL));
    ELSIF NOT coalesce((r->'statuses') ? row_b.status::text, false)
       OR (r ? 'booking_date' AND row_b.booking_date IS DISTINCT FROM (r->>'booking_date')::date)
       OR (r ? 'employee_id' AND row_b.employee_id IS DISTINCT FROM (r->>'employee_id')::uuid)
       OR (r ? 'branch_id' AND row_b.branch_id IS DISTINCT FROM (r->>'branch_id')::uuid)
       OR (r ? 'start_time' AND row_b.start_time IS DISTINCT FROM (r->>'start_time')::time)
       OR (r ? 'end_time' AND row_b.end_time IS DISTINCT FROM (r->>'end_time')::time) THEN
      stale := stale || jsonb_build_array(jsonb_build_object('id', r->'id', 'status', row_b.status::text));
    END IF;
  END LOOP;
  IF jsonb_array_length(stale) > 0 THEN
    RETURN jsonb_build_object('ok', false, 'conflicts', '[]'::jsonb, 'stale', stale);
  END IF;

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
GRANT EXECUTE ON FUNCTION public.booking_guard_write(jsonb) TO service_role;

-- Tự kiểm tra, không ghi dòng nào: lệnh trống vẫn chạy; lịch không tồn tại → bị từ chối. Sai thì cả file bị hủy
DO $$
BEGIN
  IF public.booking_guard_write('{}'::jsonb) <> '{"ok": true, "ids": []}'::jsonb THEN
    RAISE EXCEPTION 'booking_guard_write tự kiểm tra thất bại (lệnh trống)';
  END IF;
  IF public.booking_guard_write('{"expect": [{"id": "00000000-0000-0000-0000-000000000000", "statuses": ["confirmed"]}]}'::jsonb)
     <> '{"ok": false, "conflicts": [], "stale": [{"id": "00000000-0000-0000-0000-000000000000", "status": null}]}'::jsonb THEN
    RAISE EXCEPTION 'booking_guard_write tự kiểm tra thất bại (expect)';
  END IF;
  IF public.booking_guard_write('{"guard_version": true}'::jsonb) <> '{"ok": true, "ids": [], "guard_version": 2}'::jsonb THEN
    RAISE EXCEPTION 'booking_guard_write tự kiểm tra thất bại (guard_version)';
  END IF;
END $$;

COMMIT;

-- ===========================================================================
-- ROLLBACK SCRIPT — chỉ chạy khi muốn GỠ file này: bỏ dấu "-- " đầu mỗi dòng từ BEGIN tới COMMIT bên dưới rồi Run.
-- Gỡ code mới (bản gửi "expect") TRƯỚC khi gỡ hàm: hàm cũ không hiểu "expect" nên code mới sẽ từ chối mọi check-in.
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
--   row_b bookings;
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
--   -- 3) Ghi lịch: chỉ các cột được gửi lên; khóa bắt đầu bằng "_" không phải cột
--   FOR r IN SELECT * FROM jsonb_array_elements(coalesce(p->'inserts', '[]'::jsonb))
--   LOOP
--     SELECT string_agg(format('%I', k), ', ') INTO cols FROM jsonb_object_keys(r) k WHERE left(k, 1) <> '_';
--     EXECUTE format('INSERT INTO bookings (%s) SELECT %s FROM jsonb_populate_record(NULL::bookings, $1) RETURNING *', cols, cols)
--       USING r INTO row_b;
--     new_id := row_b.id;
--     ids := ids || new_id;
--     PERFORM booking_services_replace(new_id, r->'_services', row_b.service_id, row_b.total_price,
--       CASE WHEN row_b.end_time > row_b.start_time
--            THEN booking_guard_min(row_b.end_time) - booking_guard_min(row_b.start_time) END);
--   END LOOP;
--
--   FOR r IN SELECT * FROM jsonb_array_elements(coalesce(p->'updates', '[]'::jsonb))
--   LOOP
--     SELECT string_agg(format('%1$I = src.%1$I', k), ', ') INTO sets FROM jsonb_object_keys(r->'set') k;
--     IF sets IS NULL AND r->'services' IS NULL THEN CONTINUE; END IF;
--     IF sets IS NOT NULL THEN
--       EXECUTE format('UPDATE bookings b SET %s FROM jsonb_populate_record(NULL::bookings, $1) src WHERE b.id = $2', sets)
--         USING r->'set', (r->>'id')::uuid;
--     END IF;
--     IF r->'services' IS NOT NULL THEN
--       PERFORM booking_services_replace((r->>'id')::uuid, r->'services', NULL, NULL, NULL);
--     ELSIF (r->'set') ? 'service_id' THEN
--       SELECT * INTO row_b FROM bookings WHERE id = (r->>'id')::uuid;
--       PERFORM booking_services_replace(row_b.id, NULL, row_b.service_id, row_b.total_price,
--         CASE WHEN row_b.end_time > row_b.start_time
--              THEN booking_guard_min(row_b.end_time) - booking_guard_min(row_b.start_time) END);
--     END IF;
--     ids := ids || (r->>'id')::uuid;
--   END LOOP;
--
--   RETURN jsonb_build_object('ok', true, 'ids', to_jsonb(ids));
-- END;
-- $$;
-- REVOKE ALL ON FUNCTION public.booking_guard_write(jsonb) FROM PUBLIC, anon, authenticated;
-- GRANT EXECUTE ON FUNCTION public.booking_guard_write(jsonb) TO service_role;
-- COMMIT;
