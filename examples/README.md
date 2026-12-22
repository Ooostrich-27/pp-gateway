# 示例

| 位置 | 内容 |
| --- | --- |
| `static-upstream/alpha/`、`static-upstream/beta/` | 两个静态页面，用来充当原型 |
| `ci-smoke.sh` | CI 使用的冒烟测试，覆盖登录、授权和转发 |

在仓库根目录启动两个示例页面：

```bash
python3 -m http.server 9001 --bind 127.0.0.1 --directory examples/static-upstream/alpha
python3 -m http.server 9002 --bind 127.0.0.1 --directory examples/static-upstream/beta
```

在门户里把 `/alpha/` 登记到 9001 端口，把 `/beta/` 登记到 9002 端口。没有登录时打开会跳转到登录页，开通之后页面上会显示 `alpha-ok` 或 `beta-ok`。

完整步骤见[本机运行](../docs/local.md)。
