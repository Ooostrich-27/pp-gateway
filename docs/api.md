# 接口

接口使用 JSON，报错信息是可以直接显示给用户的中文。登录状态保存在 `pp_session` cookie 里。

所有写操作都要求请求头 `Origin` 与 `PUBLIC_ORIGIN` 一致，比较时忽略末尾的 `/`。读操作不检查。接口请求体最大 64 KB。

## 账号规则

| 字段 | 规则 |
| --- | --- |
| `username` | 2 到 40 个字符，可以用中文，不能有空白。不区分大小写，注册后不能修改 |
| `password` | 8 到 128 位 |
| `company`、`title`、`email`、`phone` | 必填。手机号是 1 开头的 11 位数字。邮箱和手机号可以重复 |
| `department`、`industry`、`company_size`、`use_case`、`referral_source`、`bio` | 选填 |
| `register_code` | 设置了 `REGISTER_CODE` 时必须填写正确 |

- 公开注册的账号角色固定为 `user`，默认没有任何原型的权限。注册成功后直接登录。
- `admin`、`root`、`system` 和管理员已经使用的用户名不能注册。
- 注册码错误、用户名被保留、用户名已被占用，都返回同一句「注册没有成功」，避免被用来试探账号是否存在。
- 同一用户名和来源地址在 5 分钟内登录失败 5 次，会锁定 5 分钟，期间返回 429。
- 忘记密码时由管理员重置。

## 公开接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/health` | 进程是否存活，不访问数据库 |
| GET | `/ready` | 数据库可读，并且最近一次路由发布成功 |
| POST | `/api/login` | 登录 |
| POST | `/api/auth/register` | 注册并登录 |
| POST | `/logout` | 退出登录 |

## 登录后可用

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/me` | 自己的资料和已开通的原型编号 |
| PATCH | `/api/auth/profile` | 修改资料。没有传的字段保持不变，不能修改用户名和角色 |
| POST | `/api/auth/password` | 修改密码，字段为 `current_password` 和 `new_password`。成功后其他会话全部失效 |
| GET | `/api/apps` | 可以使用的原型。管理员看到全部 |
| GET | `/api/notes` | 自己写过的留言 |
| POST | `/api/notes` | 写留言，字段为 `content`、可选的 `app_id` 和 `category` |
| DELETE | `/api/notes/{id}` | 删除自己的留言 |

留言每条最多 2000 字，每人最多 100 条。`category` 可以是 `feedback`、`bug`、`feature` 或 `intent`，不填按 `feedback` 处理。试用者之间看不到彼此的留言，管理员在洞察里能看到最近 30 条。

## 管理员接口

以下路径都以 `/api/admin` 开头。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET、POST | `/users` | 用户列表，新建用户 |
| PATCH | `/users/{id}/status` | 启用或停用，字段为 `active` |
| PATCH | `/users/{id}/role` | 修改角色，字段为 `role`，取值 `admin` 或 `user` |
| PATCH | `/users/{id}/grants` | 用 `app_ids` 替换某人的全部授权，都不设到期时间。空数组表示全部收回 |
| POST | `/users/{id}/password` | 重置密码，字段为 `password` |
| POST | `/users/{id}/revoke-sessions` | 让某人的所有会话失效 |
| DELETE | `/users/{id}` | 停用账号。记录保留，用户名不会释放 |
| GET、POST | `/apps` | 原型列表，登记原型 |
| DELETE | `/apps/{id}` | 移除原型。试用记录保留 |
| GET | `/grants` | 全部授权 |
| POST | `/grants` | 开通试用，字段为 `user_id`、`app_id` 和可选的 `expires_at`。再次提交会更新到期时间 |
| DELETE | `/grants` | 收回试用，字段为 `user_id` 和 `app_id` |
| GET | `/events` | 操作日志 |
| DELETE | `/events` | 清理 7 天前的访问记录，登录、注册和管理操作不会删除 |
| GET | `/gateway` | 最近一次路由发布的状态 |
| GET | `/insights` | 洞察数据，含义见[洞察口径](insights.md) |

`expires_at` 是 Unix 时间，单位为秒，不填或为 `null` 表示不限时间。

管理员不能停用或删除自己、取消自己的管理员角色，也不能吊销自己的会话。

## 内部接口

`/internal/authz` 和 `/internal/login-redirect` 只供网关 Nginx 调用，不要对外开放。前者必须带上正确的 `X-Internal-Token`。

## 限流

| 位置 | 登录和注册 | 管理接口 |
| --- | --- | --- |
| 网关 Nginx，按来源地址 | 每分钟 30 次，突发 20 次 | 每分钟 120 次，突发 60 次 |
| 鉴权服务，默认值 | 登录每分钟 10 次，注册每分钟 5 次 | 用户列表每分钟 30 次 |

鉴权服务的限额可以用环境变量调整，见[部署](host.md#配置项)。
