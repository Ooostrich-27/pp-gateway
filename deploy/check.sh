#!/usr/bin/env bash
# 部署前检查。不建表，不打印令牌，也不改宿主 Nginx。
# 加上 --fix 时，只去掉你点名的文件里的 CR、UTF-8 BOM 和首尾空格。
# 不带路径时，--fix 只处理 deploy 目录里的 .env 和两份模板。
# 若本文件被存成 Windows 换行，下一行会去掉 CR 再执行自己。行尾的 # 用来吃掉 CR。
[ -n "${PP_GATEWAY_CHECK_INNER:-}" ] || PP_GATEWAY_CHECK_INNER=1 exec bash <(sed 's/\r$//' "$0") "$0" "$@" #
SCRIPT_PATH=$1
shift

ERRORS=0
FIX=0
DO_NGINX=0
SAW_PLACEHOLDER=0
TOKEN=""

note() {
  printf '提示：%s\n' "$1"
}

fail() {
  printf '错误：%s\n' "$1" >&2
  ERRORS=$((ERRORS + 1))
}

usage() {
  cat <<'EOF'
用法：
  bash deploy/check.sh
  bash deploy/check.sh --fix
  bash deploy/check.sh --nginx
  bash deploy/check.sh /etc/nginx/snippets/pp-gateway.server.conf

检查 .env 和 Nginx 片段里的 Windows 换行（CR）、UTF-8 BOM，以及等号和内部令牌两边的空格。
令牌不一致时会失败，但不会把令牌打印出来。
--fix 只改掉 CR、BOM 和首尾空格，不会替换 replace-me，也不会把文件拷进 /etc/nginx。
--nginx 读取当前已经加载的配置。这需要能读 Nginx 配置的账号。
EOF
}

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

kind_of() {
  local base
  base=$(basename "$1")
  case "$base" in
    .env | .env.* | *.env) printf 'env' ;;
    *) printf 'conf' ;;
  esac
}

is_template() {
  case "$1" in
    *.template) return 0 ;;
    *) return 1 ;;
  esac
}

is_placeholder() {
  local lower
  lower=$(printf '%s' "$1" | tr '[:upper:]' '[:lower:]')
  case "$lower" in
    *replace-with* | *replace-me* | *changeme* | *example*) return 0 ;;
    *) return 1 ;;
  esac
}

strip_edge() {
  local line=$1
  line=${line%$'\r'}
  line=${line#$'\xef\xbb\xbf'}
  while [ -n "$line" ] && [ "$line" != "${line%[[:space:]]}" ]; do
    line=${line%[[:space:]]}
  done
  printf '%s' "$line"
}

fix_env_line() {
  local line=$1 key value inner quote
  case "$line" in
    '' | \#*)
      printf '%s' "$line"
      return
      ;;
  esac
  case "$line" in
    *=*)
      key=$(trim "${line%%=*}")
      value=${line#*=}
      case $value in
        '"'*'"')
          quote='"'
          inner=${value#'"'}
          inner=${inner%'"'}
          inner=$(trim "$inner")
          printf '%s=%s%s%s' "$key" "$quote" "$inner" "$quote"
          ;;
        "'"*"'")
          quote="'"
          inner=${value#"'"}
          inner=${inner%"'"}
          inner=$(trim "$inner")
          printf '%s=%s%s%s' "$key" "$quote" "$inner" "$quote"
          ;;
        *)
          value=$(trim "$value")
          printf '%s=%s' "$key" "$value"
          ;;
      esac
      ;;
    *)
      printf '%s' "$line"
      ;;
  esac
}

fix_conf_line() {
  local line=$1 trimmed before rest inner after
  trimmed=$(trim "$line")
  case "$trimmed" in
    \#*)
      printf '%s' "$line"
      return
      ;;
  esac
  case $line in
    *X-Internal-Token*'"'*'"'*)
      before=${line%%'"'*}
      rest=${line#*'"'}
      inner=${rest%%'"'*}
      after=${rest#*'"'}
      inner=$(trim "$inner")
      printf '%s"%s"%s' "$before" "$inner" "$after"
      ;;
    *)
      printf '%s' "$line"
      ;;
  esac
}

fix_file() {
  local file=$1 tmp line fixed kind
  tmp=$(mktemp)
  kind=$(kind_of "$file")
  while IFS= read -r line || [ -n "$line" ]; do
    line=$(strip_edge "$line")
    case "$kind" in
      env) fixed=$(fix_env_line "$line") ;;
      *) fixed=$(fix_conf_line "$line") ;;
    esac
    printf '%s\n' "$fixed"
  done <"$file" >"$tmp"
  if cmp -s "$tmp" "$file"; then
    rm -f "$tmp"
    return
  fi
  mv "$tmp" "$file"
  printf '已去掉 CR、BOM 和首尾空格：%s\n' "$file"
}

