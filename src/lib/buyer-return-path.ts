import { wonCarLandingPath, wonCarLoginPath } from "./won-car-login";

export const inviteTrackingEnabled = () => process.env.NEXT_PUBLIC_JUNKERZ_BUYER_VIEW_TRACKING === "1";

// Keep sign-in destinations inside the buyer portal.
export function buyerLoginPath(pathname: string, search: string, expiredSession = false) {
  const won = wonCarLoginPath(pathname);
  if (won) return won;
  const query = new URLSearchParams(search);
  if (pathname === "/buyers/parts-requests") {
    const id = query.get("request");
    return id ? `/buyers/login?request=${encodeURIComponent(id)}` : expiredSession ? "/buyers/login" : "/buyers/login?inbox=1";
  }
  const id = query.get("invite");
  return inviteTrackingEnabled() && pathname === "/buyers/dashboard" && id && /^[1-9]\d*$/.test(id)
    ? `/buyers/login?invite=${id}` : "/buyers/login";
}

export function buyerLandingPath(search: string) {
  const query = new URLSearchParams(search);
  const won = wonCarLandingPath(query);
  if (won) return won;
  const request = query.get("request");
  if (request) return `/buyers/parts-requests?request=${encodeURIComponent(request)}`;
  if (query.get("inbox") === "1") return "/buyers/parts-requests";
  const invite = query.get("invite");
  return inviteTrackingEnabled() && invite && /^[1-9]\d*$/.test(invite) ? `/buyers/dashboard?invite=${invite}` : "/buyers/dashboard";
}
