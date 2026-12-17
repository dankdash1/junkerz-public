import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { submitQuote } from "@/lib/api";
import { getAttribution } from "@/lib/attribution";

const shopLink = (code: string) =>
  `/quote?utm_source=partner&utm_medium=referral&utm_campaign=shop-referrals&utm_content=${code}`;

function visit(url: string) {
  window.history.replaceState(null, "", url);
  return getAttribution();
}

beforeEach(() => sessionStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe("shop referral attribution", () => {
  it("persists the latest valid shop link and sends its code with the quote", async () => {
    expect(visit(shopLink("elm-street"))).toMatchObject({ content: "elm-street" });
    const second = visit(shopLink("oak-street"));
    expect(second).toMatchObject({
      source: "partner", medium: "referral", campaign: "shop-referrals", content: "oak-street",
    });
    expect(visit("/quote")).toEqual(second);
    expect(visit(shopLink("invalid%40code"))).toEqual(second);
    expect(visit("/quote?utm_source=partner&utm_campaign=shop-referrals&utm_content=missing-medium")).toEqual(second);
    expect(visit(shopLink("oak-street"))).toEqual(second);
    visit("/quote");

    const fetchQuote = vi.fn(async (_url: string, _request: RequestInit) => Response.json({ offer_id: 123 }));
    vi.stubGlobal("fetch", fetchQuote);
    await submitQuote({
      year: 2006, make: "Honda", model: "Civic", condition: "good", title_status: "clean",
      zip_code: "75001", contact_phone: "2145550100", contact_email: "fixture@example.invalid",
    });
    expect(fetchQuote).toHaveBeenCalledOnce();
    expect(JSON.parse(fetchQuote.mock.calls[0][1].body as string).attribution)
      .toMatchObject(JSON.parse(JSON.stringify(second)));
  });

  it("preserves other same-source campaigns and allows the existing different-source behavior", () => {
    const first = visit("/quote?utm_source=partner&utm_medium=referral&utm_campaign=other&sku=1");
    expect(first).toMatchObject({ source: "partner", campaign: "other" });
    expect(visit("/quote?utm_source=partner&utm_medium=referral&utm_campaign=different")).toEqual(first);
    const google = visit("/quote?gclid=test-click");
    expect(google).toMatchObject({ source: "google", medium: "cpc", click_id: "test-click" });
    expect(visit("/quote")).toEqual(google);
    expect(visit(shopLink("shop-3"))).toMatchObject({ source: "partner", content: "shop-3" });
  });

  it("does not credit malformed shop tags on a first visit", () => {
    expect(visit(shopLink("valid-shop%0A"))).toMatchObject({ source: "direct" });
    sessionStorage.clear();
    expect(visit("/quote?utm_source=partner&utm_campaign=shop-referrals&utm_content=valid-shop")).toMatchObject({
      source: "direct",
    });
  });

  it("does not replace saved attribution with an incomplete explicit shop link", () => {
    const google = visit("/quote?gclid=test-click");
    expect(visit("/quote?utm_source=partner&utm_medium=referral&utm_campaign=shop-referrals")).toEqual(google);
    expect(visit(shopLink("valid-shop"))).toMatchObject({ source: "partner", content: "valid-shop" });
  });
});