decode_env_value() {
  local value=$1 inner
  case $value in
    '"'*'"')
      inner=${value#'"'}
      inner=${inner%'"'}
      printf '%s' "$inner"
      ;;
    "'"*"'")
      inner=${value#"'"}
      inner=${inner%"'"}
      printf '%s' "$inner"
      ;;
    *)
      printf '%s' "$value"
      ;;
  esac
}

check_env_line() {
  local file=$1 line_no=$2 line=$3 key value decoded
  case "$line" in
    '' | \#*) return ;;
  esac
  case "$line" in
    *=*) ;;
    *)
      fail "$file:$line_no 不是 KEY=value，source 时会把它当成命令。"
      return
      ;;
  esac
  key=${line%%=*}
  value=${line#*=}
  case "$key" in
    *[[:space:]]*)
      fail "$file:$line_no 等号左边有空格。"
      ;;
  esac
  case "$key" in
    [A-Za-z_][A-Za-z0-9_]*) ;;
    *)
      fail "$file:$line_no 的变量名无法被 shell 接受。"
      ;;
  esac
  case $value in
    [[:space:]]*)
      fail "$file:$line_no 等号右边有空格。进程会去掉空格，Nginx 不会，两边会对不上。"
      ;;
    '"'*'"' | "'"*"'") ;;
    *[[:space:]]*)
      fail "$file:$line_no 的值里有空格，而且没有用引号包起来。source 时会被拆开。"
      ;;
  esac
  decoded=$(decode_env_value "$value")
  case "$decoded" in
    [[:space:]]* | *[[:space:]])
      fail "$file:$line_no 的值开头或结尾有空格。"
      ;;
  esac
  if [ "$key" = "INTERNAL_AUTH_TOKEN" ]; then
    remember_token "$file:$line_no" "$decoded" "env"
  fi
}

remember_token() {
  local where=$1 decoded=$2 source=$3
  case "$decoded" in
    *[[:space:]]*)
      fail "$where 的内部令牌含有空白。首尾空格和中间空格都会让 Nginx 和进程对不上。"
      return
      ;;
  esac
  if is_placeholder "$decoded"; then
    if [ "$source" = "template" ]; then
      SAW_PLACEHOLDER=1
      return
    fi
    fail "$where 的内部令牌仍是占位词。请换成至少 16 位的真实值，并与 .env 里的 INTERNAL_AUTH_TOKEN 相同。"
    return
  fi
  if [ "${#decoded}" -lt 16 ]; then
    fail "$where 的内部令牌长度是 ${#decoded}，至少需要 16 个字符。"
    return
  fi
  if [ "$source" = "env" ]; then
    if [ -z "$TOKEN" ]; then
      TOKEN=$decoded
    elif [ "$decoded" != "$TOKEN" ]; then
      fail "$where 的 INTERNAL_AUTH_TOKEN 和 deploy/.env 里的值不一致。"
    fi
    return
  fi
  if [ -n "$TOKEN" ] && [ "$decoded" != "$TOKEN" ]; then
    fail "$where 的 X-Internal-Token 和 .env 里的 INTERNAL_AUTH_TOKEN 不一致。"
  fi
  if [ -z "$TOKEN" ]; then
    SAW_TOKEN_WITHOUT_ENV=1
  fi
}

check_conf_line() {
  local file=$1 line_no=$2 line=$3 source=$4 trimmed inner
  trimmed=$(trim "$line")
  case "$trimmed" in
    \#*) return ;;
  esac
  case "$line" in
    *X-Internal-Token*) ;;
    *) return ;;
  esac
  case $line in
    *'"'*'"'*)
      inner=${line#*'"'}
      inner=${inner%%'"'*}
      ;;
    *)
      fail "$file:$line_no 的 X-Internal-Token 没有用双引号包起来。"
      return
      ;;
  esac
  remember_token "$file:$line_no" "$inner" "$source"
}

