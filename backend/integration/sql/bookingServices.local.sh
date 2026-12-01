#!/usr/bin/env bash
# Kiểm tra file sql/2026-11-29_booking_services.sql trên một Postgres CỤC BỘ (không phải Supabase thật).
# Tạo DB trống với bảng giả lập tối thiểu, chạy file guard 2026-10-19 rồi file mới (2 lần), thử từng nhánh ghi,
# rồi chạy khối ROLLBACK SCRIPT. Cách chạy:
#   PGHOST=/var/tmp/pgtest PGPORT=54329 PGUSER=postgres bash integration/sql/bookingServices.local.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
DB=booking_services_test
psql -q -c "DROP DATABASE IF EXISTS $DB" -c "CREATE DATABASE $DB" >/dev/null
Q() { psql -q -At -v ON_ERROR_STOP=1 -d "$DB" "$@"; }
fail=0
check() { if [ "$2" == "$3" ]; then echo "ok   $1"; else echo "FAIL $1: muốn [$3], được [$2]"; fail=1; fi; }
A=00000000-0000-0000-0000-00000000000a; B=00000000-0000-0000-0000-00000000000b; E=11111111-1111-1111-1111-111111111111

Q >/dev/null <<SQL
DO \$\$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role; END IF;
END \$\$;
CREATE TABLE services (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text, price numeric, duration_minutes int);
CREATE TABLE customers (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text);
CREATE TABLE bookings (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), booking_date date, start_time time, end_time time,
  employee_id uuid, bed_id uuid, status text DEFAULT 'confirmed', customer_id uuid, temporary_name text,
  service_id uuid REFERENCES services(id), total_price numeric, internal_note text, hold_expires_at timestamptz,
  created_at timestamptz DEFAULT now());
INSERT INTO services (id, name, price, duration_minutes) VALUES ('$A', 'A', 300000, 60), ('$B', 'B', 150000, 15);
INSERT INTO bookings (booking_date, start_time, end_time, service_id, total_price, temporary_name) VALUES
  ('2026-12-01', '10:00', '11:00', '$A', 280000, 'cu1'),
  ('2026-12-01', '12:00', '12:00', '$B', NULL, 'cu2'),
  ('2026-12-01', '13:00', '14:00', NULL, NULL, 'cu3');
SQL
Q -f sql/2026-10-19_booking_guard.sql >/dev/null
Q -f sql/2026-11-29_booking_services.sql >/dev/null
Q -f sql/2026-11-29_booking_services.sql >/dev/null 2>&1   # chạy lại vẫn an toàn

