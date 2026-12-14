#!/usr/bin/env bash
# 在宿主上启动两个容器：鉴权进程和产品 Nginx。
# 配置只写 deploy/.env，不要改这个脚本。
# 不在宿主上构建，不建表，不改宿主 Nginx，不打印密码和令牌。
# 若本文件被存成 Windows 换行，下一行会去掉 CR 再执行自己。行尾的 # 用来吃掉 CR。
[ -n "${PP_GATEWAY_DEPLOY_INNER:-}" ] || PP_GATEWAY_DEPLOY_INNER=1 exec bash <(sed 's/\r$//' "$0") "$0" "$@" #
SCRIPT_PATH=$1
shift

set -euo pipefail
cd "$(dirname "$SCRIPT_PATH")"

if [ $# -gt 0 ]; then
  echo "错误：不需要参数。镜像地址写在 deploy/.env 的 PP_GATEWAY_AUTH_IMAGE 和 PP_GATEWAY_NGINX_IMAGE。" >&2
  exit 1
fi

if ! command -v docker >/dev/null 2>&1; then
  echo "错误：未找到 docker，请先安装 Docker。" >&2
  exit 1
fi

if ! docker compose version >/dev/null 2>&1; then
  echo "错误：当前 docker 不支持 compose v2。" >&2
  exit 1
fi

if [ ! -f .env ]; then
  cp .env.example .env
  echo "已生成 $(pwd)/.env，请填写真实配置后重新执行：bash ${SCRIPT_PATH}" >&2
  exit 1
fi

sed -i -e '1s/^\xEF\xBB\xBF//' -e 's/\r$//' -e 's/[[:space:]]*$//' .env

trim() {
  local value=$1
  while [ -n "$value" ] && [ "$value" != "${value#[[:space:]]}" ]; do
    value=${value#[[:space:]]}
  done
  while [ -n "$value" ] && [ "$value" != "${value%[[:space:]]}" ]; do
    value=${value%[[:space:]]}
  done
  printf '%s' "$value"
}

env_value() {
  local line value
  line="$(grep -E "^${1}=" .env | head -n 1 || true)"
  value="${line#*=}"
  case $value in
    '"'*'"')
      value=${value#'"'}
      value=${value%'"'}
      ;;
    "'"*"'")
      value=${value#"'"}
      value=${value%"'"}
      ;;
  esac
  trim "$value"
}

is_placeholder() {
  local value=$1
  [ -z "$value" ] && return 0
  case "$value" in
    replace-with* | changeme* | your[-_]* | *example*) return 0 ;;
  esac
  return 1
}

load_archive() {
  local archive=$1 image=$2 label=$3
  if [ -z "$archive" ] || [ ! -f "$archive" ]; then
    echo "错误：PP_GATEWAY_SOURCE=archive 时，把 Release 里的 ${label} 压缩包放在本目录，并设置对应的 ARCHIVE 变量。" >&2
    exit 1
  fi
  echo "从压缩包导入 ${label}..."
  case "$archive" in
    *.gz) gzip -dc "$archive" | docker load ;;
    *) docker load -i "$archive" ;;
  esac
  if ! docker image inspect "$image" >/dev/null 2>&1; then
    echo "错误：压缩包里没有 ${image}。" >&2
    exit 1
  fi
}

auth_image="$(env_value PP_GATEWAY_AUTH_IMAGE)"
nginx_image="$(env_value PP_GATEWAY_NGINX_IMAGE)"
if is_placeholder "$auth_image" || [ "$auth_image" = "local" ]; then
  echo "错误：请在 deploy/.env 中填写 PP_GATEWAY_AUTH_IMAGE。不要用 latest，也不要写 local。" >&2
  exit 1
fi
if is_placeholder "$nginx_image" || [ "$nginx_image" = "local" ]; then
  echo "错误：请在 deploy/.env 中填写 PP_GATEWAY_NGINX_IMAGE。不要用 latest，也不要写 local。" >&2
  exit 1
fi

for key in PUBLIC_ORIGIN INTERNAL_AUTH_TOKEN DB_HOST DB_USER DB_PASSWORD DB_NAME; do
  if is_placeholder "$(env_value "$key")"; then
    echo "错误：请在 deploy/.env 中填写 ${key}。" >&2
    exit 1
  fi
done

token="$(env_value INTERNAL_AUTH_TOKEN)"
if [ "${#token}" -lt 16 ]; then
  echo "错误：请在 deploy/.env 中填写至少 16 位的 INTERNAL_AUTH_TOKEN。" >&2
  exit 1
fi

gen_dir="$(env_value PP_GATEWAY_GEN_DIR)"
gen_dir="${gen_dir:-/var/lib/pp-gateway/nginx}"
mkdir -p "$gen_dir"
chmod 1777 "$gen_dir" || true

ca="$(env_value DB_SSL_CA_FILE)"
rm -f docker-compose.ca.yml
compose=(docker compose -f docker-compose.yml)
if [ -n "$ca" ]; then
  if [ ! -f "$ca" ]; then
    echo "错误：找不到数据库 CA 文件：${ca}" >&2
    exit 1
  fi
  cat > docker-compose.ca.yml <<EOF
services:
  pp-gateway-auth:
    volumes:
      - "${ca}:${ca}:ro"
EOF
  compose+=(-f docker-compose.ca.yml)
fi

source_kind="$(env_value PP_GATEWAY_SOURCE)"
source_kind="${source_kind:-registry}"
case "$source_kind" in
  registry)
    echo "拉取镜像..."
    "${compose[@]}" pull
    ;;
  archive)
    load_archive "$(env_value PP_GATEWAY_AUTH_ARCHIVE)" "$auth_image" "auth"
    load_archive "$(env_value PP_GATEWAY_NGINX_ARCHIVE)" "$nginx_image" "nginx"
    ;;
  *)
    echo "错误：PP_GATEWAY_SOURCE 只能是 registry 或 archive。" >&2
    exit 1
    ;;
esac

echo "启动容器..."
"${compose[@]}" up -d --no-build

if ! command -v curl >/dev/null 2>&1; then
  echo "部署命令已执行。本机无 curl，跳过健康检查。"
  echo "表若还没建，容器日志会写明要执行 deploy/sql/mysql/001_schema.sql。"
  exit 0
fi

echo "等待健康检查..."
for _ in $(seq 1 40); do
  if curl -fsS "http://127.0.0.1:8080/ready" >/dev/null; then
    echo "部署完成：http://127.0.0.1:8080/ready 正常"
    echo "写入第一个管理员："
    echo "  docker exec -e BOOTSTRAP_ADMIN_PASSWORD='至少 8 位' -e BOOTSTRAP_ADMIN_EMAIL='admin@pp-gateway.local' -e BOOTSTRAP_ADMIN_PHONE='13800000000' pp-gateway-auth ./pp-gateway bootstrap-admin admin"
    echo "宿主 Nginx 片段在 deploy/host-nginx/。脚本没有改它，也没有建表。"
    exit 0
  fi
  sleep 2
done

echo "错误：健康检查失败。表不在或数据库连不上时，日志会写明要执行的 SQL。下面是容器日志。" >&2
"${compose[@]}" logs --tail 80 >&2 || true
exit 1
