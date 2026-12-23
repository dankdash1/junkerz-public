import { API_BASE } from "@/lib/api-base";
import { getQuoteAttribution } from "@/lib/attribution";
const BASE = API_BASE;

export async function submitQuote(payload: {
  vin?: string; year: number; make: string; model: string;
  condition: string; title_status: string;
  zip_code: string; photo_count?: number;
  trim?: string; mileage?: number;
  make_id?: number | null; model_id?: number | null;
  /** Signed specs from the optional VIN/plate lookup; valid only while vin/year/make/model/trim match. */
  vehicle_lookup_token?: string;
  runs?: boolean; starts?: boolean;
  all_wheels_attached?: boolean; all_tires_inflated?: boolean;
  // Which axle is flat — decides wheel-lift vs flatbed.
  flat_tire_position?: "none" | "front" | "rear" | "both";
  engine_state?: "intact" | "partial" | "missing";
  transmission_state?: "intact" | "partial" | "missing";
  has_catalytic?: boolean; has_battery?: boolean; has_keys?: boolean;
  damage_zones?: Record<string, "none" | "some">;
  contact_phone: string; contact_email: string;
  // Seller's name for the bill of sale; plate is optional (VIN or plate).
  contact_name?: string;
  license_plate?: string; license_plate_state?: string;
  // Seller ticked the optional, unchecked-by-default "text me" box.
  sms_consent?: boolean;
  language?: "en" | "es";
  pickup_address?: string;
}) {
  // Attach where this seller came from, so the offer row can say
  // whether the car arrived from Google, Bing, Facebook or direct.
  const attribution = getQuoteAttribution() || undefined;
  const r = await fetch(`${BASE}/api/public/junkerz/quote`, {
    method: "POST",
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify({ ...payload, attribution }),
  });
  if (!r.ok) {
    const err = await r.json().catch(() => ({}));
    // status 429 = the daily quote limit (dankdashbackend4 #4229). Never retried.
    throw Object.assign(new Error((err as any).error || `quote failed: ${r.status}`), { status: r.status });
  }
  return r.json();
}

export async function getOffer(offerId: number) {
  const r = await fetch(`${BASE}/api/public/junkerz/offer/${offerId}`);
  if (!r.ok) {
    // Carry the HTTP status so callers can tell "slow down" (429) from a passing failure.
    throw Object.assign(new Error(`offer load failed: ${r.status}`), { status: r.status });
  }
  return r.json();
}

export async function sendOtp(phone: string) {
  const r = await fetch(`${BASE}/api/public/junkerz/otp/send`, {
    method: "POST",
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify({phone}),
  });
  if (!r.ok) {
    const err = await r.json().catch(() => ({}));
    throw new Error((err as any).error || `otp/send failed: ${r.status}`);
  }
  return r.json();
}

export async function verifyOtp(phone: string, code: string) {
  const r = await fetch(`${BASE}/api/public/junkerz/otp/verify`, {
    method: "POST",
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify({phone, code}),
  });
  if (!r.ok) {
    const err = await r.json().catch(() => ({}));
    throw new Error((err as any).error || `otp/verify failed: ${r.status}`);
  }
  return r.json();
}

/** What the seller is being asked to accept or turn down. */
export async function getOfferForToken(token: string) {
  const r = await fetch(`${BASE}/api/public/junkerz/seller/decline/${token}`);
  if (!r.ok) throw new Error(`lookup failed: ${r.status}`);
  return r.json();
}

/** The seller says no — and tells us why. */
export async function declineOffer(token: string, body: {
  reason: "price" | "timing" | "already_sold" | "other";
  note?: string;
  desired_cents?: number;
  competitor_name?: string;
  competitor_cents?: number;
  wants_callback?: boolean;
}) {
  const r = await fetch(`${BASE}/api/public/junkerz/seller/decline/${token}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!r.ok) {
    const e = await r.json().catch(() => ({}));
    throw new Error((e as { error?: string }).error || `decline failed: ${r.status}`);
  }
  return r.json();
}