list() { Q -c "SELECT coalesce(string_agg(s.name || ':' || bs.price || ':' || bs.duration_minutes, ', ' ORDER BY bs.position), '-')
  FROM bookings b LEFT JOIN booking_services bs ON bs.booking_id = b.id LEFT JOIN services s ON s.id = bs.service_id WHERE b.temporary_name = '$1'"; }
first() { Q -c "SELECT s.name FROM bookings b JOIN services s ON s.id = b.service_id WHERE b.temporary_name = '$1'"; }
gw() { Q -c "SELECT booking_guard_write('$1'::jsonb)->>'ok'"; }

check "chép lịch cũ: giá = total_price, thời lượng = giờ kết thúc − bắt đầu" "$(list cu1)" "A:280000:60"
check "chép lịch cũ dài 0 phút: lấy giá / thời lượng của dịch vụ" "$(list cu2)" "B:150000:15"
check "lịch cũ không có dịch vụ: không chép" "$(list cu3)" "-"

gw "{\"inserts\":[{\"booking_date\":\"2026-12-02\",\"start_time\":\"10:00\",\"end_time\":\"11:15\",\"service_id\":\"$A\",\"total_price\":450000,\"temporary_name\":\"m1\",\"employee_id\":\"$E\",\"_services\":[{\"service_id\":\"$A\",\"price\":300000,\"duration_minutes\":60},{\"service_id\":\"$B\",\"price\":150000,\"duration_minutes\":15}]}]}" >/dev/null
check "insert có _services: ghi đúng danh sách, đúng thứ tự" "$(list m1)" "A:300000:60, B:150000:15"
gw "{\"inserts\":[{\"booking_date\":\"2026-12-02\",\"start_time\":\"13:00\",\"end_time\":\"14:00\",\"service_id\":\"$A\",\"total_price\":300000,\"temporary_name\":\"m2\"}]}" >/dev/null
check "insert kiểu cũ: tự ghi 1 dòng" "$(list m2)" "A:300000:60"
ID1=$(Q -c "SELECT id FROM bookings WHERE temporary_name = 'm1'"); ID2=$(Q -c "SELECT id FROM bookings WHERE temporary_name = 'm2'")
gw "{\"updates\":[{\"id\":\"$ID1\",\"set\":{\"start_time\":\"10:30\",\"end_time\":\"11:45\"}}]}" >/dev/null
check "dời giờ: danh sách giữ nguyên" "$(list m1)" "A:300000:60, B:150000:15"
gw "{\"updates\":[{\"id\":\"$ID2\",\"set\":{\"service_id\":\"$B\",\"total_price\":150000,\"end_time\":\"13:15\"}}]}" >/dev/null
check "update kiểu cũ đổi service_id: thay bằng 1 dòng" "$(list m2)" "B:150000:15"
gw "{\"updates\":[{\"id\":\"$ID1\",\"set\":{},\"services\":[{\"service_id\":\"$B\"},{\"service_id\":\"$A\",\"price\":290000}]}]}" >/dev/null
check "update có services: thay cả danh sách, đổi thứ tự" "$(list m1)" "B:150000:15, A:290000:60"
check "bookings.service_id = dịch vụ đầu tiên" "$(first m1)" "B"
check "trùng lịch NV: không ghi gì" "$(gw "{\"checks\":[{\"date\":\"2026-12-02\",\"start_time\":\"10:00\",\"end_time\":\"11:00\",\"employee_id\":\"$E\"}],\"inserts\":[{\"booking_date\":\"2026-12-02\",\"start_time\":\"10:00\",\"end_time\":\"11:00\",\"service_id\":\"$A\",\"temporary_name\":\"m3\",\"_services\":[{\"service_id\":\"$A\"}]}]}")|$(list m3)" "false|-"
gw "{\"inserts\":[{\"booking_date\":\"2026-12-03\",\"start_time\":\"10:00\",\"end_time\":\"11:00\",\"service_id\":\"$A\",\"temporary_name\":\"m4\",\"_services\":[{\"service_id\":\"$A\"},{\"service_id\":\"22222222-2222-2222-2222-222222222222\"}]}]}" >/dev/null 2>&1 || true
check "dịch vụ không tồn tại: bỏ cả lệnh" "$(Q -c "SELECT count(*) FROM bookings WHERE temporary_name = 'm4'")" "0"
gw "{\"updates\":[{\"id\":\"$ID1\",\"set\":{},\"services\":[]}]}" >/dev/null 2>&1 || true
check "danh sách rỗng: từ chối, giữ nguyên" "$(list m1)" "B:150000:15, A:290000:60"
Q -c "DELETE FROM bookings WHERE id = '$ID2'"
check "xóa lịch: xóa luôn danh sách" "$(Q -c "SELECT count(*) FROM booking_services WHERE booking_id = '$ID2'")" "0"

sed -n '/^-- BEGIN;/,/^-- COMMIT;/p' sql/2026-11-29_booking_services.sql | sed 's/^-- \{0,1\}//' | Q >/dev/null
check "ROLLBACK SCRIPT: bảng mới đã xóa" "$(Q -c "SELECT to_regclass('public.booking_services') IS NULL")" "t"
check "ROLLBACK SCRIPT: guard bản cũ vẫn ghi được" "$(gw "{\"inserts\":[{\"booking_date\":\"2026-12-04\",\"start_time\":\"10:00\",\"end_time\":\"11:00\",\"temporary_name\":\"sau-go\"}]}")" "true"

psql -q -c "DROP DATABASE $DB" >/dev/null
exit $fail
