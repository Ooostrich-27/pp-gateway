#!/usr/bin/env bash
# 未登录拒绝、授权放行、收回后拒绝、坏配置不打断旧路由、放行记进洞察。顺路走一遍 beta。
set -euo pipefail

ORIGIN="${PUBLIC_ORIGIN:-http://127.0.0.1:8080}"
BASE="${SMOKE_BASE:-http://127.0.0.1:8080}"
AUTH="${SMOKE_AUTH:-http://127.0.0.1:3001}"
TOKEN="${INTERNAL_AUTH_TOKEN:?INTERNAL_AUTH_TOKEN is required}"
GEN="${NGINX_GENERATED_DIR:-/tmp/pp-gateway-gen}"
COOKIE_JAR=$(mktemp)
ADMIN_JAR=$(mktemp)
trap 'rm -f "$COOKIE_JAR" "$ADMIN_JAR"' EXIT

wait_http() {
  local url=$1
  for _ in $(seq 1 40); do
    if curl -fsS "$url" >/dev/null; then
      return 0
    fi
    sleep 1
  done
  echo "timeout waiting for $url" >&2
  return 1
}

expect_code() {
  local got=$1
  shift
  local want
  for want in "$@"; do
    if [ "$got" = "$want" ]; then
      return 0
    fi
  done
  echo "状态码是 ${got}，期望 $*" >&2
  return 1
}

want() {
  local label=$1
  local body=$2
  local pattern=$3
  if grep -q "$pattern" <<< "$body"; then
    return 0
  fi
  echo "没有找到 ${label}" >&2
  printf '%s\n' "$body" >&2
  return 1
}

overwrite() {
  local dest=$1
  local body=$2
  if printf '%s\n' "$body" 2>/dev/null > "$dest"; then
    return 0
  fi
  rm -f "$dest"
  printf '%s\n' "$body" > "$dest"
}

json() {
  curl -sS -H "Origin: ${ORIGIN}" -H "Content-Type: application/json" "$@"
}

wait_http "${AUTH}/health"
wait_http "${BASE}/health"

me_status=$(curl -sS -o /dev/null -w "%{http_code}" "${BASE}/api/me")
expect_code "$me_status" 401

login=$(json -c "$ADMIN_JAR" -X POST "${BASE}/api/login" \
  -d '{"username":"admin","password":"'"${BOOTSTRAP_ADMIN_PASSWORD:?}"'"}')
want "管理员角色" "$login" '"role":"admin"'

registered=$(json -c "$COOKIE_JAR" -X POST "${BASE}/api/auth/register" \
  -d '{"username":"tester1","password":"tester-pass-1","company":"示例公司","title":"工程师","email":"tester1@example.com","phone":"13900001111","industry":"软件"}')
want "注册用户" "$registered" '"username":"tester1"'

app=$(json -b "$ADMIN_JAR" -X POST "${BASE}/api/admin/apps" \
  -d '{"slug":"alpha","name":"Alpha","path_prefix":"/alpha/","upstream_port":9001}')
want "alpha 路由" "$app" '"slug":"alpha"'
app_id=$(printf '%s' "$app" | sed -n 's/.*"id":\s*\([0-9][0-9]*\).*/\1/p' | head -n 1)
if [ -z "$app_id" ]; then
  echo "没有解析到 alpha id" >&2
  printf '%s\n' "$app" >&2
  exit 1
fi

# 路由登记之后才有门禁。之前 /alpha/ 会落到门户，返回 200。
anon=$(curl -sS -o /dev/null -w "%{http_code}" "${BASE}/alpha/")
expect_code "$anon" 401 302 303

me=$(json -b "$COOKIE_JAR" "${BASE}/api/me")
user_id=$(printf '%s' "$me" | sed -n 's/.*"id":\s*\([0-9][0-9]*\).*/\1/p' | head -n 1)
if [ -z "$user_id" ]; then
  echo "没有解析到用户 id" >&2
  printf '%s\n' "$me" >&2
  exit 1
fi

