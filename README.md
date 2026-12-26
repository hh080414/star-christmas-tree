# 星愿圣诞树 · Star Christmas Tree

一棵**纯代码实时绘制**的圣诞树。打开页面，先是一片流动的星海；抓住悬在空中的金星向下拉，星光会聚成一棵由星点与光带组成的圣诞树。写下一封信，它会变成一颗星，挂上树梢，或顺着一旁的星河缓缓流淌。其他访客写下的信，也会出现在同一棵树上。

![开场：悬星与星河](assets/preview-intro.webp)

![桌面端成树效果](assets/preview-tree.webp)

![手机端成树效果](assets/preview-mobile.webp)

## 已经上线

**免 VPN 推荐入口（Cloudflare Pages 镜像）**：

- 手机版：<https://star-christmas-api.pages.dev/phone-site/>
- 电脑版：<https://star-christmas-api.pages.dev/>

**GitHub Pages 原入口（部分网络可能需要 VPN）**：

- 电脑版：<https://hh080414.github.io/star-christmas-tree/>
- 手机版：<https://hh080414.github.io/star-christmas-tree/phone-site/>

**共享接口（Cloudflare Pages Functions + D1）**：<https://star-christmas-api.pages.dev>

仓库根目录是电脑版，手机版在 `phone-site/` 子目录；`pages-api/public/` 是 Cloudflare Pages 上的免 VPN 镜像。两边的 `config.js` 已经填好同一个共享接口地址，写下的信保存在同一个 D1 数据库里。

> 线上共享接口放在 `pages.dev` 上，因为部分网络会屏蔽 `workers.dev`；`worker/` 里的 Worker 版本仍然保留作备用。

## 手机直接打开（不用电脑、不用服务器）

原版 `index.html` 使用 ES Module，直接点开会一直卡在加载画面，需要 `http(s)` 才能运行。为此我把同一个页面打包了一份**单文件版**：

- 单文件：`standalone.html`
- 更适合上传 GitHub 的手机版文件夹：`phone-site/`

`phone-site/` 里只有几个文件：

```text
phone-site/
├─ index.html    单文件打包后的完整页面（字体与音乐都已内嵌）
├─ config.js     手机版配置文件（填 Worker 地址用）
├─ .nojekyll     GitHub Pages 用
├─ README.txt    给手机版用户看的简短说明
└─ FONT-LICENSE.txt  内嵌手写字体的开源许可证
```

**只想在手机上看**：解压后直接点 `phone-site/index.html`，不需要服务器，也不需要电脑。也可以直接点我在本机生成的 `星愿圣诞树.html`。

**在 GitHub Pages 上**：这个仓库已经按“电脑版在根目录、手机版在 `phone-site/`”布置好并开启了 Pages。手机版地址是 `https://hh080414.github.io/star-christmas-tree/phone-site/`，电脑版是 `https://hh080414.github.io/star-christmas-tree/`。

**如果要另建一个只放手机版的仓库**：把 `phone-site/` 里的 `index.html`、`config.js`、`.nojekyll` 放到新仓库根目录，再在 Settings → Pages 开启 `main` / `/ (root)`。

**想开启自己的多人共享**：按下面的 Cloudflare 步骤创建 Worker，再把 Worker 地址填进 `config.js` 和 `phone-site/config.js`。本仓库现在填的是已经部署好的 Worker。

> 单文件版是把整个项目压缩进一个 HTML，适合手机直接打开和上传。想改源码、调树的大小或颜色，请用完整项目版本。

## 玩法与功能

- **拖星成树**：按住悬星往下拉，拉到尽头，星星飞上树顶，周围的星光汇聚成一棵树。鼠标和触屏都可以操作，也可以点「直接点亮」。
- **写信化星**：成树后会出现一封烫金星封信；点开写下昵称和内容，信会飞进树里变成一颗发光的星。**直接关闭信笺也会自动保存并发布成星星**（公开/保密仍按开关选择；不写昵称会自动记为「无名星」）。没写字时才是不保存退出。
- **昵称与公开/保密**：写信时会记录一个昵称。关闭「允许其他人读这封信」后，其他访客只会看到昵称和保密标记，读不到正文；作者自己的浏览器会留一份副本，方便以后回看。
- **星树与流动星河**：圣诞树不再由实体的松枝或树干组成，整棵树由一层层星点和白银色光带拼成；背景是两层缓缓横移的星尘与星流，抬头能看到星河流动的感觉，另有极光、雪山、冰湖、雪地涟漪和手写体「Merry Christmas」。一部分信变成树上的星，一部分信顺着银河流动。点击星星可以读信，也可以用「星信名录」按时间浏览。
- **星河八音盒**：原创编曲的《平安夜》八音盒版背景音乐，叠加极光氛围铺底、竖琴与星光铃音；旋律来自 1818 年的公有领域圣诞颂歌，全部用代码合成，不含版权录音。第一次拖动星星、点击页面或点「音乐」按钮后响起；右上角的音乐按钮可以随时开关，并同时控制拉星、成树、落信等音效。
- **共享同步**：填写 Worker 地址后，访客们共用同一片星河数据。自己提交后立刻出现；其他访客的新信约 10 秒内自动出现，切回页面时也会立即补拉一次。
- **额外的小东西**：双层金色悬星、可选公开/保密的开关、保密信的小锁与作者回看、雪花与流星、书信纸张和火漆印、手写字体、手机竖屏适配、弱设备自动降分辨率。
- **没有外部图片**：星云、旋涡星系、极光、雪山、松林、冰湖、星星光晕、流动星河等由 Canvas / WebGL 现场生成。背景音乐是代码合成的，只有一款开源手写字体（SIL OFL）和 Three.js（MIT）随项目打包。

