#!/usr/bin/env bash
# Kiểm tra file sql/2026-12-25_booking_guard_expect.sql trên một Postgres CỤC BỘ (không phải Supabase thật).
# Cách chạy: PGHOST=/var/tmp/pgtest PGPORT=54329 PGUSER=postgres bash integration/sql/bookingGuardExpect.local.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
DB=booking_guard_expect_test
FILE=sql/2026-12-25_booking_guard_expect.sql
psql -q -c "DROP DATABASE IF EXISTS $DB" -c "CREATE DATABASE $DB" >/dev/null 2>&1
Q() { psql -q -At -v ON_ERROR_STOP=1 -d "$DB" "$@"; }
fail=0
check() { if [ "$2" == "$3" ]; then echo "ok   $1"; else echo "FAIL $1: muốn [$3], được [$2]"; fail=1; fi; }
A=00000000-0000-0000-0000-00000000000a

Q >/dev/null <<SQL
DO \$\$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role; END IF;
END \$\$;
CREATE TABLE services (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text, price numeric, duration_minutes int);
CREATE TABLE customers (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text);
CREATE TABLE bookings (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), booking_date date, start_time time, end_time time,
  employee_id uuid, branch_id uuid, bed_id uuid, status text DEFAULT 'confirmed', customer_id uuid, temporary_name text,
  service_id uuid REFERENCES services(id), total_price numeric, internal_note text, hold_expires_at timestamptz,
  created_at timestamptz DEFAULT now());
INSERT INTO services (id, name, price, duration_minutes) VALUES ('$A', 'A', 300000, 60);
SQL
stops() { Q -f "$FILE" 2>&1 | grep -c "$1" || true; }
hash() { Q -c "SELECT md5(prosrc) FROM pg_proc WHERE proname = 'booking_guard_write'"; }

Q -f sql/2026-10-19_booking_guard.sql >/dev/null
check "chưa chạy 2026-11-29 → dừng" "$(stops 'Chưa chạy 2026-11-29')" "1"
Q -f sql/2026-11-29_booking_services.sql >/dev/null
OLD=$(hash)
Q -f sql/2026-12-23_employee_picked.sql >/dev/null 2>&1
check "2026-12-23 không đổi hàm (còn đúng bản 2026-11-29)" "$(hash)" "$OLD"

# Hàm đang chạy đã bị sửa khác đi → file dừng, hàm y nguyên
Q >/dev/null <<'SQL'
DO $x$ BEGIN
  EXECUTE replace(pg_get_functiondef('public.booking_guard_write(jsonb)'::regprocedure), 'conflicts jsonb := ', 'them_vao integer; conflicts jsonb := ');
END $x$;
SQL
CHANGED=$(hash)
check "hàm đã bị sửa khác → dừng" "$(stops 'không phải bản 2026-11-29')" "1"
check "hàm đã bị sửa khác → y nguyên" "$(hash)" "$CHANGED"
sed -n '/^CREATE OR REPLACE FUNCTION public.booking_guard_write/,/^\$\$;/p' sql/2026-11-29_booking_services.sql | Q >/dev/null
check "đã trả về bản 2026-11-29" "$(hash)" "$OLD"
# Chú thích / khoảng trắng / xuống dòng kiểu Windows khác → vẫn là cùng một bản
Q >/dev/null <<'SQL'
DO $x$ BEGIN
  EXECUTE replace(pg_get_functiondef('public.booking_guard_write(jsonb)'::regprocedure), E'\n', E' -- ghi chú\r\n');
END $x$;
SQL
Q -f "$FILE" >/dev/null; check "chỉ khác chú thích, khoảng trắng → chạy được" "$?" "0"
NEW=$(hash)
Q -f "$FILE" >/dev/null; check "chạy lại → như cũ" "$(hash)" "$NEW"

add() { Q -c "INSERT INTO bookings (booking_date, start_time, end_time, service_id, temporary_name, status) VALUES ('2026-12-02', '10:00', '11:00', '$A', '$1', '$2') RETURNING id"; }
row() { Q -c "SELECT status || ' ' || to_char(start_time, 'HH24:MI') FROM bookings WHERE id = '$1'"; }
exp() { echo "{\"id\":\"$1\",\"statuses\":[\"pending\",\"confirmed\"],\"booking_date\":\"2026-12-02\"}"; }
upd() { echo "{\"id\":\"$1\",\"set\":{\"status\":\"arrived\",\"start_time\":\"$2\"}}"; }
gw() { Q -c "SELECT booking_guard_write('{\"lock_dates\":[\"2026-12-02\"],$1}'::jsonb)"; }

