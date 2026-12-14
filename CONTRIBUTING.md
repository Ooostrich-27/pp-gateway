# 参与

前缀、生成、匹配、试用计数有表驱动测试。改这些先补用例。规则只放 `src/domain/`。门户不要在浏览器里聚合审计。

```bash
cargo fmt --all
cargo clippy --locked --all-targets -- -D warnings
cargo test --locked
cd portal && npm ci && npm run build
bash deploy/check.sh
```

不要提交 `.env`、令牌、`portal/dist/`、`node_modules`。用户可见的报错用中文。注释只写不变量和为什么。

推 `v*` 标签发版。CI 构建 `pp-gateway-auth` 和 `pp-gateway-nginx`。