## 目录

```text
star-christmas-tree/
├─ index.html             页面与界面结构
├─ config.js              ★ 共享星河地址（已填当前接口；留空可切本地演示）
├─ standalone.html        单文件版（可直接双击打开）
├─ phone-site/            手机版小站点（单文件 index.html + config.js + .nojekyll）
├─ silent-night-star.mp3  《平安夜》八音盒编曲（代码合成）
├─ css/style.css          界面样式
├─ js/
│  ├─ main.js             流程、弹层、写信、名录、轮询
│  ├─ scene.js            Three.js 场景：树、悬星、星河、成树动画
│  ├─ textures.js         程序化背景、流动星河两层星图、极光、雪山、冰湖、光晕
│  ├─ fx.js               2D 前景：雪、流星、光点、飞行星星
│  ├─ sfx.js              拉星/成树/落信的音效合成
│  └─ api.js              数据层：本地演示 / 共享后端
├─ vendor/                Three.js 与后期处理模块（MIT）
├─ pages-api/             ★ 线上共享接口（Cloudflare Pages Functions）
│  ├─ functions/api/[[path]].js  接口代码（由 worker/worker.js 生成）
│  ├─ wrangler.toml       Pages 项目配置与 D1 绑定
│  └─ public/             接口状态页
├─ worker/
│  ├─ worker.js           Cloudflare Worker 备用后端
│  ├─ wrangler.toml       可选的命令行部署配置
│  └─ schema.sql          可选的建表 SQL（Worker 会自动建表）
├─ assets/                运行截图、开源手写字体与许可证
└─ package.json
```

## 本地预览

完整项目不需要构建。因为使用了 ES Module，不能直接双击 `index.html`，要用一个静态服务器：

```bash
cd star-christmas-tree
python3 -m http.server 8000
```

然后打开 <http://localhost:8000>。

> 当前仓库的 `config.js` 已填好共享 Worker，打开就是共享模式；把 `apiBase` 改回空字符串，可以切回**本地演示模式**（内置 6 封示例星信，只保存在当前浏览器里）。

> 如果是在手机上，不想开服务器：直接打开 `phone-site/index.html` 或 `standalone.html` 即可，见上一节。

## 上线到 GitHub Pages

### 1. 创建仓库

在 GitHub 新建一个空仓库，例如 `star-christmas-tree`。不需要勾选 README、`.gitignore` 或 License。

### 2. 把项目放上去

**电脑上**：在仓库页面选「Add file → Upload files」，把整个 `star-christmas-tree` 文件夹里的内容拖进去并提交。

**或命令行**（Windows / macOS / Linux，以及本机 Ubuntu 环境都可以）：

```bash
cd star-christmas-tree
git init
git add .
git commit -m "feat: star christmas tree"
git branch -M main
git remote add origin https://github.com/你的用户名/你的仓库名.git
git push -u origin main
```

用命令行推送时，GitHub 会要用户名和密码；密码处填 **Personal Access Token（PAT）**，不是 GitHub 登录密码。建议创建 Fine-grained token，只给这个仓库 `Contents: Read and write` 权限，不要写进任何文件里。

### 3. 打开 Pages

仓库的 **Settings → Pages → Build and deployment**：

- Source 选 `Deploy from a branch`
- Branch 选 `main`，目录选 `/ (root)`
- 保存，等 1–3 分钟

页面地址会是：

```text
https://你的用户名.github.io/你的仓库名/
```

`.nojekyll` 已经放在项目里，可以避免路径被 Jekyll 处理。项目里的路径都是相对路径，所以放在仓库子路径下也能正常工作。

此时网站是可访问的，但仍然是**单机演示模式**。要继续做「一个人写，其他人也看得到」，需要下一步的共享后端。

