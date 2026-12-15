# pp-gateway

[![CI](https://img.shields.io/github/actions/workflow/status/Ooostrich-27/pp-gateway/ci.yml?branch=main&label=CI)](https://github.com/Ooostrich-27/pp-gateway/actions/workflows/ci.yml)
[![许可证 MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

pp-gateway 放在宿主 Nginx 和没有账号的原型之间。宿主继续做 TLS。产品 Nginx 听 `127.0.0.1:8080`，先问鉴权进程：这个 cookie 能不能进入某一层路径，例如 `/notes/`。允许之后才转到本机上游。

试用流量不经过 Rust。登记原型会写出 Nginx 的 `location`。未登录或未授权进不到上游。注册资料和「谁进过哪个原型」记在库里，看板从 `GET /api/admin/insights` 读。

鉴权是 musl 静态二进制，数据面是 `nginx:alpine`。Rust 挂了，受保护路径返回 503。坏配置 `nginx -t` 失败则 live 不动，库也不改。占位令牌起不来。不推 `latest`。

单域名，回环上游，不接管 80/443。不是 IdP。

## 接下来

这一版能用。接下来是这四件。

1. 增加原型试用与用户身份的关联分析，以及根据用户反馈进行归因分析，开发接口或内化分析，以给开发者更多决策依据。
2. 增强 Nginx 网关的代理能力，包括增加可选证书，以适应更多情况。
3. 优化 Rust 门禁的效率。
4. 优化 React Portal 的视觉 UI/UX。

同一份在 [ROADMAP.md](ROADMAP.md)。

## 请求怎么走

```mermaid
flowchart TD
  tester[试用者] --> host[宿主 Nginx TLS]
  host --> gw[产品 Nginx 127.0.0.1:8080]
  gw --> portal[门户]
  gw -->|"未授权"| tester
  gw -->|"auth_request"| rust[鉴权进程]
  gw -->|"已授权"| proto[原型]
  rust --> db[(账号 授权 试用记录)]
  rust -->|"生成路由"| gw
```

宿主把这个 `server_name` 全部转到 `127.0.0.1:8080`，并用 `$remote_addr` 写 `X-Real-IP`。产品 Nginx 做限速、`auth_request`、剥前缀、WebSocket。鉴权进程管账号、会话、授权、路由文本、试用记录和反馈。门户是唯一公网 UI。

允许后，转到原型的请求会清掉 Cookie、Authorization 和客户端带来的 `X-Forwarded-For`。原型收到 `X-User-Id` 和 `X-User-Role`。`X-User-Name` 固定为空。邮箱和手机不进这些头。原型自己的 `Set-Cookie` 会被丢掉。

鉴权先查本进程的会话名单。不在名单里的 cookie 直接 401，不查数据库。在名单里的仍以数据库为准。同一前缀下 200、401、403 大约各缓存 1 秒。空的 `pp_session` 不进缓存。`AUTHZ_OK_CACHE_SECONDS` 默认 1，最长 5。加长则放行次数少计。

## 原型怎么接入

浏览器看到 `https://host/notes/xxx`。Nginx 用 `location ^~ /notes/` 和 `proxy_pass http://gw_app_<id>/;`（upstream 带尾斜杠）把前缀剥掉。原型收到的仍是 `/xxx`。`Location: /foo` 由 `proxy_redirect` 改回 `/notes/foo`。

```text
浏览器  GET /notes/api/list
Nginx   命中 /notes/  → 鉴权 → GET /api/list 到 127.0.0.1:9001
原型    按自己的根路径处理
```

`src="/assets/a.js"` 或 `fetch("/api/list")` 会打到网关自己的路径，到不了这个原型。相对路径、`<base href="/notes/">`、构建时 `base: '/notes/'` 可以。网关不改 HTML 正文。

前缀只有一层，例如 `/notes/`。`/app-a/` 不覆盖 `/app-ab/`。`/app-a/` 与 `/app-a/x/` 不能同时登记。`/api/`、`/login/`、`/admin/`、`/internal/` 不能当原型名。上游只允许 `127.0.0.1`，端口不能是 3001 或 8080。

## 试用记录

放行按 `(user_id, app_id)` 累加 hits、刷新 last_seen。不记 URI、query。每个用户每个原型大约每天一条 `authz_allow`，不是 PV。未登录的 401 不记。已登录无授权或授权已到期记 `authz_deny`。到期后不再累加 hits，已有记录保留。留言可带 `app_id`。

看板口径见 [docs/insights.md](docs/insights.md)。

## 试一下

在仓库根目录。要 MySQL 8、Docker、Linux：两个容器都是 host 网络。门户已经打进 Nginx 镜像。`DB_PASSWORD` 和 `INTERNAL_AUTH_TOKEN` 不要含 `replace-me`、`changeme`、`example`，进程会拒绝启动。令牌至少 16 位。

```bash
python -m http.server 9001 --bind 127.0.0.1 --directory examples/static-upstream/alpha &
python -m http.server 9002 --bind 127.0.0.1 --directory examples/static-upstream/beta &

mysql --protocol=TCP -h 127.0.0.1 -P 3306 -u root -p <<'SQL'
CREATE DATABASE IF NOT EXISTS pp_gateway CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS 'pp_gateway'@'127.0.0.1' IDENTIFIED BY 'pp-gateway-local-db';
SQL
mysql --protocol=TCP -h 127.0.0.1 -P 3306 -u root -p pp_gateway < deploy/sql/mysql/001_schema.sql
mysql --protocol=TCP -h 127.0.0.1 -P 3306 -u root -p < deploy/sql/mysql/002_app_grants.sql
```

`mysql -p` 用管理员口令。上面的导入命令适用于新库。存量 0.1.0 库不要执行 `001_schema.sql`，须先运行下面的迁移，再部署新版本：

```bash
mysql --protocol=TCP -h 127.0.0.1 -P 3306 -u root -p pp_gateway < deploy/sql/mysql/003_commercial_insights.sql
mysql --protocol=TCP -h 127.0.0.1 -P 3306 -u root -p < deploy/sql/mysql/002_app_grants.sql
```

两种情况下都需要执行 `002_app_grants.sql` 给运行账号增删改查。`user_app_grants.expires_at` 的 NULL 表示不过期。本机这份授权脚本已经是 `pp_gateway` / `'pp_gateway'@'127.0.0.1'`，运行账号密码就是 `pp-gateway-local-db`。换机器时改 `002` 里的库名、账号、主机，见 [docs/host.md](docs/host.md)。

```bash
export DB_HOST=127.0.0.1 DB_PORT=3306 DB_USER=pp_gateway DB_PASSWORD=pp-gateway-local-db DB_NAME=pp_gateway
export BIND_HOST=127.0.0.1 PORT=3001 PUBLIC_ORIGIN=http://127.0.0.1:8080
export INTERNAL_AUTH_TOKEN=local-internal-token-0123456789
export NGINX_GENERATED_DIR=/var/lib/pp-gateway/nginx
sudo mkdir -p "$NGINX_GENERATED_DIR"
sudo chmod 1777 "$NGINX_GENERATED_DIR"
```

只跑鉴权进程、不配产品 Nginx 时，不要设 `NGINX_GENERATED_DIR`。

```bash
docker build -f Dockerfile.auth -t pp-gateway-auth:0.1.0 .
docker build -f Dockerfile.nginx -t pp-gateway-nginx:0.1.0 .
```

或：

```bash
PP_GATEWAY_AUTH_IMAGE=pp-gateway-auth:0.1.0 PP_GATEWAY_NGINX_IMAGE=pp-gateway-nginx:0.1.0 \
  docker compose -f deploy/docker-compose.yml build
```

标签用 `0.1.0` 这种版本。不推 `latest`。名字占用时先 `docker rm -f pp-gateway-auth pp-gateway-nginx`。

```bash
docker run -d --name pp-gateway-auth --network host \
  -e BIND_HOST -e PORT -e DB_HOST -e DB_PORT -e DB_USER -e DB_PASSWORD -e DB_NAME \
  -e PUBLIC_ORIGIN -e INTERNAL_AUTH_TOKEN -e NGINX_GENERATED_DIR \
  -v "$NGINX_GENERATED_DIR:$NGINX_GENERATED_DIR" \
  pp-gateway-auth:0.1.0
docker run -d --name pp-gateway-nginx --network host \
  -e INTERNAL_AUTH_TOKEN -e NGINX_GENERATED_DIR=/etc/nginx/generated \
  -v "$NGINX_GENERATED_DIR:/etc/nginx/generated" \
  pp-gateway-nginx:0.1.0
for _ in $(seq 1 30); do curl -fsS http://127.0.0.1:8080/ready && break; sleep 2; done
docker exec \
  -e BOOTSTRAP_ADMIN_PASSWORD=admin-pass-9 \
  -e BOOTSTRAP_ADMIN_EMAIL=admin@pp-gateway.local \
  -e BOOTSTRAP_ADMIN_PHONE=13800138000 \
  pp-gateway-auth ./pp-gateway bootstrap-admin admin
```

`-e BIND_HOST` 把当前 shell 的同名变量送进容器。注册账号没有任何试用授权。先登记 `/alpha/`，授予后再打开。

```bash
origin=http://127.0.0.1:8080
curl -fsS -o /dev/null -c /tmp/pp-admin -H "Origin: $origin" -H 'Content-Type: application/json' \
  -d '{"username":"admin","password":"admin-pass-9"}' "$origin/api/login"
curl -fsS -o /dev/null -c /tmp/pp-user -H "Origin: $origin" -H 'Content-Type: application/json' \
  -d '{"username":"tester1","password":"tester-pass-1","company":"试用公司","title":"工程师","email":"tester1@pp-gateway.local","phone":"13900001111","industry":"软件"}' \
  "$origin/api/auth/register"
user_id=$(curl -fsS -b /tmp/pp-user "$origin/api/me" | sed -n 's/.*"id":\s*\([0-9][0-9]*\).*/\1/p')
app=$(curl -fsS -b /tmp/pp-admin -H "Origin: $origin" -H 'Content-Type: application/json' \
  -d '{"slug":"alpha","name":"Alpha","path_prefix":"/alpha/","upstream_port":9001}' \
  "$origin/api/admin/apps")
app_id=$(printf '%s' "$app" | sed -n 's/.*"id":\s*\([0-9][0-9]*\).*/\1/p')
curl -fsS -o /dev/null -b /tmp/pp-admin -H "Origin: $origin" -H 'Content-Type: application/json' \
  -d "{\"user_id\":${user_id},\"app_id\":${app_id}}" "$origin/api/admin/grants"
sleep 2
curl -fsS -b /tmp/pp-user "$origin/alpha/"
```

正文里有 `alpha-ok`。浏览器打开 `http://127.0.0.1:8080/alpha/`。

改门户界面时在 `portal/` 执行 `npm run dev`，页面在 `http://127.0.0.1:5173`。试用网关仍是上面的 `http://127.0.0.1:8080/alpha/`。

上服务器见 [docs/host.md](docs/host.md)。目录和失败行为见 [docs/architecture.md](docs/architecture.md)。

## 账号

登录和注册只在门户。`POST /api/auth/register` 走 JSON。注册成功写下会话，角色固定是 `user`，没有任何试用授权。请求里带了角色，程序不读。

用户名 2 到 40 个字，可以是中文，不能有空白或不可见格式字符。比较时不区分大小写，`Admin` 和 `admin` 是同一个名字，注册后不能改。密码 8 到 128 位。公司、职位、邮箱、手机必填。部门、行业、简介可以空着。邮箱存小写 ASCII。手机是 11 位、以 1 开头的数字。邮箱和手机可以重复。

`admin`、`root`、`system`，以及已经属于管理员的用户名，不能用来公开注册。注册码不对、名字被保留、用户名已被占用，都返回「注册没有成功」。密码太短、邮箱或手机格式不对，会返回具体原因。

不设置 `REGISTER_CODE`，或把它留空，注册开放。设置之后至少 12 个字符。不要用 `replace-me`、`changeme`、`example` 这类占位词，进程会拒绝启动。

已登录用户用 `PATCH /api/auth/profile` 改公司、职位、部门、行业、简介、邮箱、手机。没传的字段保持原值。不能从这里改用户名、角色、密码或是否启用。

`GET /api/notes`、`POST /api/notes`、`DELETE /api/notes/{id}` 只碰当前用户自己的留言。POST 可带 `app_id`。每人最多 100 条，一条最多 2000 字。停用账号不删留言，也不删已有授权。

管理员可以建用户、改角色、停用、吊销会话、登记或删除试用路径、单条授予或收回、用一份列表替换某人的全部授权。`GET /api/admin/grants` 返回 `{ grants: [{ user_id, app_id, expires_at }] }`，要管理员，不检查 Origin。`expires_at` 是 Unix 秒，`null` 表示不过期。授予可带 `expires_at`，省略或 `null` 表示不过期；再授予会改这个时间。收回删掉这一行。到期后鉴权是 403「没有该试用权限」。整表替换写成不过期。授予和收回仍要 Origin。`app_ids` 必须出现。空数组表示清空授权。管理员没有授权行也能进入试用路径，靠的是角色。不能停用自己、吊销自己的会话、删除自己，也不能取消自己的管理员角色。删除用户是停用，行还在，用户名仍然被占着。

写操作要求请求头 `Origin` 等于 `PUBLIC_ORIGIN`。比较时去掉末尾的 `/`。读接口不检查。请求体上限：接口 64KB，试用默认 16MB。

## 接口

| 方法 | 路径 | 谁可以调用 |
| --- | --- | --- |
| GET | `/health` | 存活。不查数据库 |
| GET | `/ready` | 数据库可读，且最近一次路由生成成功 |
| POST | `/logout` | 要带 Origin |
| POST | `/api/login` | 公开。要带 Origin |
| POST | `/api/auth/register` | 公开。要带 Origin |
| PATCH | `/api/auth/profile` | 已登录。要带 Origin |
| GET | `/api/me` | 已登录。返回自己的资料和 `app_ids` |
| GET | `/api/apps` | 已登录。普通用户只看到已授权的原型 |
| GET, POST | `/api/notes` | 已登录。POST 要带 Origin |
| DELETE | `/api/notes/{id}` | 已登录，且这条属于自己。要带 Origin |
| GET | `/internal/authz` | Nginx 子请求。必须带 `X-Internal-Token` |
| GET | `/internal/login-redirect` | Nginx 内部跳转 |
| GET | `/api/admin/gateway` | 管理员。数据面同步状态 |
| GET | `/api/admin/insights` | 管理员。试用情况 |

`GET /health` 不查库。鉴权容器的 HEALTHCHECK 执行 `pp-gateway healthcheck`，会 ping 数据库。`GET /ready` 还要最近一次路由生成成功。产品 Nginx 的 HEALTHCHECK 请求 `/health`。

管理接口都在 `/api/admin/`：用户、角色、停用、吊销会话、试用路径、授权、审计。Nginx 对登录/注册按来源地址限制到每分钟 5 次，突发 5 次。`/api/admin/` 每分钟 30 次，突发 20 次。同一小写用户名和 `X-Real-IP` 在 5 分钟内登录失败 5 次后，再锁 5 分钟，返回 429「登录失败次数过多，请稍后再试」；锁定期间不验密码、不记登录失败。这张表在进程内存，最多 1024 条，重启清空；记满时新的键直接拒绝。

## 镜像

同一 git 标签打 `pp-gateway-auth` 和 `pp-gateway-nginx`。不推 `latest`。构建 `--locked`。压缩包挂到该标签的 GitHub Release。

门户字体 Fraunces、Newsreader、Noto Serif SC 为 SIL OFL 1.1，文本在 `portal/src/fonts/`。

## 不做

不上 OpenResty、服务发现、熔断、gRPC。不接管 80/443。上游不是任意 Host。不做多实例共享会话名单。不做页面埋点、会话回放、漏斗。邮箱和手机不进 Nginx 头，也不进看板默认列。

[架构](docs/architecture.md) · [接入](docs/host.md) · [洞察](docs/insights.md) · [安全](SECURITY.md)