scan_file() {
  local file=$1 source=$2 kind line line_no=0 raw without_cr cr_lines=0
  kind=$(kind_of "$file")
  if [ "$source" = "dump" ]; then
    kind=conf
  fi
  while IFS= read -r raw || [ -n "$raw" ]; do
    line_no=$((line_no + 1))
    case "$raw" in
      *$'\r'*) cr_lines=$((cr_lines + 1)) ;;
    esac
    if [ "$line_no" -eq 1 ]; then
      case "$raw" in
        $'\xef\xbb\xbf'*)
          fail "$file 以 UTF-8 BOM 开头。记事本保存时会带上它，source 之后变量名会对不上。"
          ;;
      esac
    fi
    without_cr=${raw%$'\r'}
    if [ -n "$without_cr" ] && [ "$without_cr" != "${without_cr%[[:space:]]}" ]; then
      case "$(trim "$without_cr")" in
        \#*) ;;
        *) fail "$file:$line_no 行尾有空格或制表符。" ;;
      esac
    fi
    line=$(strip_edge "$raw")
    case "$kind" in
      env) check_env_line "$file" "$line_no" "$line" ;;
      *) check_conf_line "$file" "$line_no" "$line" "$source" ;;
    esac
  done <"$file"
  if [ "$cr_lines" -gt 0 ]; then
    fail "$file 有 ${cr_lines} 行 Windows 换行（CR）。请改成 LF，或运行 bash deploy/check.sh --fix。"
  fi
}

check_file() {
  local file=$1 source
  if [ ! -f "$file" ]; then
    fail "找不到文件：$file"
    return
  fi
  if is_template "$file"; then
    source=template
  else
    source=conf
  fi
  if [ "$(kind_of "$file")" = "env" ]; then
    source=env
  fi
  scan_file "$file" "$source"
}

check_nginx() {
  local dump
  if ! command -v nginx >/dev/null 2>&1; then
    fail "这台机器上没有 nginx 命令。装好之后再运行 bash deploy/check.sh --nginx。"
    return
  fi
  dump=$(mktemp)
  if ! nginx -T >"$dump" 2>&1; then
    fail "nginx -t 没有通过。如果是权限不足，用能读取配置的账号再跑，例如 sudo bash deploy/check.sh --nginx。下面是去掉令牌之后的结尾。"
    sed -E 's/(X-Internal-Token[[:space:]]*")[^"]*"/\1已隐藏"/g' "$dump" | tail -n 40 >&2
    rm -f "$dump"
    return
  fi
  scan_file "$dump" "dump"
  if ! grep -q "X-Internal-Token" "$dump"; then
    note "nginx -T 的结果里没有 X-Internal-Token。server 片段可能还没有 include 进当前站点。"
  fi
  rm -f "$dump"
}

DIR=$(cd "$(dirname "$SCRIPT_PATH")" && pwd)
HTTP=$DIR/host-nginx/http/pp-gateway.http.conf.template
SERVER=$DIR/host-nginx/server/pp-gateway.server.conf.template
SAW_TOKEN_WITHOUT_ENV=0
FILES=()

while [ $# -gt 0 ]; do
  case "$1" in
    --fix) FIX=1 ;;
    --nginx) DO_NGINX=1 ;;
    --help | -h)
      usage
      exit 0
      ;;
    --)
      shift
      while [ $# -gt 0 ]; do
        FILES+=("$1")
        shift
      done
      break
      ;;
    -*)
      usage >&2
      printf '错误：不认识的参数：%s\n' "$1" >&2
      exit 1
      ;;
    *) FILES+=("$1") ;;
  esac
  shift
done

DEFAULTS=()
if [ -f "$DIR/.env" ]; then
  DEFAULTS+=("$DIR/.env")
else
  note "还没有 deploy/.env。先执行 bash deploy.sh，它会从 .env.example 生成这份文件。"
fi
if [ -f "$HTTP" ]; then
  DEFAULTS+=("$HTTP")
else
    fail "找不到 $HTTP。请在上传到宿主的 deploy 目录里运行这个脚本。"
fi
if [ -f "$SERVER" ]; then
  DEFAULTS+=("$SERVER")
else
    fail "找不到 $SERVER。请在上传到宿主的 deploy 目录里运行这个脚本。"
fi

if [ "$FIX" -eq 1 ]; then
  for file in "${DEFAULTS[@]}" "${FILES[@]}"; do
    if [ -f "$file" ]; then
      fix_file "$file"
    fi
  done
fi

for file in "${DEFAULTS[@]}" "${FILES[@]}"; do
  check_file "$file"
done

if [ "$DO_NGINX" -eq 1 ]; then
  check_nginx
fi

if [ "$SAW_TOKEN_WITHOUT_ENV" -eq 1 ]; then
  note "没有读到 deploy/.env，所以没法核对 Nginx 令牌和 INTERNAL_AUTH_TOKEN 是否相同。"
fi

if [ "$ERRORS" -gt 0 ]; then
  printf '共 %s 个问题。要去掉 CR、BOM 和首尾空格，运行 bash %s --fix\n' "$ERRORS" "$SCRIPT_PATH" >&2
  exit 1
fi

printf '检查通过。\n'
if [ "$SAW_PLACEHOLDER" -eq 1 ]; then
  note "模板里的 X-Internal-Token 仍是占位符。复制到 Nginx 之前，换成和 .env 里相同的值。"
fi
