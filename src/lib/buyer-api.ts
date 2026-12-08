import { wonCarLoginPath } from "@/lib/won-car-login";
import { API_BASE, API_DIRECT } from "@/lib/api-base";
const BASE = API_BASE;

function token(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem("buyer_token");
}

async function _fetch(path: string, init: RequestInit = {}) {
  const t = token();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(init.headers as Record<string, string> | undefined),
  };
  if (t) headers["Authorization"] = `Bearer ${t}`;
  const r = await fetch(`${BASE}${path}`, { ...init, headers });
  if (r.status === 401) {
    if (typeof window !== "undefined") {
      window.localStorage.removeItem("buyer_token");
      // Avoid redirect loops on the login page itself
      if (!window.location.pathname.endsWith("/buyers/login")) {
        const won = wonCarLoginPath(window.location.pathname);
        if (won) { window.location.href = won; return r; }
        const requestId = window.location.pathname === "/buyers/parts-requests"
          && new URLSearchParams(window.location.search).get("request");
        window.location.href = requestId ? `/buyers/login?request=${encodeURIComponent(requestId)}` : "/buyers/login";
      }
    }
  }
  return r;
}

async function _json(r: Response) {
  if (!r.ok) {
    const err = await r.json().catch(() => ({}));
    throw Object.assign(new Error((err as { error?: string }).error || `HTTP ${r.status}`), {status: r.status});
  }
  return r.json();
}

export type BuyerSignupBody = {
  email: string;
  password: string;
  business_name: string;
  // PR-J8 expansion (all optional at the column level; per-field "required"
  // is gated by the org's `buyer_signup_required_fields` JSONB list).
  contact_name?: string;
  address?: string;
  phone?: string;
  website?: string;
  license_number?: string;
  notification_email?: string;
  // Optional texting consent, unchecked by default. Carriers require a
  // reviewable consent control before Junkerz may text a buyer at all.
  sms_consent?: boolean;
  // English or Español; the bid-rule form follows it (2026-11-09).
  preferred_language?: "en" | "es";
  // Robot check: the signed ticket signup-config gave this page, and the
  // hidden trap box people never see.
  form_ticket?: string;
  confirm_site?: string;
};

export type SignupConfig = {
  form_ticket?: string;
  required_fields: string[];
  all_fields: string[];
  onboarding: OnboardingStatus;
};

export type OnboardingItem = {
  key: string; label: string; kind: "document" | "terms" | "payment";
  required: boolean; requested: boolean; completed: boolean;
  review_status: string; next_action_url: string;
};
export type OnboardingStatus = {
  policy_version: number; items: OnboardingItem[];
  approval_ready: boolean; payment_ready: boolean; approved: boolean;
  active: boolean; suspended_reason?: string;
  approval_policy_version?: number;
};

export type DocumentType = "w9" | "license" | "insurance" | "id";

// A town to centre a rule's circle on. `zip` is the ZIP nearest its middle.
export type Place = { city: string; state: string; zip: string; zips: number };

// One chip on the bid-rule form: "817 · 682" and the towns it covers.
export type AreaCodeGroup = {
  key: string;
  codes: string[];
  label: string;
  state: string;
  towns: string[];
};

type ReviewBid = {
  bid_cents: number;
  pickup_start_at: string;
  pickup_end_at: string;
  bid_expires_at: string;
};
export type ReviewResponse = { response: "bid" } & ReviewBid | { response: "pass" };
type ReviewReceipt = {
  invite_id: number;
  response: "bid" | "pass" | null;
} & { [Field in keyof ReviewBid]: ReviewBid[Field] | null };
export type ReviewInvite = ReviewReceipt & {
  expires_at: string;
  approved_photo_ids: number[];
  vehicle: {
    year: number | null;
    make: string | null;
    model: string | null;
    mileage: number | null;
    condition: string | null;
    title_status: string | null;
    title_in_hand: string | null;
    runs: boolean | null;
    starts: boolean | null;
    has_catalytic: boolean | null;
    offer_city: string | null;
    offer_state: string | null;
  };
};

