import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import ReviewInvites from "@/app/(site)/buyers/dashboard/ReviewInvites";
import { buyerLandingPath, buyerLoginPath } from "@/lib/buyer-return-path";
import { buyerApi } from "@/lib/buyer-api";

vi.mock("@/lib/buyer-api", () => ({ buyerApi: { reviewRounds: vi.fn(), markReviewViewed: vi.fn() } }));
const invites = ["Toyota", "Honda"].map((make, index) => ({
  invite_id: index + 1, response: null, expires_at: "2090-01-01", approved_photo_ids: [],
  bid_cents: null, bid_expires_at: null, pickup_start_at: null, pickup_end_at: null,
  vehicle: { make, model: null, year: null, mileage: null, condition: null, title_status: null,
    title_in_hand: null, runs: null, starts: null, has_catalytic: null, offer_city: null, offer_state: null },
}));
let intersect: (entries: { isIntersecting: boolean }[]) => void;
let state: DocumentVisibilityState;
const load = (enabled: boolean) => vi.mocked(buyerApi.reviewRounds).mockResolvedValue({
  invites, track_views: enabled,
});

beforeEach(() => {
  vi.clearAllMocks();
  load(true);
  vi.mocked(buyerApi.markReviewViewed).mockResolvedValue();
  state = "visible";
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => state);
  vi.stubGlobal("IntersectionObserver", class {
    constructor(callback: typeof intersect) { intersect = callback; }
    observe() {}
    disconnect() {}
  });
  HTMLElement.prototype.scrollIntoView = vi.fn();
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

test("opens only the signed-in buyer's selected car when its heading is visible in the foreground", async () => {
  render(<ReviewInvites target="2" lang="en" />);
  await screen.findByRole("heading", { name: "Honda" });
  expect(screen.queryByText("Toyota")).toBeNull();
  intersect([{ isIntersecting: false }]);
  state = "hidden";
  intersect([{ isIntersecting: true }]);
  expect(buyerApi.markReviewViewed).not.toHaveBeenCalled();
  state = "visible";
  fireEvent(document, new Event("visibilitychange"));
  intersect([{ isIntersecting: true }]);
  expect(buyerApi.markReviewViewed).toHaveBeenCalledExactlyOnceWith(2);
});

test("dashboard records interaction with one car and opening the list alone records none", async () => {
  render(<ReviewInvites lang="en" />);
  const honda = await screen.findByRole("heading", { name: "Honda" });
  expect(buyerApi.markReviewViewed).not.toHaveBeenCalled();
  fireEvent.click(honda.closest("article")!.querySelector("input")!);
  expect(buyerApi.markReviewViewed).toHaveBeenCalledExactlyOnceWith(2);
});

test("an unavailable invite shows a recovery link without recording another car", async () => {
  render(<ReviewInvites target="99" lang="en" />);
  expect(await screen.findByRole("status")).toBeTruthy();
  expect(screen.queryByText("Honda")).toBeNull();
  expect(screen.getByText("All invitations").getAttribute("href")).toBe("/buyers/dashboard");
  expect(buyerApi.markReviewViewed).not.toHaveBeenCalled();
});

test("disabled tracking preserves the regular dashboard", async () => {
  load(false);
  render(<ReviewInvites lang="en" />);
  fireEvent.click(await screen.findByText("Honda"));
  expect(screen.queryByRole("link", { name: "Honda" })).toBeNull();
  expect(buyerApi.markReviewViewed).not.toHaveBeenCalled();
});

test("login preserves only an allowed invite destination and existing inbox destinations", () => {
  const login = buyerLoginPath("/buyers/dashboard", "?invite=2");
  expect(login).toBe("/buyers/login?invite=2");
  expect(buyerLandingPath(login.slice(login.indexOf("?")))).toBe("/buyers/dashboard?invite=2");
  expect(buyerLandingPath("?invite=https://elsewhere.test")).toBe("/buyers/dashboard");
  expect(buyerLoginPath("/buyers/parts-requests", "?request=a")).toBe("/buyers/login?request=a");
  expect(buyerLandingPath("?inbox=1")).toBe("/buyers/parts-requests");
});
