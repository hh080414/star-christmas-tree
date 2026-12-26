星愿圣诞树 · 手机版（单文件网页 + 小配置）
免 VPN 在线地址：https://star-christmas-api.pages.dev/phone-site/
在线地址：https://hh080414.github.io/star-christmas-tree/phone-site/
电脑版地址：https://hh080414.github.io/star-christmas-tree/

1. 只想在手机上看：解压后直接点 index.html。config.js 已填好共享接口，需要联网才能看到大家写的信；想离线演示，把 config.js 的 apiBase 清空。
2. 想放到 GitHub 上给大家看：
   - 新建空仓库
   - 上传本文件夹里的 index.html、config.js、.nojekyll（其余说明和字体许可证可以一起带上）
   - Settings → Pages：Deploy from a branch，选 main / (root)
3. 想让大家写的信同步：
   - 打开 Cloudflare，创建一个 D1 数据库和 Worker
   - Worker 代码用完整项目里 worker/worker.js
   - Worker 绑定 D1，变量名必须是 DB
   - 复制 Worker 地址，填进本文件夹的 config.js
   - 重新上传 config.js
树由星点与光带组成，背景星河会缓缓流动；写完信直接关掉信笺也会自动保存。
背景音乐是一段代码合成的《平安夜》八音盒改编（公有领域旋律），点页面右上方的「音乐」或第一次拉动星星后播放。
详细步骤看完整项目的 README.md。

注意：index.html 是完整站点的单文件打包版；不需要服务器。联网共享功能需要 config.js 里的 Worker 地址。
