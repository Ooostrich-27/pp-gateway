# 本机运行

这份文档带你在一台 Linux 机器上完整运行 pp-gateway：建库、构建镜像、创建管理员、登记一个示例原型，最后用试用者的身份打开它。

只想看门户界面的话，用[快速预览](../README.md#快速预览)就够了。

## 准备

- Linux。两个容器都使用 host 网络。
- Docker。
- MySQL 8，监听 `127.0.0.1:3306`。
- Python 3，用来启动两个示例页面。

以下命令都在仓库根目录执行。文中的口令只适合本机试验，不要用在服务器上。

## 1. 启动示例原型

```bash
python3 -m http.server 9001 --bind 127.0.0.1 --directory examples/static-upstream/alpha &
python3 -m http.server 9002 --bind 127.0.0.1 --directory examples/static-upstream/beta &
```

## 2. 建库

```bash
mysql --protocol=TCP -h 127.0.0.1 -P 3306 -u root -p <<'SQL'
CREATE DATABASE IF NOT EXISTS pp_gateway CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS 'pp_gateway'@'127.0.0.1' IDENTIFIED BY 'pp-gateway-local-db';
SQL
mysql --protocol=TCP -h 127.0.0.1 -P 3306 -u root -p pp_gateway < deploy/sql/mysql/001_schema.sql
mysql --protocol=TCP -h 127.0.0.1 -P 3306 -u root -p < deploy/sql/mysql/002_app_grants.sql
```

`001_schema.sql` 建表，`002_app_grants.sql` 给运行账号增删改查的权限。鉴权服务自己不会建表。

## 3. 设置环境变量

```bash
export DB_HOST=127.0.0.1 DB_PORT=3306 DB_USER=pp_gateway DB_PASSWORD=pp-gateway-local-db DB_NAME=pp_gateway
export BIND_HOST=127.0.0.1 PORT=3001 PUBLIC_ORIGIN=http://127.0.0.1:8080
export INTERNAL_AUTH_TOKEN=local-internal-token-0123456789
export NGINX_GENERATED_DIR=/var/lib/pp-gateway/nginx
sudo mkdir -p "$NGINX_GENERATED_DIR"
sudo chmod 1777 "$NGINX_GENERATED_DIR"
```

`INTERNAL_AUTH_TOKEN` 至少 16 个字符。口令和令牌里不要出现 `replace-me`、`changeme`、`example`，否则服务会拒绝启动。

## 4. 构建并启动

```bash
docker build -f Dockerfile.auth -t pp-gateway-auth:0.1.0 .
docker build -f Dockerfile.nginx -t pp-gateway-nginx:0.1.0 .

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
```

如果提示容器名已被占用，先执行 `docker rm -f pp-gateway-auth pp-gateway-nginx`。

## 5. 创建管理员

```bash
docker exec \
  -e BOOTSTRAP_ADMIN_PASSWORD=admin-pass-9 \
  -e BOOTSTRAP_ADMIN_EMAIL=admin@pp-gateway.local \
  -e BOOTSTRAP_ADMIN_PHONE=13800138000 \
  pp-gateway-auth ./pp-gateway bootstrap-admin admin
```

现在可以用 `admin` 登录 `http://127.0.0.1:8080`，在「原型管理」里登记原型，在「访问控制」里开通试用。

## 6. 用命令行走一遍

下面的脚本注册一个试用者，登记 `/alpha/`，给他开通，再以他的身份打开。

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

最后一条命令的输出里有 `alpha-ok`，说明整条链路已经通了。

## 开发门户

改门户界面时，在 `portal/` 里执行下面其中一条，页面地址都是 `http://127.0.0.1:5173`。

| 命令 | 用途 |
| --- | --- |
| `npm run dev:preview` | 使用内存里的示例数据，不需要后端 |
| `npm run dev` | 连接本机 3001 端口上的鉴权服务。启动鉴权服务时把 `PUBLIC_ORIGIN` 设为 `http://127.0.0.1:5173`，否则登录等写操作会被拒绝 |

只运行鉴权服务、不启动网关 Nginx 时，不要设置 `NGINX_GENERATED_DIR`。
