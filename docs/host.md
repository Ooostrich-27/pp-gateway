# 部署

这份文档说明怎么把 pp-gateway 部署到一台服务器。你需要准备：

- 一台装有 Docker 和 compose v2 的 Linux 服务器。
- 一个 MySQL 8 数据库，云数据库也可以。
- 一个域名和它的证书，由服务器上已有的 Nginx 使用。

## 1. 数据库

新建一个空库和一个运行账号，然后由有管理权限的账号执行：

1. 在新库里执行 `deploy/sql/mysql/001_schema.sql`，建立全部表。
2. 打开 `deploy/sql/mysql/002_app_grants.sql`，把库名、账号和主机改成真实值，再执行。

运行账号只需要增删改查，不需要修改表结构。鉴权服务启动时不会建表，缺表时日志会写明要执行哪个文件。

## 2. 容器

每个 `v*` 版本都会在 GitHub Release 里提供两个镜像压缩包。也可以自己构建后推到私有仓库。

```bash
cd deploy
bash deploy.sh
```

第一次执行会生成 `deploy/.env`。填写之后再执行一次，脚本会检查配置、取得镜像、启动容器，并等待健康检查通过。它不会修改宿主 Nginx，也不会建表。

`PP_GATEWAY_SOURCE` 决定镜像从哪里来：

| 取值 | 需要填写 |
| --- | --- |
| `registry`（默认） | `PP_GATEWAY_AUTH_IMAGE`、`PP_GATEWAY_NGINX_IMAGE` |
| `archive` | 上面两项，加上压缩包路径 `PP_GATEWAY_AUTH_ARCHIVE`、`PP_GATEWAY_NGINX_ARCHIVE` |

请使用明确的版本标签，不要使用 `latest`。两个镜像的版本要保持一致。

`bash deploy/check.sh` 可以单独检查配置文件里的换行符、多余空格和占位令牌，不会打印令牌内容。

## 3. 宿主 Nginx

仓库提供了两份模板：

| 模板 | 放在哪里 |
| --- | --- |
| [`pp-gateway.http.conf.template`](../deploy/host-nginx/http/pp-gateway.http.conf.template) | `http { }` 里 |
| [`pp-gateway.server.conf.template`](../deploy/host-nginx/server/pp-gateway.server.conf.template) | 这个域名的 `server { }` 里 |

配置时请注意：

- 整个域名都转给 `127.0.0.1:8080`，不要在宿主 Nginx 上为单个原型写 `location` 或 `auth_request`。
- `X-Real-IP` 必须使用 `$remote_addr`。限流和登录锁定都依赖它。
- 不要把 3001 和 8080 端口开放到公网，原因见[安全](../SECURITY.md)。

## 4. 创建管理员

```bash
docker exec -e BOOTSTRAP_ADMIN_PASSWORD='至少 8 位' \
  -e BOOTSTRAP_ADMIN_EMAIL='admin@example.com' \
  -e BOOTSTRAP_ADMIN_PHONE='13800000000' \
  pp-gateway-auth ./pp-gateway bootstrap-admin admin
```

用这个账号登录门户，然后按照[接入原型](prototypes.md)登记第一个原型。

## 配置项

鉴权服务通过环境变量读取配置。使用 `deploy.sh` 时写在 `deploy/.env` 里。

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PUBLIC_ORIGIN` | `http://127.0.0.1` | 浏览器地址栏里的源，例如 `https://try.example.com`，不带路径 |
| `INTERNAL_AUTH_TOKEN` | 必填 | 网关与鉴权服务之间的令牌，至少 16 个字符 |
| `DB_HOST`、`DB_USER`、`DB_PASSWORD`、`DB_NAME` | 必填 | 数据库连接 |
| `DB_PORT` | `3306` | 数据库端口 |
| `DB_POOL_SIZE` | `8` | 连接池大小 |
| `DB_SSL`、`DB_SSL_CA_FILE` | 关闭 | 通过网络访问云数据库时建议开启 |
| `REGISTER_CODE` | 空 | 留空表示开放注册，填写后至少 12 个字符 |
| `SESSION_TTL_SECONDS` | `604800` | 会话有效期，默认 7 天 |
| `COOKIE_SECURE` | 跟随 `PUBLIC_ORIGIN` | 源以 `https://` 开头时自动开启 |
| `LOGIN_RATE_LIMIT` | `10` | 每个来源地址每分钟的登录次数 |
| `REGISTER_RATE_LIMIT` | `5` | 每个来源地址每分钟的注册次数 |
| `ADMIN_RATE_LIMIT` | `30` | 每个管理员每分钟查询用户列表的次数 |
| `AUTHZ_OK_CACHE_SECONDS` | `1` | 鉴权结果的缓存时间，最长 5 秒 |
| `PP_GATEWAY_GEN_DIR` | `/var/lib/pp-gateway/nginx` | 宿主机上存放路由配置的目录，由 `deploy.sh` 创建 |

`COOKIE_NAME` 请保持默认的 `pp_session`，网关 Nginx 的缓存规则依赖这个名字。
