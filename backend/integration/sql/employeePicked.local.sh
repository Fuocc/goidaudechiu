#!/usr/bin/env bash
# Kiểm tra file sql/2026-12-23_employee_picked.sql trên một Postgres CỤC BỘ (không phải Supabase thật).
# Cách chạy: PGHOST=/var/tmp/pgtest PGPORT=54329 PGUSER=postgres bash integration/sql/employeePicked.local.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
DB=employee_picked_test
psql -q -c "DROP DATABASE IF EXISTS $DB" -c "CREATE DATABASE $DB" >/dev/null
Q() { psql -q -At -v ON_ERROR_STOP=1 -d "$DB" "$@"; }
fail=0
check() { if [ "$2" == "$3" ]; then echo "ok   $1"; else echo "FAIL $1: muốn [$3], được [$2]"; fail=1; fi; }
A=00000000-0000-0000-0000-00000000000a; E=11111111-1111-1111-1111-111111111111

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
INSERT INTO services (id, name, price, duration_minutes) VALUES ('$A', 'A', 300000, 60);
INSERT INTO bookings (booking_date, start_time, end_time, service_id, temporary_name, employee_id) VALUES ('2026-12-01', '10:00', '11:00', '$A', 'cu', '$E');
SQL
Q -f sql/2026-10-19_booking_guard.sql >/dev/null
Q -f sql/2026-11-29_booking_services.sql >/dev/null

ins() { echo "{\"inserts\":[{\"booking_date\":\"2026-12-02\",\"start_time\":\"10:00\",\"end_time\":\"11:00\",\"service_id\":\"$A\",\"temporary_name\":\"$1\"$2}]}"; }
gw() { Q -c "SELECT booking_guard_write('$1'::jsonb)->>'ok'"; }
picked() { Q -c "SELECT employee_picked FROM bookings WHERE temporary_name = '$1'"; }

# Backend dựa vào đúng mã lỗi này để ghi lại không kèm cột (guardWrite trong lib/bookingEngine.js)
TRUOC=$(ins truoc ',"employee_picked":true')
err=$(psql -At -d "$DB" -v VERBOSITY=verbose -c "SELECT booking_guard_write('$TRUOC'::jsonb)" 2>&1 || true)
check "chưa chạy file: ghi kèm cột → lỗi 42703 có tên cột" "$(grep -c '42703.*employee_picked' <<<"$err")" "1"
ID=$(Q -c "SELECT id FROM bookings WHERE temporary_name = 'cu'")
err=$(psql -At -d "$DB" -v VERBOSITY=verbose -c "SELECT booking_guard_write('{\"updates\":[{\"id\":\"$ID\",\"set\":{\"employee_picked\":true}}]}'::jsonb)" 2>&1 || true)
check "chưa chạy file: sửa kèm cột → lỗi 42703 có tên cột" "$(grep -c '42703.*employee_picked' <<<"$err")" "1"
check "chưa chạy file: lệnh lỗi không ghi gì" "$(Q -c "SELECT count(*) FROM bookings WHERE temporary_name = 'truoc'")" "0"

Q -f sql/2026-12-23_employee_picked.sql >/dev/null
Q -f sql/2026-12-23_employee_picked.sql >/dev/null 2>&1   # chạy lại vẫn an toàn
check "lịch cũ: false" "$(picked cu)" "f"
gw "$(ins m1 ',"employee_picked":true')" >/dev/null; check "insert có cột: ghi true" "$(picked m1)" "t"
gw "$(ins m2 '')" >/dev/null; check "insert kiểu cũ (không gửi cột): false" "$(picked m2)" "f"
gw "{\"updates\":[{\"id\":\"$ID\",\"set\":{\"employee_picked\":true}}]}" >/dev/null; check "sửa: ghi true" "$(picked cu)" "t"
gw "{\"updates\":[{\"id\":\"$ID\",\"set\":{\"start_time\":\"12:00\",\"end_time\":\"13:00\"}}]}" >/dev/null; check "dời giờ: giữ nguyên" "$(picked cu)" "t"

sed -n '/^-- BEGIN;/,/^-- COMMIT;/p' sql/2026-12-23_employee_picked.sql | sed 's/^-- \{0,1\}//' | Q >/dev/null
check "ROLLBACK SCRIPT: cột đã gỡ" "$(Q -c "SELECT count(*) FROM information_schema.columns WHERE table_name = 'bookings' AND column_name = 'employee_picked'")" "0"
check "ROLLBACK SCRIPT: vẫn ghi lịch được" "$(gw "$(ins sau '')")" "true"

psql -q -c "DROP DATABASE $DB" >/dev/null
exit $fail