denied=$(curl -sS -o /dev/null -w "%{http_code}" -b "$COOKIE_JAR" "${BASE}/alpha/")
expect_code "$denied" 403

grant_code=$(json -b "$ADMIN_JAR" -X POST "${BASE}/api/admin/grants" \
  -d "{\"user_id\":${user_id},\"app_id\":${app_id}}" -o /dev/null -w "%{http_code}")
expect_code "$grant_code" 204

# 等 200 缓存过期，并让异步试用记录落库
sleep 2
allowed=$(curl -sS -b "$COOKIE_JAR" "${BASE}/alpha/")
want "alpha 页面" "$allowed" "alpha-ok"

beta=$(json -b "$ADMIN_JAR" -X POST "${BASE}/api/admin/apps" \
  -d '{"slug":"beta","name":"Beta","path_prefix":"/beta/","upstream_port":9002}')
want "beta 路由" "$beta" '"slug":"beta"'
beta_id=$(printf '%s' "$beta" | sed -n 's/.*"id":\s*\([0-9][0-9]*\).*/\1/p' | head -n 1)
if [ -z "$beta_id" ]; then
  echo "没有解析到 beta id" >&2
  printf '%s\n' "$beta" >&2
  exit 1
fi
beta_grant=$(json -b "$ADMIN_JAR" -X POST "${BASE}/api/admin/grants" \
  -d "{\"user_id\":${user_id},\"app_id\":${beta_id}}" -o /dev/null -w "%{http_code}")
expect_code "$beta_grant" 204
sleep 2
beta_body=$(curl -sS -b "$COOKIE_JAR" "${BASE}/beta/")
want "beta 页面" "$beta_body" "beta-ok"

sleep 2
insights=$(json -b "$ADMIN_JAR" "${BASE}/api/admin/insights")
want "洞察里的 Alpha" "$insights" '"name":"Alpha"'
want "洞察里的 tester1" "$insights" '"username":"tester1"'
want "放行次数" "$insights" '"allow_hits":[1-9]'
allows=$(json -b "$ADMIN_JAR" "${BASE}/api/admin/events?action=authz_allow")
want "放行事件" "$allows" '"action":"authz_allow"'

revoke_code=$(json -b "$ADMIN_JAR" -X DELETE "${BASE}/api/admin/grants" \
  -d "{\"user_id\":${user_id},\"app_id\":${app_id}}" -o /dev/null -w "%{http_code}")
expect_code "$revoke_code" 204

sleep 2
revoked=$(curl -sS -o /dev/null -w "%{http_code}" -b "$COOKIE_JAR" "${BASE}/alpha/")
expect_code "$revoked" 403

mkdir -p "$GEN/staging"
cp -f "$GEN/upstreams.conf" "$GEN/upstreams.conf.keep"
cp -f "$GEN/locations.conf" "$GEN/locations.conf.keep"
overwrite "$GEN/staging/upstreams.conf" 'this is not nginx;'
overwrite "$GEN/staging/locations.conf" 'location { broken'
overwrite "$GEN/staging/READY.json" '{"generation":"bad-ci","app_count":0,"written_at":0}'

bad_ok=0
for _ in $(seq 1 40); do
  if grep -q '"generation":"bad-ci"' "$GEN/status.json" 2>/dev/null \
    && grep -q '"ok":false' "$GEN/status.json"; then
    bad_ok=1
    break
  fi
  sleep 0.5
done
if [ "$bad_ok" != "1" ]; then
  echo "坏配置没有被拒绝" >&2
  echo "--- status.json ---" >&2
  cat "$GEN/status.json" >&2 || true
  echo "--- staging ---" >&2
  ls -l "$GEN/staging" >&2 || true
  exit 1
fi
if ! cmp -s "$GEN/upstreams.conf" "$GEN/upstreams.conf.keep"; then
  echo "坏配置改动了正在使用的 upstreams.conf" >&2
  exit 1
fi
if ! cmp -s "$GEN/locations.conf" "$GEN/locations.conf.keep"; then
  echo "坏配置改动了正在使用的 locations.conf" >&2
  exit 1
fi

echo "smoke ok"
