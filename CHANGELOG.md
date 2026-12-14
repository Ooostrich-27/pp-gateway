# 变更

接下来见 [README](README.md#接下来)。同一份在 [ROADMAP.md](ROADMAP.md)。

## 0.1.0

第一次公开源码。

宿主继续终止 TLS。产品 Nginx 听 `127.0.0.1:8080`，按前缀剥掉路径，再代理到本机上游。Rust 管账号、会话和授权。授权可以带到期时间，空着表示不过期，到期后按没有授权拒绝。同一用户名和来源地址在 5 分钟内登录失败 5 次，再锁 5 分钟。门户是唯一公网 UI。看板给出谁进过哪个原型。鉴权进程是 musl 静态二进制，数据面是 nginx:alpine。空库执行 `deploy/sql/mysql/001_schema.sql`，再执行 `002_app_grants.sql`。进程不建表。

接下来见 [README](README.md#接下来)。
