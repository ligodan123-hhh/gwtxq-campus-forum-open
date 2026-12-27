/**
 * 微信内置浏览器的零成本适配工具。
 *
 * 背景：微信会对未验证域名做动态风控，常见提示是「非微信官方网页，请确认是否继续访问」
 * 或「已停止访问该网页（网页包含诱导分享、关注等诱导行为内容）」。我们没有公众号/小程序
 * 主体资质，无法进入微信白名单，能做的只有两件事：
 *  1. 在微信内不再展示「分享」这类容易被判定为诱导分享的强动作，改为中性的「复制链接」；
 *  2. 明确告诉用户在哪里点「在浏览器打开」，让有意愿的人能继续用。
 *
 * 注意：这里刻意不出现任何引导性的关注/分享/扫码字样，避免反过来成为判定依据。
 */

export function isWeChatBrowser(): boolean {
  if (typeof navigator === "undefined") return false;
  return /MicroMessenger/i.test(navigator.userAgent);
}

/** 复制当前页面地址；返回是否成功（旧版微信 WebView 可能不支持 clipboard API）。 */
export async function copyCurrentUrl(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  const url = window.location.href;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(url);
      return true;
    }
  } catch {
    // fall through to legacy path
  }
  try {
    const textarea = document.createElement("textarea");
    textarea.value = url;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export const WECHAT_COPY_FALLBACK_HINT =
  "复制失败，请点右上角 ··· 选择「复制链接」或「在浏览器打开」。";
export const WECHAT_BROWSER_HINT =
  "当前在微信内置浏览器中。如页面打不开或提示已停止访问，请点右上角 ··· 选择「在浏览器打开」。";