## 开启「共享星河」（Cloudflare Worker + D1）

GitHub Pages 只会发静态文件，不能直接保存访客提交的内容。这里用 Cloudflare 的 Worker 加一个免费的 D1 小数据库来保存星信；网页仍然托管在 GitHub Pages。

免费额度对个人圣诞页面足够：Worker 每天六位数的请求、D1 每天数万次读写。写入频率和存储量都可以在 `worker/worker.js` 顶部调整。

### 方式 A：Cloudflare 网页控制台（不用命令行）

1. 登录 <https://dash.cloudflare.com>。
2. 左侧 **Storage & Databases → D1 SQL Database → Create**，名字填 `star-christmas-letters`，创建后先不用建表。
3. 左侧 **Workers & Pages → Create → Worker**，名字例如 `star-christmas-api`，创建后点 **Edit code**，把本项目的 `worker/worker.js` 内容完整替换进去，保存并部署。
4. 进入这个 Worker 的 **Settings → Bindings → Add → D1 database**：
   - Variable name 必须是 **`DB`**（大小写一致）
   - D1 database 选刚才的 `star-christmas-letters`
   - 保存/部署
5. 可选：同样在 **Settings → Variables and Secrets** 里加：
   - `ALLOWED_ORIGIN`：只允许某个网站调用，例如 `https://你的用户名.github.io`；留空则默认 `*`
   - `RATE_LIMIT`：同一 IP 10 分钟内最多写几封，默认 12
   - 注意：如果你既想限制来源，又想在本地 `http://localhost:8000` 预览，需要把本地地址也写进去，用逗号分隔，例如 `https://你的用户名.github.io,http://localhost:8000,http://127.0.0.1:8000`；或者干脆留空（`*`）。
6. 在浏览器打开：

   ```text
   https://你部署的Worker地址.workers.dev/api/health
   ```

   看到 `{"ok":true,"service":"star-christmas-tree"}` 就通了。再打开 `/api/letters`，应返回 `{"letters":[],"count":0}`；第一次访问时 Worker 会自动建表。
7. 复制这个 Worker 地址（不带 `/api/letters`），编辑项目根目录的 `config.js`：

   ```js
   window.CHRISTMAS_CONFIG = {
     apiBase: "https://你部署的Worker地址.workers.dev",
   };
   ```

8. 把 `config.js` 提交并推送。GitHub Pages 重新部署后，页脚与星信名录里的模式会从「本地演示」切换为共享。多打开几个浏览器/手机试一下：一封新信提交后，另一个页面约 10 秒内会自动出现新星。

> Cloudflare 后台的菜单名称偶尔会调整，但路径的核心是：**创建 D1 → 创建 Worker 并粘贴代码 → 在 Worker 里绑定 D1，变量名 `DB` → 把 Worker 地址填进 `config.js`**。

### 方式 B：命令行 Wrangler

```bash
npm install -g wrangler
wrangler login
wrangler d1 create star-christmas-letters
```

把输出的 `database_id` 填进 `worker/wrangler.toml` 的 `REPLACE_WITH_YOUR_D1_DATABASE_ID`，然后：

```bash
cd worker
wrangler deploy
```

部署完成后把地址写进根目录的 `config.js` 即可。也可以先执行一次 `wrangler d1 execute star-christmas-letters --file=schema.sql --remote` 建表；Worker 第一次收到请求时也会自动建。

## 隐私与数据说明

- **公开信**：访客点开星星就能读到内容、昵称和时间。
- **保密信**：`GET /api/letters` 不会返回正文，只返回 `content: null` 和 `isPublic: false`；页面上显示昵称、小锁和「保密」标记。作者自己的浏览器会在 `localStorage` 里留一份正文副本，方便以后回看。
- 保密不是端到端加密：数据库管理员（也就是部署 Worker 的人）可以在 Cloudflare D1 控制台看到内容。请不要在信里写密码、身份证号等秘密。
- 没有账号系统，昵称可以重复；目前也没有删除按钮。要清理某封信，可以直接在 D1 控制台删除对应行。
- `RATE_LIMIT` 是 Worker 内存里的尽力而为限流，重启后会重置；如果要防刷，可以在 Cloudflare 前再加 Turnstile 或更严格的服务端限流。
- `apiBase` 不是密钥，公开在仓库里没有关系；**不要把任何 GitHub Token、Cloudflare API Key 或数据库密码写进项目**。

## 怎么改

可以直接改源码，都是普通 HTML / CSS / JS，没有构建步骤。

- **树的大小和胖瘦**：`js/scene.js` 顶部的 `CFG`
  - `fitHeight` 越小，树越大（注意别裁掉树顶星）
  - `fitWidth` 越小，树越宽
  - `baseRadius` 是树的底部半径，`treeHeight` 是树高
  - 改完可以用 `?tree=1&clean=1` 直接看树的干净预览
