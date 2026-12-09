export const pickupEngagementEnabled = () => process.env.NEXT_PUBLIC_JUNKERZ_PICKUP_ENGAGEMENT === "1";

export function wonCarLoginPath(pathname: string) {
  if (!pickupEngagementEnabled()) return null;
  const match = /^\/buyers\/won-cars\/([1-9]\d*)\/?$/.exec(pathname);
  return match ? `/buyers/login?won=${match[1]}` : null;
}

export function wonCarLandingPath(query: URLSearchParams) {
  const won = query.get("won");
  return pickupEngagementEnabled() && won && /^[1-9]\d*$/.test(won) ? `/buyers/won-cars/${won}` : null;
}
