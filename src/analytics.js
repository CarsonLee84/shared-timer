// 匿名使用統計（Google Analytics 4）。
// 隱私：送出的網址一律去掉 ?參數（好友碼、暱稱、群組代碼都在參數裡），事件也不帶任何好友碼或代碼。
export const GA_ID = "G-YL9JE8BK2R";
const ON = typeof location !== "undefined" && location.hostname === "carsonlee84.github.io";

const strip = (u) => {
  try { const x = new URL(u, location.href); return x.origin + x.pathname + (x.hash || ""); } catch (e) { return ""; }
};

export function initAnalytics() {
  if (!ON || window.gtag) return;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () { window.dataLayer.push(arguments); };
  window.gtag("js", new Date());
  // 全域設定：之後「所有」送出的事件（包含 GA 自動送的）都用去掉參數的網址和通用標題
  window.gtag("set", {
    page_location: location.origin + location.pathname,
    page_referrer: document.referrer ? strip(document.referrer) : "",
    page_title: "蘑菇達人",
    send_page_view: false,
  });
  // page_location／page_referrer 設在 config，連 GA 自動事件（session_start 等）也只會帶去掉參數的網址
  window.gtag("config", GA_ID, {
    send_page_view: false,
    page_location: location.origin + location.pathname,
    page_referrer: document.referrer ? strip(document.referrer) : "",
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
  });
  const s = document.createElement("script");
  s.async = true;
  s.src = "https://www.googletagmanager.com/gtag/js?id=" + GA_ID;
  document.head.appendChild(s);
}

// 手動送 page_view，確保網址已去掉參數
export function pageView(title, hash) {
  if (!ON || !window.gtag) return;
  const loc = location.origin + location.pathname + (hash ? "#" + hash : "");
  const ref = document.referrer ? strip(document.referrer) : "";
  window.gtag("event", "page_view", { page_title: title || document.title, page_location: loc, page_referrer: ref });
}

export function track(name, params) {
  if (!ON || !window.gtag) return;
  try { window.gtag("event", name, Object.assign({ page_location: location.origin + location.pathname }, params || {})); } catch (e) {}
}