- **颜色**：`js/textures.js` 里的 `LIGHT_PALETTE`、星系和极光颜色。
- **轮询间隔**：`js/main.js` 里的 `setInterval(..., 10000)`。
- **背景音乐**：替换 `silent-night-star.mp3` 即可换成自己的音乐；手机版需要重新打包，或改 `phone-site/index.html` 里的音频数据。
- **昵称/正文长度**：`index.html` 的 `maxlength`、`js/api.js` 与 `worker/worker.js` 的 `MAX_NAME`、`MAX_CONTENT` 要一起改。
- **速率限制和最大星信数**：`worker/worker.js` 的 `RATE_LIMIT`、`MAX_LETTERS`、`/ 5000`。
- **界面文案**：直接改 `index.html`。

调试用地址参数：

```text
?tree=1                跳过开场，直接看树（会显示信封）
?tree=1&clean=1        直接看树，隐藏界面，适合截图
```

## 常见问题

**页面打开后是黑色或提示 WebGL 不可用？**  
需要支持 WebGL 2 的较新浏览器。手机端建议用最新版 Chrome、Safari、Edge；电脑端确认开启硬件加速。旧设备或远程桌面里的软件渲染可能很慢。

**手机点开 `index.html` 一直停在加载画面？**  
这是直接打开原版 `index.html` 时，浏览器拦截了 ES Module。改用 `phone-site/index.html`（或 `standalone.html`）即可；或者把完整项目部署到 GitHub Pages 后用 https 链接访问。

**加了 Worker 之后还是演示模式？**  
检查 `config.js` 里的 `apiBase` 是否已经改成 **https** 地址并提交；浏览器刷新后看右上角状态。打开 `/api/health` 应返回 `ok: true`。

**读取正常，但写不进去？**  
常见原因是 D1 绑定名不是 `DB`。另外检查 `ALLOWED_ORIGIN` 是否允许了你的 GitHub Pages 域名（不带仓库路径），以及 Worker 是否处于已部署状态。

**别人写的保密信，我点开看不到内容，是坏了吗？**  
不是，这正是保密功能。只有作者自己那台设备的浏览器能回看自己的保密信。

**我没点「折成星星」，关掉信笺以后信还在吗？**  
只要信里已经写了内容，关闭信笺、点遮罩或按 Esc 都会自动提交保存；有昵称就记昵称，没写昵称会记为「无名星」。公开/保密仍按开关执行。连一个字都没写时才直接关闭。要进入共享星河，仍然需要先配置好 Worker。

**为什么音乐没有一打开就响？**  
手机浏览器不允许网页未经操作自动播放声音，所以第一次触摸、拖动星星或点击页面后才开始播放；也可以直接点页面右上的「音乐」按钮。点一下会关闭音乐与音效，再点一下打开。

**为什么信不是真正瞬间出现？**  
这是纯静态站点加一个轻量后端，没有常驻 WebSocket。新信会在约 10 秒内自动同步；自己提交的内容是立刻显示的。对节日留言板来说这点延迟通常够用。

**想清空本地演示数据？**  
在浏览器控制台里删除 `localStorage` 中以 `xmas-star-` 开头的键，然后刷新。

**手机上不好上传这么多文件？**  
用命令行 `git push` 最省事。也可以先在 GitHub 创建仓库，再在电脑上上传整个文件夹。Worker 的代码只有 `worker/worker.js` 一个文件，可以直接复制粘贴到 Cloudflare 控制台。

## 技术

- 渲染：[Three.js](https://threejs.org/)（MIT，已随项目放在 `vendor/`，不依赖外部 CDN）
- 渲染管线：WebGL 2、后期辉光（UnrealBloom）、自适应像素比、设备像素比上限 2
- 场景美术：全部由 `js/textures.js`、`js/scene.js`、`js/fx.js` 现场生成
- 动态背景：两层独立的星尘/星流贴图持续缓慢横移，底层是静态的极光、雪山与冰湖
- 声音：HTMLAudio + Web Audio 合成音效；《平安夜》旋律为公有领域作品，编曲与八音盒音色由代码生成
- 字体：Great Vibes（SIL Open Font License 1.1，许可证见 `assets/fonts/GREAT-VIBES-LICENSE.txt`）
- 数据：Cloudflare Worker + D1；不用后端时自动退回 `localStorage` 演示模式

没有调用任何 AI 生图服务，也没有使用参考图里的原始图片。你看到的星空、极光、雪山、星系和圣诞树，都是浏览器实时算出来的。

圣诞快乐。愿你的心愿也有一颗自己的星。
