# 贡献指南

感谢你愿意花时间改进 pp-gateway。小的修复可以直接提交合并请求。新功能或较大的改动，请先开一个 issue 说明想解决的问题，确认方向后再动手。

## 开发环境

- Rust：版本由 `rust-toolchain.toml` 指定。
- Node.js 22.12 或更新的版本。
- 修改后端或网关时，还需要 Docker 和 MySQL 8。完整步骤见[本机运行](docs/local.md)。

只改门户的话，用 `cd portal && npm run dev:preview` 就能看到效果。

## 约定

- 路径、用户名、资料等规则只写在 `src/domain/`，其他地方调用它。
- 修改路径规则、路由生成、匹配或访问计数之前，先补上对应的表驱动测试。
- 洞察数据在服务端计算，不要在浏览器里汇总日志。口径有变化时同步修改[洞察口径](docs/insights.md)。
- 用户看到的文字用中文，写成完整的句子，说清楚发生了什么、接下来怎么做。
- 注释只写不变量和原因，不复述代码。
- 接口、配置项或部署步骤有变化时，同时更新文档。

## 提交前检查

```bash
cargo fmt --all
cargo clippy --locked --all-targets -- -D warnings
cargo test --locked
bash deploy/check.sh
cd portal && npm ci && npm run build
```

不要提交 `.env`、令牌、`portal/dist/` 和 `node_modules/`。

## 分支和提交

从最新的 `main` 创建分支，一个分支只做一件事。

提交信息使用英文，格式遵循 [Conventional Commits](https://www.conventionalcommits.org/)：

```text
fix(nginx): keep the previous config when nginx -t fails

A rejected config used to trigger repeated reloads. Restore staging and
publish once more from the database instead.
```

常用类型有 `feat`、`fix`、`refactor`、`docs`、`test`、`ci` 和 `chore`。标题用祈使句，不超过 72 个字符。需要解释原因时写在正文里。

## 合并请求

- 说明改了什么、为什么改，以及你怎么验证的。
- 界面有变化时附上截图。
- CI 全部通过后才能合并。合并时会压缩成一个提交。
- 用户能感受到的变化，请写进 [CHANGELOG.md](CHANGELOG.md) 的「未发布」。

## 发布

维护者推送 `v*` 标签后，CI 会构建两个镜像，并把压缩包上传到对应的 GitHub Release。不发布 `latest` 标签。
