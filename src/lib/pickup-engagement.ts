import { useEffect, useRef } from "react";
import { pickupEngagementEnabled } from "./won-car-login";
import { API_BASE } from "./api-base";

type PickupEvent = "viewed" | "call_tapped";

export async function postPickupEngagement(path: string, token: string | null, pickupId: number, event: PickupEvent) {
  if (!token) throw new Error("Missing pickup credential");
  const response = await fetch(API_BASE + path, {
    method: "POST", keepalive: true, credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ pickup_order_id: pickupId, event }),
  });
  if (!response.ok) throw new Error("Pickup activity could not be saved");
}

export function usePickupEngagement(pickupId: number | null, record: (id: number, event: PickupEvent) => Promise<void>) {
  const topLevel = pickupEngagementEnabled() && typeof window !== "undefined" && window.top === window.self;
  const heading = useRef<HTMLHeadingElement>(null);
  const recorded = useRef(new Set<number>());
  useEffect(() => {
    const element = heading.current;
    if (!topLevel || !pickupId || !element || !window.IntersectionObserver) return;
    let visible = false;
    let active = true;
    function seen() {
      if (!pickupId || !visible || document.visibilityState !== "visible" || recorded.current.has(pickupId)) return;
      recorded.current.add(pickupId);
      void record(pickupId, "viewed").catch(() => recorded.current.delete(pickupId));
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (!active) return;
      visible = entry.isIntersecting && entry.intersectionRatio > 0;
      seen();
    }, { threshold: [0, 0.01] });
    observer.observe(element);
    document.addEventListener("visibilitychange", seen);
    window.addEventListener("online", seen);
    return () => {
      active = false;
      observer.disconnect();
      document.removeEventListener("visibilitychange", seen);
      window.removeEventListener("online", seen);
    };
  }, [pickupId, record, topLevel]);
  function callTapped() {
    if (topLevel && pickupId) void record(pickupId, "call_tapped").catch(() => {});
  }
  return { heading, callTapped };
}
