#!/bin/sh
set -eu

GEN="${NGINX_GENERATED_DIR:-/etc/nginx/generated}"
STAGING="$GEN/staging"
LIVE="$GEN"
TOKEN="${INTERNAL_AUTH_TOKEN:-}"
CACHE="${AUTHZ_OK_CACHE_SECONDS:-1}"
CONF=/tmp/nginx.conf

umask 022

case "$TOKEN" in
  '' | replace-me* | changeme* | *example*)
    echo "INTERNAL_AUTH_TOKEN is missing or still a placeholder" >&2
    exit 1
    ;;
esac
if [ "${#TOKEN}" -lt 16 ]; then
  echo "INTERNAL_AUTH_TOKEN must be at least 16 characters" >&2
  exit 1
fi
case "$CACHE" in
  '' | *[!0-9]*)
    echo "AUTHZ_OK_CACHE_SECONDS must be a number" >&2
    exit 1
    ;;
esac
# 与 Rust 相同：放行缓存最多 5 秒。只接受一位数字，避免把 08 当成八进制。
case "$CACHE" in
  0|1|2|3|4|5) ;;
  *)
    echo "AUTHZ_OK_CACHE_SECONDS 不能大于 5" >&2
    exit 1
    ;;
esac

mkdir -p "$STAGING" "$LIVE" "$LIVE.bak" /var/cache/nginx/pp_gateway /tmp
# 鉴权进程是另一个 uid。目录可能不是 Nginx 用户建的，改不了就沿用已有权限。
# 不要加粘滞位。粘滞位下，宿主覆盖不了容器写下的文件。
chmod 0777 "$STAGING" || true
touch "$LIVE/upstreams.conf" "$LIVE/locations.conf"
chmod 644 "$LIVE/upstreams.conf" "$LIVE/locations.conf" || true

INTERNAL_AUTH_TOKEN="$TOKEN" AUTHZ_OK_CACHE_SECONDS="$CACHE" awk '
  function replace_lit(s, pat, rep,    idx, plen) {
    if (rep == pat) return s
    plen = length(pat)
    while ((idx = index(s, pat)) > 0) {
      s = substr(s, 1, idx - 1) rep substr(s, idx + plen)
    }
    return s
  }
  BEGIN {
    token = ENVIRON["INTERNAL_AUTH_TOKEN"]
    cache = ENVIRON["AUTHZ_OK_CACHE_SECONDS"]
  }
  {
    line = $0
    line = replace_lit(line, "X-Internal-Token \"replace-me\"", "X-Internal-Token \"" token "\"")
    line = replace_lit(line, "proxy_cache_valid 200 1s", "proxy_cache_valid 200 " cache "s")
    print line
  }
' /etc/nginx/nginx.conf.template > "$CONF"
chmod 640 "$CONF"

write_status() {
  printf '%s\n' "$1" > "$LIVE/status.json.tmp"
  mv -f "$LIVE/status.json.tmp" "$LIVE/status.json"
}

wait_for_generation() {
  _wait_generation=$1
  _wait_attempt=0
  while [ "$_wait_attempt" -lt 50 ]; do
    _wait_response=$(wget -q -O - "http://127.0.0.1:8080/internal/generation/$_wait_generation" 2>/dev/null || true)
    if [ "$_wait_response" = "pp-gateway-generation:$_wait_generation" ]; then
      return 0
    fi
    _wait_attempt=$((_wait_attempt + 1))
    sleep 0.1
  done
  return 1
}

copy_live() {
  cp "$STAGING/upstreams.conf" "$LIVE/upstreams.conf"
  cp "$STAGING/locations.conf" "$LIVE/locations.conf"
  chmod 644 "$LIVE/upstreams.conf" "$LIVE/locations.conf" || true
}

ready_field() {
  sed -n "s/.*\"$1\": *\"\([^\"]*\)\".*/\1/p" "$STAGING/READY.json" 2>/dev/null | head -n 1
}

report() {
  # generation 和 ok 相邻，冒烟按这个顺序找。attempt 原样带回，Rust 靠它分清是不是这一次的结果。
  if [ "$1" = "true" ]; then
    write_status "$(printf '{"generation":"%s","ok":true,"attempt":"%s"}' "$generation" "$attempt")"
  else
    write_status "$(printf '{"generation":"%s","ok":false,"attempt":"%s","error":"Nginx 没有接受这份配置"}' "$generation" "$attempt")"
  fi
}

restore_live() {
  cp -f "$LIVE.bak/upstreams.conf" "$LIVE/upstreams.conf"
  cp -f "$LIVE.bak/locations.conf" "$LIVE/locations.conf"
}

# 正在用的那一代，和上一次处理过的请求。
LIVE_GENERATION=''
LAST_REQUEST=''

reload_once() {
  if [ ! -f "$STAGING/READY.json" ]; then
    return 0
  fi
  generation=$(ready_field generation)
  attempt=$(ready_field attempt)
  case "$generation" in
    '' | *[!a-z0-9-]*)
      return 0
      ;;
  esac
  case "$attempt" in
    *[!0-9]*) attempt='' ;;
  esac
  # 一次请求只处理一次。被拒绝的配置留在 staging 里，不能每轮都重载。要重试由 Rust 换一个 attempt。
  if [ "$generation/$attempt" = "$LAST_REQUEST" ]; then
    return 0
  fi
  LAST_REQUEST="$generation/$attempt"
  if [ "$generation" = "$LIVE_GENERATION" ]; then
    report true
    return 0
  fi
  cp -f "$LIVE/upstreams.conf" "$LIVE.bak/upstreams.conf"
  cp -f "$LIVE/locations.conf" "$LIVE.bak/locations.conf"
  copy_live
  printf 'location = /internal/generation/%s { allow 127.0.0.1; deny all; return 200 "pp-gateway-generation:%s"; }\n' "$generation" "$generation" >> "$LIVE/locations.conf"
  if ! nginx -t -c "$CONF"; then
    # 还没有重载过，进程里仍是旧配置，把文件换回来就够了。
    restore_live
    report false
  elif nginx -s reload -c "$CONF" && wait_for_generation "$generation"; then
    LIVE_GENERATION=$generation
    report true
  else
    restore_live
    nginx -t -c "$CONF" && nginx -s reload -c "$CONF" || true
    report false
  fi
}

nginx -c "$CONF"
trap 'nginx -s quit -c "$CONF" 2>/dev/null || true; exit 0' TERM INT
write_status '{"generation":"boot","ok":true}'
reload_once

if command -v inotifywait >/dev/null 2>&1; then
  while true; do
    inotifywait -t 2 -e close_write,moved_to,create "$STAGING" >/dev/null 2>&1 || true
    reload_once
  done
else
  while true; do
    sleep 1
    reload_once
  done
fi
