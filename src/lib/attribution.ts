/**
 * Where did this seller actually come from?
 *
 * Captured on the visitor's FIRST page and kept for the session, because by
 * the time they finish the quote the referrer is junkerz.com itself and the
 * ad parameters are long gone from the address bar. A later explicit shop
 * referral can replace the saved attribution.
 *
 * Recognises the click ids each network stamps on its own traffic, which are
 * far more reliable than the referrer: Google (gclid), Microsoft Bing
 * (msclkid), Meta for Facebook and Instagram (fbclid), TikTok (ttclid).
 */
export type Attribution = {
  source: string;          // google | bing | facebook | instagram | direct | …
  medium: string;          // cpc | organic | social | referral | none
  campaign?: string;
  term?: string;
  content?: string;
  click_id?: string;
  referrer?: string;
  landing_page?: string;
  first_seen?: string;
};

/** What a quote sends: the credited touch, plus the first and latest touches kept apart. */
export type QuoteAttribution = Attribution & { first_touch?: Attribution; latest_touch?: Attribution };
type Touches = { first?: Attribution; latest?: Attribution; counted?: string[] };

const KEY = "junkerz_attribution";
const TOUCHES_KEY = "junkerz_touches";
const SHOP_CAMPAIGN = "shop-referrals";
const SHOP_CODE = /^[a-z0-9][a-z0-9-]{0,47}$/;

const HOSTS: [RegExp, string, string][] = [
  [/(^|\.)google\./i, "google", "organic"],
  [/(^|\.)bing\.com/i, "bing", "organic"],
  [/(^|\.)duckduckgo\.com/i, "duckduckgo", "organic"],
  [/(^|\.)yahoo\./i, "yahoo", "organic"],
  [/(^|\.)facebook\.com|(^|\.)fb\./i, "facebook", "social"],
  [/(^|\.)instagram\.com/i, "instagram", "social"],
  [/(^|\.)tiktok\.com/i, "tiktok", "social"],
  [/(^|\.)youtube\.com/i, "youtube", "social"],
  [/(^|\.)x\.com|(^|\.)twitter\.com/i, "x", "social"],
  [/(^|\.)reddit\.com/i, "reddit", "social"],
  [/(^|\.)nextdoor\.com/i, "nextdoor", "social"],
  [/(^|\.)craigslist\./i, "craigslist", "referral"],
  [/(^|\.)yelp\.com/i, "yelp", "referral"],
];

const CLICK_IDS: [string, string, string][] = [
  ["gclid", "google", "cpc"],
  ["gbraid", "google", "cpc"],
  ["wbraid", "google", "cpc"],
  ["msclkid", "bing", "cpc"],
  ["fbclid", "facebook", "social"],
  ["ttclid", "tiktok", "social"],
];

function targetsShopCampaign(q: URLSearchParams): boolean {
  return q.get("utm_source")?.trim().toLowerCase() === "partner" &&
    q.get("utm_campaign")?.trim() === SHOP_CAMPAIGN;
}

function shopCode(q: URLSearchParams): string | null {
  const code = q.get("utm_content");
  if (q.get("utm_source")?.toLowerCase() !== "partner" ||
      q.get("utm_campaign") !== SHOP_CAMPAIGN || q.get("utm_medium")?.toLowerCase() !== "referral" ||
      !code || code.trim() !== code || !SHOP_CODE.test(code)) return null;
  return code;
}

function detect(q: URLSearchParams, malformedShopLink: boolean): Attribution {
  const ref = document.referrer || "";

  const a: Attribution = {
    source: "direct",
    medium: "none",
    referrer: ref || undefined,
    landing_page: window.location.pathname || "/",
    first_seen: new Date().toISOString(),
  };

  // 1. An explicit utm_source always wins — it is what the marketer intended.
  const utmSource = malformedShopLink ? null : q.get("utm_source");
  if (utmSource) {
    a.source = utmSource.toLowerCase();
    a.medium = (q.get("utm_medium") || "referral").toLowerCase();
  } else {
    // 2. A click id is the network telling us itself. Trust it over referrer.
    for (const [param, src, med] of CLICK_IDS) {
      const v = q.get(param);
      if (v) { a.source = src; a.medium = med; a.click_id = v; break; }
    }
    // 3. Fall back to who sent them.
    if (a.source === "direct" && ref) {
      try {
        const referringPage = new URL(ref);
        const host = referringPage.hostname;
        if (referringPage.origin !== window.location.origin && !/junkerz\.com$|junkerz\.dankdash\.ai$/i.test(host)) {
          const hit = HOSTS.find(([re]) => re.test(host));
          if (hit) { a.source = hit[1]; a.medium = hit[2]; }
          else { a.source = host.replace(/^www\./, ""); a.medium = "referral"; }
        }
      } catch { /* malformed referrer — leave as direct */ }
    }
  }

  const campaign = q.get("utm_campaign");
  const term = q.get("utm_term");
  const content = q.get("utm_content");
  if (campaign && !malformedShopLink) a.campaign = campaign;
  if (term) a.term = term;
  if (content && !malformedShopLink) a.content = content;
  if (!a.click_id) {
    for (const [param] of CLICK_IDS) {
      const v = q.get(param);
      if (v) { a.click_id = v; break; }
    }
  }
  return a;
}

