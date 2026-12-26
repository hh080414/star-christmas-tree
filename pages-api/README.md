# 共享接口（Cloudflare Pages Functions）

这是线上使用的共享接口，也是免 VPN 的完整网页镜像：<https://star-christmas-api.pages.dev>。
`public/` 里放着电脑版和 `phone-site/` 手机版静态文件；`functions/` 提供同一个 `/api`。
接口代码 `functions/api/[[path]].js` 由 `worker/worker.js` 生成，读写同一个 D1 数据库。

重新部署：

```bash
cd star-christmas-tree/pages-api
wrangler pages deploy public --project-name star-christmas-api --branch main
```

`wrangler.toml` 里已经绑定了 D1（变量名 `DB`）与 `RATE_LIMIT` / `ALLOWED_ORIGIN`。