export const buyerApi = {
  partReplyView: (id: string) => _fetch(`/api/buyers/parts-requests/${encodeURIComponent(id)}/reply`, {cache: "no-store"}).then(_json),
  partMarketPrices: (id: string) => _fetch(`/api/buyers/parts-requests/${encodeURIComponent(id)}/market-prices`, {cache: "no-store"}).then(_json),
  sendPartReply: (id: string, body: Record<string, unknown>) => _fetch(`/api/buyers/parts-requests/${encodeURIComponent(id)}/reply`, {
    method: "POST", body: JSON.stringify(body),
  }).then(_json),
  yardDirectMessages: (before?: string) => _fetch("/api/buyers/yard-direct-messages" +
    (before ? `?before=${encodeURIComponent(before)}` : ""), {cache:"no-store"}).then(_json),
  sendYardDirectMessage: (text: string, idempotency_key: string) => _fetch("/api/buyers/yard-direct-messages",
    {method: "POST", body: JSON.stringify({text, idempotency_key})}).then(_json),
  partsRequests: () => _fetch("/api/buyers/parts-requests", {cache:"no-store"}).then(_json),
  signup: (b: BuyerSignupBody) =>
    _fetch("/api/buyers/auth/signup", { method: "POST", body: JSON.stringify(b) }).then(_json),
  signupConfig: () =>
    _fetch("/api/buyers/public/signup-config").then(_json) as Promise<SignupConfig>,
  uploadDocument: async (kind: DocumentType, file: File) => {
    const t = token();
    const fd = new FormData();
    fd.append("document_type", kind);
    fd.append("file", file);
    const r = await fetch(`${API_DIRECT}/api/buyers/documents/upload`, {
      method: "POST",
      headers: t ? { Authorization: `Bearer ${t}` } : {},
      body: fd,
    });
    return _json(r);
  },
  listDocuments: () => _fetch("/api/buyers/documents").then(_json),
  login: (email: string, password: string) =>
    _fetch("/api/buyers/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }).then(_json),
  requestRecovery: (email: string) =>
    _fetch("/api/buyers/auth/recovery", { method: "POST", body: JSON.stringify({ email }) }).then(_json),
  consumeRecovery: (token: string, password: string) =>
    _fetch("/api/buyers/auth/recovery/consume", { method: "POST", body: JSON.stringify({ token, password }) }).then(_json),
  me: () => _fetch("/api/buyers/me").then(_json),
  setLanguage: (language: "en" | "es") =>
    _fetch("/api/buyers/me/language", { method: "POST", body: JSON.stringify({ language }) }).then(_json),
  paymentMethod: () => _fetch("/api/buyers/onboarding/payment-method").then(_json),
  createPaymentSetup: () => _fetch("/api/buyers/onboarding/payment-setup", { method: "POST" }).then(_json),
  savePaymentMethod: (setupIntentId: string) => _fetch("/api/buyers/onboarding/payment-method", { method: "POST", body: JSON.stringify({setup_intent_id: setupIntentId}) }).then(_json),
  retryPickupPayment: (matchId: number) => _fetch(`/api/buyers/pickup/${matchId}/retry-payment`, { method: "POST" }).then(_json),
  startPickup: (matchId: number, etaMinutes: number) => _fetch(`/api/buyers/pickup/${matchId}/start`, { method: "POST", body: JSON.stringify({eta_minutes: etaMinutes}) }).then(_json),
  onboardingStatus: () => _fetch("/api/buyers/onboarding/status").then(_json) as Promise<OnboardingStatus>,
  signTerms: () => _fetch("/api/buyers/onboarding/sign-terms", { method: "POST" }).then(_json),
  uploadW9: async (file: File) => {
    const t = token();
    const fd = new FormData();
    fd.append("file", file);
    const r = await fetch(`${API_DIRECT}/api/buyers/onboarding/w9`, {
      method: "POST",
      headers: t ? { Authorization: `Bearer ${t}` } : {},
      body: fd,
    });
    return _json(r);
  },
  areaCodes: () =>
    _fetch("/api/buyers/area-codes").then(_json) as Promise<{ area_codes: AreaCodeGroup[] }>,
  zipLookup: (zip: string) =>
    _fetch(`/api/buyers/zip-lookup?zip=${encodeURIComponent(zip)}`).then(_json) as Promise<{
      zip: string; city: string; state: string;
    }>,
  places: (q: string) =>
    _fetch(`/api/buyers/places?q=${encodeURIComponent(q)}`).then(_json) as Promise<{
      places: Place[];
    }>,
  listRules: () => _fetch("/api/buyers/bid-rules").then(_json),
  getRule: (id: number) => _fetch(`/api/buyers/bid-rules/${id}`).then(_json),
  createRule: (rule: Record<string, unknown>) =>
    _fetch("/api/buyers/bid-rules", { method: "POST", body: JSON.stringify(rule) }).then(_json),
  updateRule: (id: number, patch: Record<string, unknown>) =>
    _fetch(`/api/buyers/bid-rules/${id}`, { method: "PATCH", body: JSON.stringify(patch) }).then(_json),
  deleteRule: (id: number) =>
    _fetch(`/api/buyers/bid-rules/${id}`, { method: "DELETE" }).then(_json),
  cloneRule: (id: number) =>
    _fetch(`/api/buyers/bid-rules/${id}/clone`, { method: "POST" }).then(_json),
  testRule: (id: number) =>
    _fetch(`/api/buyers/bid-rules/${id}/test`, { method: "POST" }).then(_json),
  wonCars: (status?: string) =>
    _fetch(`/api/buyers/won-cars${status ? `?status=${status}` : ""}`).then(_json),
  reviewRounds: () =>
    _fetch("/api/buyers/review-rounds", { cache: "no-store" }).then(_json) as Promise<{ invites: ReviewInvite[] }>,
  respondToReview: (inviteId: number, body: ReviewResponse) =>
    _fetch(`/api/buyers/review-rounds/${inviteId}/response`, {
      method: "POST", body: JSON.stringify(body), cache: "no-store",
    }).then(_json) as Promise<ReviewReceipt>,
  reviewPhoto: async (inviteId: number, photoId: number, signal: AbortSignal) => {
    const response = await _fetch(`/api/buyers/review-rounds/${inviteId}/photos/${photoId}`, {
      cache: "no-store", referrerPolicy: "no-referrer", signal,
    });
    if (!response.ok) throw new Error("Photo unavailable");
    return response.blob();
  },
  marketplace: (filters?: {
    year_min?: number; year_max?: number;
    make?: string; condition?: string; zip_prefix?: string;
  }) => {
    const q = new URLSearchParams()
    if (filters?.year_min) q.set("year_min", String(filters.year_min))
    if (filters?.year_max) q.set("year_max", String(filters.year_max))
    if (filters?.make) q.set("make", filters.make)
    if (filters?.condition) q.set("condition", filters.condition)
    if (filters?.zip_prefix) q.set("zip_prefix", filters.zip_prefix)
    const qs = q.toString()
    return _fetch(`/api/buyers/marketplace${qs ? `?${qs}` : ""}`).then(_json)
  },
  markPickedUp: (matchId: number) =>
    _fetch(`/api/buyers/won-cars/${matchId}/mark-picked-up`, { method: "POST" }).then(_json),
  ledger: () => _fetch("/api/buyers/ledger").then(_json),
  listDisputes: () => _fetch("/api/buyers/disputes").then(_json),
  openDispute: (b: { match_id: number; reason: string; description?: string; evidence_urls?: string[] }) =>
    _fetch("/api/buyers/disputes", { method: "POST", body: JSON.stringify(b) }).then(_json),
  createPickupAccessLink: (matchId: number) => _fetch(`/api/buyers/pickup/${matchId}/access-link`, {method: "POST"}).then(_json),
  revokePickupAccessLink: (matchId: number) => _fetch(`/api/buyers/pickup/${matchId}/access-link`, {method: "DELETE"}).then(_json),
  pickupPhotoBlob: async (photoId: number) => {
    const response = await _fetch(`/api/buyers/pickup/photos/${photoId}/raw`, {cache: "no-store", referrerPolicy: "no-referrer"});
    if (!response.ok) throw new Error("Photo unavailable.");
    return response.blob();
  },
  pickupDetail: (matchId: number) =>
    _fetch(`/api/buyers/pickup/${matchId}/detail`).then(_json),
  pickupBillOfSale: async (matchId: number): Promise<Blob> => {
    const response = await _fetch(`/api/buyers/pickup/${matchId}/bill-of-sale`, {cache: "no-store", referrerPolicy: "no-referrer"});
    if (!response.ok) throw new Error("The signed Bill of Sale is unavailable. Contact Junkerz for help.");
    return response.blob();
  },
  pickupPhoto: async (matchId: number, kind: string, file: File, caption?: string) => {
    const t = token();
    const fd = new FormData();
    fd.append("photo_kind", kind);
    fd.append("file", file);
    if (caption) fd.append("caption", caption);
    const r = await fetch(`${API_DIRECT}/api/buyers/pickup/${matchId}/photo`, {
      method: "POST",
      headers: t ? { Authorization: `Bearer ${t}` } : {},
      body: fd,
    });
    return _json(r);
  },
  pickupSignature: (matchId: number, body: {
    signer_role: "seller" | "buyer";
    signer_name?: string;
    signature: string;
    document_revision: string;
  }) =>
    _fetch(`/api/buyers/pickup/${matchId}/signature`, {
      method: "POST",
      body: JSON.stringify(body),
    }).then(_json),
  pickupVin: (matchId: number, vin: string) =>
    _fetch(`/api/buyers/pickup/${matchId}/vin`, {
      method: "POST",
      body: JSON.stringify({ vin }),
    }).then(_json),
  pickupComplete: (matchId: number) =>
    _fetch(`/api/buyers/pickup/${matchId}/complete`, { method: "POST" }).then(_json),
};
