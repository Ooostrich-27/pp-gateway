# examples

两个静态页，听 9001 / 9002。

```bash
python -m http.server 9001 --bind 127.0.0.1 --directory examples/static-upstream/alpha
python -m http.server 9002 --bind 127.0.0.1 --directory examples/static-upstream/beta
```

登记 `/alpha/` → 9001、`/beta/` → 9002。未登录应去登录。授权后页面是 `alpha-ok` / `beta-ok`。
