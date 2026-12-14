# 安全

公网只开宿主 Nginx 的 443。鉴权听 `127.0.0.1:3001`，产品 Nginx 听 `127.0.0.1:8080`。不要改到公网地址。改到公网后，调用方可以自己写 `X-Real-IP`。

`GET /health` 不查登录，也不查数据库。`GET /ready` 查数据库和路由。不要把 `/internal/stub_status` 和 `/internal/authz` 做成公网 location。鉴权挂了，受保护路径 503。

## 配置

`PUBLIC_ORIGIN` 等于浏览器地址栏中的源，不带路径。登录、注册、登出、改资料、留言的写、管理端的写，都要求 `Origin` 与它相同。比较时去掉末尾的 `/`。读接口不检查。

未设置 `COOKIE_SECURE` 时，源以 `https://` 开头就加 `Secure`。cookie 是 HttpOnly、`SameSite=Lax`，默认路径 `/`。`COOKIE_NAME` 保持 `pp_session`。授权缓存键和空 cookie 判断都写死了这个名字。

`INTERNAL_AUTH_TOKEN` 至少 16 个字符，不能是 `replace-me`、`changeme`、`example`。`location = /internal/authz` 必须带 `internal`。路径中含 `..`、`//` 或 `%2e` 时拒绝。

`REGISTER_CODE` 不设置或留空时，注册开放。设置后至少 12 个字符。注册码不对、用户名是保留字、用户名已被占用，对外都是「注册没有成功」。

转到原型的请求清空 Cookie、Authorization 和客户端 `X-Forwarded-For`，隐藏原型的 `Set-Cookie`。原型得到 `X-User-Id` 和 `X-User-Role`。邮箱和手机不放进这些头。

进程按 `X-Real-IP` 计数。登录先按地址限速，再按用户 id。同一小写用户名和 `X-Real-IP` 在 5 分钟内登录失败 5 次后，再锁 5 分钟：内存最多 1024 条，进程重启清空，锁定期间不验密码、不写登录失败，记满时新的键直接拒绝。请求体：接口 64KB，试用默认 16MB。运行账号只有 `SELECT`、`INSERT`、`UPDATE`、`DELETE`。连接 RDS 时 `DB_SSL=true`。

Nginx 授权缓存目录是 `/var/cache/nginx/pp_gateway`。缓存键包含原始会话 cookie。生成的路由文件不含令牌。含令牌的 conf 在 `/tmp`，0640。

## 会话

cookie 中是 32 字节随机令牌的十六进制，库内保存 SHA-256。密码哈希为 Argon2id。进程内存中有一份已签发会话的哈希名单。不在名单中的 cookie 直接 401，不访问数据库。名单中的会话以数据库为准。

Nginx 对 200、401、403 大约各缓存 1 秒。放行缓存最长 5 秒。禁用、收回或授权到期后，已缓存的放行在过期前仍然有效。`expires_at` 为空表示授权不过期。

试用页面与 `/api` 在同一域名时，页面中的脚本可以让浏览器附带 cookie 调用这些接口。cookie 为 HttpOnly。这份部署不拆域名。

## 报告

优先使用 GitHub 私人安全公告。说明版本和 Nginx 的接入方式。不要附上令牌、数据库密码、注册码或会话 cookie。
