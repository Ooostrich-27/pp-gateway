# 架构

```text
浏览器
  -> 宿主 Nginx    TLS，X-Real-IP = $remote_addr
    -> 127.0.0.1:8080  产品 Nginx（nginx:alpine，非 root）
         /              门户静态文件
         /api/*         127.0.0.1:3001  鉴权进程（musl / distroless）
         /notes/xxx     auth_request -> 鉴权
                        200 -> proxy_pass 127.0.0.1:<port>/xxx
```

产品 Nginx 和鉴权进程都是 `network_mode: host`，只听回环。公网只有宿主的 443。

鉴权挂了：受保护路径 503。`/health` 不查库。`/ready` 要求库可读且最近一次路由生成成功。

## 路由

`apps` 里有前缀和上游端口。真正匹配请求的是 Nginx `location`。登记和删除拿同一把锁：写 `staging/` → `nginx -t` → 换成 live → reload。`nginx -t` 失败则恢复 live，这次写库回滚。空库生成的 conf 只有门户和 `/api`。

upstream 名是 `gw_app_<id>`。写进 conf 的只有数字和已经规范化的 `/slug/`。

前缀是否合法、会不会互相包含，只在 `src/domain/`。`nginxgen` 和 `authz` 都调用它。

| 目录 | 职责 |
| --- | --- |
| `src/domain/` | 前缀、用户名。无 IO |
| `src/nginxgen/` | App 列表 → Nginx 文本 |
| `src/http/` | 路由适配 |
| `src/db/` | SQL |
| `portal/` | Vite 门户。静态页，由产品 Nginx 提供 |
| `nginx/` | 数据面 conf、reload |
| `deploy/` | 容器和宿主片段 |

洞察在服务端聚合，见 [insights.md](insights.md)。

## 资源

鉴权镜像无 shell。数据面 alpine + inotify。Argon2 在阻塞线程上算，同时两个槽。会话名单 miss 不打库。名单在内存里，第二份进程看不到。
