// Keep sign-in destinations inside the buyer portal.
export function buyerLoginPath(pathname: string, search: string) {
  const query = new URLSearchParams(search);
  if (pathname === "/buyers/parts-requests") {
    const id = query.get("request");
    return id ? `/buyers/login?request=${encodeURIComponent(id)}` : "/buyers/login?inbox=1";
  }
  const id = query.get("invite");
  return pathname === "/buyers/dashboard" && id && /^[1-9]\d*$/.test(id)
    ? `/buyers/login?invite=${id}` : "/buyers/login";
}

export function buyerLandingPath(search: string) {
  const query = new URLSearchParams(search);
  const request = query.get("request");
  if (request) return `/buyers/parts-requests?request=${encodeURIComponent(request)}`;
  if (query.get("inbox") === "1") return "/buyers/parts-requests";
  const invite = query.get("invite");
  return invite && /^[1-9]\d*$/.test(invite) ? `/buyers/dashboard?invite=${invite}` : "/buyers/dashboard";
}