ID=$(add motkhach confirmed)
check "đang chờ → ghi" "$(gw "\"expect\":[$(exp "$ID")],\"updates\":[$(upd "$ID" 10:05)]" | grep -c '"ok": true')" "1"
check "lần hai → stale kèm trạng thái" "$(gw "\"expect\":[$(exp "$ID")],\"updates\":[$(upd "$ID" 10:30)]")" "{\"ok\": false, \"stale\": [{\"id\": \"$ID\", \"status\": \"arrived\"}], \"conflicts\": []}"
check "lần hai: giữ giờ đầu" "$(row "$ID")" "arrived 10:05"
X=$(add x confirmed); Y=$(add y completed)
gw "\"expect\":[$(exp "$X"),$(exp "$Y")],\"updates\":[$(upd "$X" 10:05),$(upd "$Y" 10:05)]" >/dev/null
check "nhóm có một khách đã đổi → không khách nào được ghi" "$(row "$X"), $(row "$Y")" "confirmed 10:00, completed 10:00"
Q -c "UPDATE bookings SET booking_date = '2026-12-03' WHERE id = '$X'"
gw "\"expect\":[$(exp "$X")],\"updates\":[$(upd "$X" 10:05)]" >/dev/null; check "đã dời ngày → không ghi" "$(row "$X")" "confirmed 10:00"
gw "\"updates\":[$(upd "$Y" 10:05)]" >/dev/null; check "không gửi expect → như trước" "$(row "$Y")" "arrived 10:05"

# NV / chi nhánh / giờ vừa bị người khác đổi → không ghi (26/12); "HH:MM" và "HH:MM:SS" là một; NV trống = null
E1=00000000-0000-0000-0000-0000000000e1; E2=00000000-0000-0000-0000-0000000000e2; B1=00000000-0000-0000-0000-0000000000b1; B2=00000000-0000-0000-0000-0000000000b2
full() { echo "{\"id\":\"$1\",\"statuses\":[\"confirmed\"],\"booking_date\":\"2026-12-02\",\"employee_id\":$2,\"branch_id\":\"$B1\",\"start_time\":\"10:00\",\"end_time\":\"11:00:00\"}"; }
for c in "employee_id = '$E2'" "employee_id = NULL" "branch_id = '$B2'" "start_time = '10:30'" "end_time = '11:30'"; do
  P=$(add doicho confirmed); Q -c "UPDATE bookings SET employee_id = '$E1', branch_id = '$B1' WHERE id = '$P'"
  Q -c "UPDATE bookings SET $c WHERE id = '$P'"
  check "người khác đổi $c → stale" "$(gw "\"expect\":[$(full "$P" "\"$E1\"")],\"updates\":[$(upd "$P" 10:05)]" | grep -c '"stale"')" "1"
  check "người khác đổi $c → không ghi" "$(Q -c "SELECT status FROM bookings WHERE id = '$P'")" "confirmed"
done
P=$(add khongdoi confirmed); Q -c "UPDATE bookings SET employee_id = '$E1', branch_id = '$B1' WHERE id = '$P'"
gw "\"expect\":[$(full "$P" "\"$E1\"")],\"updates\":[$(upd "$P" 10:05)]" >/dev/null; check "không ai đổi → ghi" "$(row "$P")" "arrived 10:05"
P=$(add chuaxep confirmed); Q -c "UPDATE bookings SET branch_id = '$B1' WHERE id = '$P'"
gw "\"expect\":[$(full "$P" null)],\"updates\":[$(upd "$P" 10:05)]" >/dev/null; check "chưa xếp NV, không ai đổi → ghi" "$(row "$P")" "arrived 10:05"
# Người khác đang đổi NV dở (ghi thẳng) → chờ xong rồi từ chối
P=$(add dangdoi confirmed); Q -c "UPDATE bookings SET employee_id = '$E1', branch_id = '$B1' WHERE id = '$P'"
Q -c "BEGIN; UPDATE bookings SET employee_id = '$E2' WHERE id = '$P'; SELECT pg_sleep(1); COMMIT" >/dev/null &
sleep 0.4; gw "\"expect\":[$(full "$P" "\"$E1\"")],\"updates\":[$(upd "$P" 10:05)]" >/dev/null; wait
check "đang đổi NV dở → chờ xong rồi từ chối" "$(row "$P")" "confirmed 10:00"
check "hỏi phiên bản → 2, không ghi gì" "$(Q -c "SELECT booking_guard_write('{\"guard_version\": true}'::jsonb)")" '{"ok": true, "ids": [], "guard_version": 2}'

# Hai lần check-in cùng lúc, và một lần hủy ghi thẳng (không qua hàm) đang chạy dở
for i in 1 2 3 4 5; do
  Z=$(add "z$i" confirmed)
  R=$( (gw "\"expect\":[$(exp "$Z")],\"updates\":[$(upd "$Z" 10:05)]" & gw "\"expect\":[$(exp "$Z")],\"updates\":[$(upd "$Z" 10:30)]" & wait) | grep -c '"ok": true')
  check "hai lần cùng lúc #$i → chỉ một lần được ghi" "$R" "1"
done
Z=$(add huy confirmed)
Q -c "BEGIN; UPDATE bookings SET status = 'cancelled' WHERE id = '$Z'; SELECT pg_sleep(1); COMMIT" >/dev/null &
sleep 0.4; gw "\"expect\":[$(exp "$Z")],\"updates\":[$(upd "$Z" 10:05)]" >/dev/null; wait
check "đang hủy dở → chờ xong rồi từ chối" "$(row "$Z")" "cancelled 10:00"

sed -n '/^-- BEGIN;/,/^-- COMMIT;/p' "$FILE" | sed 's/^-- \{0,1\}//' | Q >/dev/null
check "ROLLBACK SCRIPT: về đúng bản 2026-11-29" "$(hash)" "$OLD"
check "ROLLBACK SCRIPT: bản 2026-11-29 không trả guard_version → code mới từ chối check-in" "$(Q -c "SELECT booking_guard_write('{\"guard_version\": true}'::jsonb)")" '{"ok": true, "ids": []}'
check "ROLLBACK SCRIPT: chạy lại file được" "$(Q -f "$FILE" >/dev/null && hash)" "$NEW"

psql -q -c "DROP DATABASE $DB" >/dev/null
exit $fail
