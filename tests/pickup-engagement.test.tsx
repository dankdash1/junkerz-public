import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { postPickupEngagement, usePickupEngagement } from "@/lib/pickup-engagement";
import { wonCarLandingPath, wonCarLoginPath } from "@/lib/won-car-login";

beforeEach(() => { vi.stubEnv("NEXT_PUBLIC_JUNKERZ_PICKUP_ENGAGEMENT", "1"); });
afterEach(() => { vi.unstubAllEnvs(); cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

test("record only a foreground, in-view pickup, retry failed observation and deduplicate refreshes", async () => {
  let visibility = "hidden";
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility as DocumentVisibilityState);
  let intersect: (entries: unknown[]) => void = () => {};
  vi.stubGlobal("IntersectionObserver", class {
    constructor(callback: typeof intersect) { intersect = callback; }
    observe() {} disconnect() {}
  });
  const send = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(undefined);
  function Detail({id}: {id:number|null}) {
    const {heading, callTapped} = usePickupEngagement(id, send);
    return <><h1 ref={heading}>Pickup</h1><button onClick={callTapped}>Call seller</button></>;
  }
  const view = render(<Detail id={null}/>);
  fireEvent.click(screen.getByText("Call seller"));
  expect(send).not.toHaveBeenCalled();
  view.rerender(<Detail id={27}/>);
  const onscreen = (ratio: number) => intersect([{isIntersecting: ratio > 0, intersectionRatio: ratio}]);
  onscreen(1);
  onscreen(0);
  visibility = "visible";
  fireEvent(document, new Event("visibilitychange"));
  expect(send).not.toHaveBeenCalled();
  onscreen(1);
  await Promise.resolve();
  fireEvent(window, new Event("online"));
  onscreen(1);
  expect(send.mock.calls).toEqual([[27, "viewed"], [27, "viewed"]]);
  fireEvent.click(screen.getByText("Call seller"));
  expect(send).toHaveBeenLastCalledWith(27, "call_tapped");
  view.rerender(<Detail id={28}/>);
  expect(send).toHaveBeenCalledTimes(3);
  onscreen(1);
  await waitFor(() => expect(send).toHaveBeenLastCalledWith(28, "viewed"));
});

test("a dial tap uses only the authorized pickup identity and survives native navigation", async () => {
  const fetcher = vi.fn().mockResolvedValue({ok: true});
  vi.stubGlobal("fetch", fetcher);
  await postPickupEngagement("/api/pickup-access/engagement", "test-token", 83, "call_tapped");
  expect(fetcher).toHaveBeenCalledWith("/api/pickup-access/engagement", expect.objectContaining({
    method: "POST", keepalive: true, credentials: "omit", referrerPolicy: "no-referrer",
    headers: {Authorization: "Bearer test-token", "Content-Type": "application/json"},
    body: JSON.stringify({pickup_order_id:83,event:"call_tapped"}),
  }));
  await expect(postPickupEngagement("/api/pickup-access/engagement", null, 83, "viewed")).rejects.toThrow();
  expect(fetcher).toHaveBeenCalledTimes(1);
});

test("carry only a specific won-car detail through sign-in", () => {
  expect(wonCarLoginPath("/buyers/won-cars/42")).toBe("/buyers/login?won=42");
  for (const path of ["/buyers/won-cars", "/buyers/won-cars/0", "/buyers/won-cars/42/other"]) expect(wonCarLoginPath(path)).toBeNull();
});

test.each(["", "true", "0"])("disabled build %s keeps original buyer login destinations", value => {
  vi.stubEnv("NEXT_PUBLIC_JUNKERZ_PICKUP_ENGAGEMENT", value);
  expect(wonCarLoginPath("/buyers/won-cars/42")).toBeNull();
  expect(wonCarLandingPath(new URLSearchParams("won=42"))).toBeNull();
});
