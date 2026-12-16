# 洞察

`GET /api/admin/insights`。管理员。门户不在浏览器里算这些数。不记原型页内点击。

| 字段 | 含义 |
| --- | --- |
| 放行 | `(user_id, app_id)` 上 hits+1、刷新 last_seen。无 URI |
| `authz_allow` | 每用户每原型大约每天一条（进程内按日去重，减少数据库写入） |
| `authz_deny` | 已登录、无该原型授权或授权已到期。未登录的 401 不记 |
| 留言 | 可带 `app_id` 与 `category`（`feedback` / `bug` / `feature` / `intent`） |
| 原型统计 | 每个原型展示当前有效授权人数、试用人数、复访人数、放行/拒绝次数、留言总数及各分类数 |
| 登录 | `login_success`，最近 14 天按日 |
| 进过门户 | 登录成功过的独立人数 |
| `funnel` | 注册 → 有效授权 → 登录门户 → 实际进入原型 → 复访深度试用 → 提交反馈 |
| `company_sizes` / `referral_sources` / `use_cases` | 客群规模、获客渠道、试用场景的注册人数与实际试用激活人数对比 |
| `high_intent_leads` | 按总放行次数与最近活跃排序的线索榜。邮箱、手机不进默认列 |
| `feedback_attribution` | 留言分类、反馈人企业画像、关联原型及该用户在该原型上的实际放行次数 |
| 交叉 | 身份字段 + 用过的原型 |

`AUTHZ_OK_CACHE_SECONDS` 默认 1，最长 5。同一会话同一前缀在缓存期内走 Nginx 与 Rust 进程内短缓存；管理员改角色、停用账号或变更授权会即时失效进程内缓存。到期不再增加新的 hits，已有试用记录保留。
