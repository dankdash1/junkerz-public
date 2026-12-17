import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Lib = typeof import("@/lib/attribution");
let lib: Lib;

const ad = (content: string, extra = "") =>
  `/quote?utm_source=facebook&utm_medium=social&utm_campaign=dfw-1217-hooks&utm_content=${content}${extra}`;
const shop = (code: string) => `/quote?utm_source=partner&utm_medium=referral&utm_campaign=shop-referrals&utm_content=${code}`;

function referrer(value: string) {
  Object.defineProperty(document, "referrer", { value, configurable: true });
}
function navigation(type: string) {
  vi.spyOn(performance, "getEntriesByType").mockReturnValue([{ type }] as unknown as PerformanceEntryList);
}
/** A move inside the site: same document. */
function move(url: string) {
  window.history.replaceState(null, "", url);
  return lib.getQuoteAttribution()!;
}
/** A fresh page load: new document, same tab. */
async function load(url: string, from = "", type = "navigate") {
  vi.resetModules();
  lib = await import("@/lib/attribution");
  referrer(from);
  navigation(type);
  return move(url);
}

beforeEach(() => sessionStorage.clear());
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); referrer(""); });

describe("first and latest campaign touches", () => {
  it("keeps ad A first and ad B latest in one tab, across our own pages", async () => {
    await load(ad("hook-a-en"), "https://l.facebook.com/");
    move("/how-it-works");
    const b = await load(ad("hook-b-en"), "https://l.facebook.com/");
    expect(b).toMatchObject({ content: "hook-a-en",
      first_touch: { source: "facebook", content: "hook-a-en" }, latest_touch: { source: "facebook", content: "hook-b-en" } });
    expect(move("/quote")).toEqual(b);
    expect(await load("/quote", "http://localhost:3000/")).toEqual(b);
  });

  it("tells two clicks on the same ad apart only by the network's click id", async () => {
    const one = await load(ad("hook-a-en", "&fbclid=one"));
    expect(await load(ad("hook-a-en", "&fbclid=one"))).toEqual(one);
    expect((await load(ad("hook-a-en", "&fbclid=two"))).latest_touch).toMatchObject({ click_id: "two" });
  });

  it("does not count Back, a restored page or a reload as another click", async () => {
    await load(ad("hook-a-en"));
    const restored = lib;
    const b = await load(ad("hook-b-en"));
    expect(await load(ad("hook-b-en"), "", "reload")).toEqual(b);
    expect(await load(ad("hook-a-en"), "", "back_forward")).toEqual(b);
    expect(await load(ad("hook-a-en"), "", "reload")).toEqual(b);
    window.history.replaceState(null, "", ad("hook-a-en"));
    navigation("navigate");
    expect(restored.getQuoteAttribution()).toEqual(b);
    expect((await load(ad("hook-a-en"))).latest_touch).toMatchObject({ content: "hook-a-en" });
  });

  it("records a direct or search first visit and the ad that came later", async () => {
    expect(await load("/")).toMatchObject({ source: "direct", first_touch: { source: "direct" } });
    expect((await load("/about")).latest_touch).toBeUndefined();
    expect(await load(ad("hook-a-es"))).toMatchObject({ source: "facebook", first_touch: { source: "direct" },
      latest_touch: { content: "hook-a-es" } });
    sessionStorage.clear();
    expect((await load("/", "https://www.google.com/")).first_touch).toMatchObject({ source: "google", medium: "organic" });
    expect(move("/quote").latest_touch).toBeUndefined();
  });

  it("keeps a shop's credit while noting a later ad, and ignores malformed shop links", async () => {
    const credited = await load(shop("elm-street"), "https://www.google.com/");
    expect(move("/quote")).toMatchObject({ source: "partner", content: "elm-street" });
    for (const bad of [shop("bad%40code"), "/quote?utm_source=partner&utm_campaign=shop-referrals&utm_content=elm-street"]) {
      expect(await load(bad)).toEqual(credited);
    }
    expect(await load(shop("oak-street"))).toMatchObject({ content: "oak-street",
      first_touch: { content: "elm-street" }, latest_touch: { content: "oak-street" } });
    sessionStorage.clear();
    const bad = await load(shop("bad%40code"));
    expect(bad).toMatchObject({ source: "direct", first_touch: { source: "direct" } });
    expect(bad.first_touch!.content).toBeUndefined();
    expect(bad.latest_touch).toBeUndefined();
  });

  it("starts from the credited touch in a tab opened before this shipped", async () => {
    sessionStorage.setItem("junkerz_attribution", JSON.stringify({ source: "google", medium: "cpc", click_id: "old" }));
    expect(await load(ad("hook-b-en"))).toMatchObject({ source: "facebook",
      first_touch: { source: "google", click_id: "old" }, latest_touch: { content: "hook-b-en" } });
  });

  it("counts a reload of an ad that was never recorded", async () => {
    await load(ad("hook-a-en"));
    expect((await load(ad("hook-b-en"), "", "reload")).latest_touch).toMatchObject({ content: "hook-b-en" });
  });

  it("does not count an earlier ad again when the same page moves back to it", async () => {
    await load(ad("hook-a-en"));
    const b = move(ad("hook-b-en"));
    expect(move(ad("hook-a-en"))).toEqual(b);
  });

  it("survives damaged or blocked storage", async () => {
    for (const junk of ["not json", "[]", "7", '{"first":null}', '{"first":{"source":4}}']) {
      sessionStorage.clear();
      sessionStorage.setItem("junkerz_touches", junk);
      expect(await load(ad("hook-a-en"))).toMatchObject({ first_touch: { content: "hook-a-en" } });
    }
    for (const method of ["getItem", "setItem"] as const) {
      sessionStorage.clear();
      const spy = vi.spyOn(Storage.prototype, method).mockImplementation(() => { throw new Error("blocked"); });
      expect(await load(ad("hook-a-en"))).toMatchObject({ source: "facebook", latest_touch: { content: "hook-a-en" } });
      spy.mockRestore();
    }
  });

  it("sends both touches with the quote and leaves the analytics value alone", async () => {
    await load(ad("hook-a-en"));
    await load(ad("hook-b-en"));
    const fetchQuote = vi.fn(async (_url: string, _request: RequestInit) => Response.json({ offer_id: 123 }));
    vi.stubGlobal("fetch", fetchQuote);
    const { submitQuote } = await import("@/lib/api");
    await submitQuote({ year: 2006, make: "Honda", model: "Civic", condition: "good", title_status: "clean",
      zip_code: "75001", contact_phone: "2145550100", contact_email: "fixture@example.invalid" });
    const sent = JSON.parse(fetchQuote.mock.calls[0][1].body as string).attribution;
    expect([sent.content, sent.first_touch.content, sent.latest_touch.content]).toEqual(["hook-a-en", "hook-a-en", "hook-b-en"]);
    expect(lib.getAttribution()).not.toHaveProperty("latest_touch");
  });

  it.each([
    ["google_business", "organic"], ["facebook", "social"], ["instagram", "social"], ["tiktok", "social"],
    ["youtube", "social"], ["linkedin", "social"], ["x", "social"], ["nextdoor", "social"],
  ])("keeps the %s draft link's own channel and medium", async (source, medium) => {
    const seen = await load(`/quote?utm_source=${source}&utm_medium=${medium}&utm_campaign=dfw-1217-video-a`);
    expect(seen).toMatchObject({ source, medium, latest_touch: { source, medium, campaign: "dfw-1217-video-a" } });
  });
});
