#!/usr/bin/env bash
# Geçici bir PostgreSQL 16 açar, Supabase taklidini + TÜM migration'ları (iki kez: idempotentlik) uygular,
# sonra supabase/tests/*.test.sql senaryolarını çalıştırır. Canlı veritabanına DOKUNMAZ.
# Kullanım: bash supabase/tests/run.sh   (PG ikilileri PATH'te ya da /usr/lib/postgresql/16/bin'de olmalı)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
PGBIN="${PGBIN:-$(dirname "$(command -v pg_ctl 2>/dev/null || echo /usr/lib/postgresql/16/bin/pg_ctl)")}"
TMP="$(mktemp -d)"
PORT="${PGPORT_TEST:-55432}"
cleanup() { "$PGBIN/pg_ctl" -D "$TMP/data" stop -m fast >/dev/null 2>&1 || true; rm -rf "$TMP"; }
trap cleanup EXIT

RUN_AS=()
if [ "$(id -u)" = "0" ]; then
  id pgtest >/dev/null 2>&1 || useradd -M pgtest
  chown -R pgtest "$TMP"
  RUN_AS=(runuser -u pgtest --)
fi
"${RUN_AS[@]}" "$PGBIN/initdb" -D "$TMP/data" -U postgres -A trust >/dev/null
"${RUN_AS[@]}" "$PGBIN/pg_ctl" -D "$TMP/data" -o "-p $PORT -k $TMP -c listen_addresses=''" -l "$TMP/log" start -w >/dev/null

# Denetim SORGU 1 — canlı DB herhangi bir migration aşamasında olabilir; sorgu her aşamada HATASIZ çalışmalı.
Q1="$(awk '/^-- SORGU 1/{f=1;next} f{print} f&&/;[[:space:]]*$/{exit}' "$ROOT/supabase/checks/security_audit.sql" | sed 's/;[[:space:]]*$//')"

PSQL=(psql -X -q -v ON_ERROR_STOP=1 -h "$TMP" -p "$PORT" -U postgres -d postgres)
"${PSQL[@]}" -f "$ROOT/supabase/tests/supabase_stub.sql" >/dev/null
# 2. geçiş idempotentliği dener; 001–007 ilk kurulum dönemindendir (idempotent yazılmadı), atlanır.
for pass in 1 2; do
  for f in "$ROOT"/supabase/migrations/*.sql; do
    n="$(basename "$f" | cut -c1-3)"
    if [ "$pass" = 2 ] && [ "$((10#$n))" -lt 8 ]; then continue; fi
    "${PSQL[@]}" -f "$f" >/dev/null 2>"$TMP/err" || { echo "MIGRATION HATASI (geçiş $pass): $(basename "$f")"; cat "$TMP/err"; exit 1; }
    if [ "$pass" = 1 ] && [ "$((10#$n))" -ge 8 ]; then
      "${PSQL[@]}" -c "SELECT count(*) FROM ($Q1) q" >/dev/null 2>"$TMP/err" || { echo "DENETİM SORGUSU $(basename "$f") sonrasında hata verdi:"; cat "$TMP/err"; exit 1; }
    fi
  done
  echo "migration'lar uygulandı (geçiş $pass)"
done

fail=0
# Güvenlik denetimi SORGU 1: temiz kurulumda her kontrol true olmalı (false/NULL → kaldı).
BAD="$("${PSQL[@]}" -t -A -c "SELECT string_agg(kontrol, E'\n') FROM ($Q1) q WHERE ok IS DISTINCT FROM true")"
if [ -z "$BAD" ]; then echo "GEÇTİ  security_audit.sql SORGU 1"; else echo "KALDI  security_audit.sql SORGU 1:"; echo "$BAD"; fail=1; fi
for t in "$ROOT"/supabase/tests/*.test.sql; do
  if "${PSQL[@]}" -f "$t" 2>"$TMP/err"; then echo "GEÇTİ  $(basename "$t")"; else echo "KALDI  $(basename "$t")"; cat "$TMP/err"; fail=1; fi
done
exit $fail
