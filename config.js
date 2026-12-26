/*
 * 星愿圣诞树配置
 *
 * apiBase 已指向本项目的线上共享接口；改成 "" 就能切回单机演示模式。
 * 共享后端用 Cloudflare Pages Functions + D1。换用自己的部署时，把地址填成：
 *
 *   apiBase: "https://你的项目名.pages.dev"
 *
 * 不要在这里放任何 GitHub Token、密钥或密码。
 */
window.CHRISTMAS_CONFIG = {
  apiBase: "https://star-christmas-api.pages.dev",
};
