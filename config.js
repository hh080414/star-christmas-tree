/*
 * 星愿圣诞树配置
 *
 * apiBase 已指向本项目的共享 Worker；改成 "" 就能切回单机演示模式。
 * 部署 Cloudflare Worker（见 README.md）后，把地址填进来即可开启共享星河：
 *
 *   apiBase: "https://star-christmas.your-name.workers.dev"
 *
 * 不要在这里放任何 GitHub Token、密钥或密码。
 */
window.CHRISTMAS_CONFIG = {
  apiBase: "https://star-christmas.xingyuan-stars.workers.dev",
};