/** The address itself carries a marketing tag. A referrer alone does not count:
 *  the browser repeats it on every later page of the same visit. */
function isExplicitTouch(q: URLSearchParams): boolean {
  if (targetsShopCampaign(q)) return shopCode(q) !== null;
  return Boolean(q.get("utm_source")?.trim()) || CLICK_IDS.some(([param]) => q.get(param));
}

const sameTouch = (a: Attribution, b: Attribution) =>
  (["source", "medium", "campaign", "term", "content", "click_id"] as const).every((k) => a[k] === b[k]);

/** How this document was opened: a click, a reload, or Back and Forward. */
function openedBy(): string | undefined {
  const entry = performance.getEntriesByType?.("navigation")?.[0] as PerformanceNavigationTiming | undefined;
  return entry?.type;
}

const isTouch = (t: unknown): t is Attribution =>
  typeof t === "object" && t !== null && typeof (t as Attribution).source === "string";

// Addresses this document already counted, so a page restored by Back, or a
// second read on the same page, never counts one again.
const countedHere = new Set<string>();

/** Is this address a new ad click? Back, Forward and a reload show an old one again.
 *  A reload still counts when the address was left before it was ever recorded. */
function isNewClick(address: string, counted: string[]): boolean {
  if (countedHere.has(address)) return false;
  const how = openedBy();
  return how !== "back_forward" && !(how === "reload" && counted.includes(address));
}

function readCredited(): Attribution | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) || "null");
    return isTouch(saved) ? saved : null;
  } catch { return null; }
}

/** Record this page in the tab's first and latest touches. `earlier` is the touch
 *  credited before this page was read, or this page's own on a first visit. */
function recordTouch(earlier: Attribution | null): Touches {
  const q = new URLSearchParams(window.location.search);
  const explicit = isExplicitTouch(q);
  let touches: Touches | null = null;
  try {
    const raw = JSON.parse(sessionStorage.getItem(TOUCHES_KEY) || "null");
    if (isTouch(raw?.first)) {
      touches = { first: raw.first, latest: isTouch(raw.latest) ? raw.latest : undefined,
        counted: Array.isArray(raw.counted) ? raw.counted : [] };
    }
  } catch { /* unreadable or blocked: start from this page */ }

  const here = window.location.search;
  if (!touches) {
    // A tab opened before this shipped holds only the credited touch; it is the
    // earliest one known. On a first page it is this page's own touch.
    touches = { first: earlier ?? detect(q, targetsShopCampaign(q) && !explicit) };
    if (explicit) touches.latest = detect(q, false);
  } else if (explicit && isNewClick(here, touches.counted ?? [])) {
    const fresh = detect(q, false);
    if (!touches.latest || !sameTouch(touches.latest, fresh)) touches.latest = fresh;
  }
  countedHere.add(here);
  if (explicit) touches.counted = [...(touches.counted ?? []).filter((a) => a !== here), here].slice(-20);
  try { sessionStorage.setItem(TOUCHES_KEY, JSON.stringify(touches)); } catch { /* blocked or full */ }
  return touches;
}

/** Read the credited attribution, capturing it on the first page if needed. */
export function getAttribution(): Attribution | null {
  return getQuoteAttribution(false);
}

/** What the quote form sends. */
export function getQuoteAttribution(withTouches = true): QuoteAttribution | null {
  if (typeof window === "undefined") return null;
  const before = readCredited();
  const credited = creditedAttribution();
  let touches: Touches = {};
  try { touches = recordTouch(before ?? credited); } catch { /* never break the quote */ }
  if (!credited || !withTouches) return credited;
  return { ...credited, first_touch: touches.first, latest_touch: touches.latest };
}

function creditedAttribution(): Attribution | null {
  const q = new URLSearchParams(window.location.search);
  const code = shopCode(q);
  const malformedShopLink = targetsShopCampaign(q) && code === null;
  try {
    const saved = sessionStorage.getItem(KEY);
    if (saved) {
      const parsed = JSON.parse(saved) as Attribution;
      // A later ad click on the same visit should win — it is more recent
      // intent and it is what the spend should be credited to.
      if (malformedShopLink) return parsed;
      const fresh = detect(q, false);
      // Moving between our own pages repeats the first page's referrer. Once that
      // visit is credited, the same referrer cannot take the credit again.
      if (!isExplicitTouch(q) && (document.referrer || undefined) === parsed.referrer) return parsed;
      const changedShop = code !== null &&
        (parsed.campaign !== SHOP_CAMPAIGN || parsed.medium !== "referral" || parsed.content !== code);
      if (fresh.source !== "direct" && (fresh.source !== parsed.source || changedShop)) {
        sessionStorage.setItem(KEY, JSON.stringify(fresh));
        return fresh;
      }
      return parsed;
    }
    const a = detect(q, malformedShopLink);
    sessionStorage.setItem(KEY, JSON.stringify(a));
    return a;
  } catch {
    // Private browsing can throw on sessionStorage. Never break the quote.
    try { return detect(q, malformedShopLink); } catch { return null; }
  }
}
