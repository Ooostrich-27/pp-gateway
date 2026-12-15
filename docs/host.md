# 接入

空库。DBA 执行 `deploy/sql/mysql/001_schema.sql`（已有 0.1.0 实例升级执行 `deploy/sql/mysql/003_commercial_insights.sql`），再打开 `deploy/sql/mysql/002_app_grants.sql`，把库名、账号、主机改成真实值后执行。进程不建表。授权到期是 `user_app_grants.expires_at`，NULL 表示不过期。

## 宿主 Nginx

`http { }` 放 [deploy/host-nginx/http/pp-gateway.http.conf.template](../deploy/host-nginx/http/pp-gateway.http.conf.template)。这个站点的 `server { }` 放 [deploy/host-nginx/server/pp-gateway.server.conf.template](../deploy/host-nginx/server/pp-gateway.server.conf.template)。

这个 `server_name` 全部转到 `127.0.0.1:8080`。不要在宿主写试用 `location` 或 `auth_request`。`X-Real-IP` 用 `$remote_addr`。模板会清掉客户端的 `X-Forwarded-For`。

## 容器

填 `deploy/.env`，在 `deploy/` 执行 `bash deploy.sh`。镜像是同一标签的 `pp-gateway-auth` 和 `pp-gateway-nginx`。不要用 `latest`。

两个容器 `network_mode: host`。生成目录 `PP_GATEWAY_GEN_DIR`，默认 `/var/lib/pp-gateway/nginx`，脚本建成 `1777`。Rust 写 staging，Nginx `nginx -t` 后切 live。

登录/注册：每分钟 5 次，突发 5。`/api/admin/`：每分钟 30 次，突发 20。`AUTHZ_OK_CACHE_SECONDS` 默认 1，最长 5。

转到原型时清 Cookie、Authorization、客户端 `X-Forwarded-For`，隐藏 `Set-Cookie`，只转 `X-User-Id`、`X-User-Role`。鉴权子请求用 `X-Real-IP`，不用 `$remote_addr`。`/internal/stub_status` 仅 127.0.0.1。

## 原型

听 `127.0.0.1:<端口>`。对外是 `/前缀/`。进程里仍是 `/`。不要用站点根绝对路径拉自己的资源。

```bash
docker exec -e BOOTSTRAP_ADMIN_PASSWORD='至少 8 位' \
  -e BOOTSTRAP_ADMIN_EMAIL='admin@pp-gateway.local' \
  -e BOOTSTRAP_ADMIN_PHONE='13800000000' \
  pp-gateway-auth ./pp-gateway bootstrap-admin admin
```

`bash deploy/check.sh` 查 CR、BOM、首尾空格和占位令牌。不打印令牌原文。
