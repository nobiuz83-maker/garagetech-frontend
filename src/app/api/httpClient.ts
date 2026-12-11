import i18n from "../i18n";
import { z } from "zod";

const backendUrl = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
const errorSchema = z.object({ message: z.string().optional(), errors: z.record(z.string(), z.array(z.string())).optional(), error: z.object({ code: z.string().optional() }).optional() });
const sessionExpirationListeners = new Set<() => void>();
const pendingApiRequestControllers = new Set<AbortController>();
export const API_REQUEST_TIMEOUT_MS = 20_000;

export function abortPendingApiRequests(): void {
  for (const requestController of pendingApiRequestControllers) {
    requestController.abort();
  }
}

export class ApiError extends Error {
  readonly status: number;
  readonly translationKey: string;
  readonly validationErrors: Record<string, string[]>;

  constructor(status: number, translationKey: string, validationErrors: Record<string, string[]> = {}) {
    super(`API request failed with status ${status}.`);
    this.status = status;
    this.translationKey = translationKey;
    this.validationErrors = validationErrors;
  }
}

export function subscribeToSessionExpiration(listener: () => void): () => void {
  sessionExpirationListeners.add(listener);
  return () => { sessionExpirationListeners.delete(listener); };
}

type AuthenticationContext = "protected" | "session-check" | "login" | "logout" | "public";

async function responseError(response: Response, authenticationContext: AuthenticationContext): Promise<ApiError> {
  const payload = errorSchema.safeParse(await response.json().catch(() => null));
  const validationErrors = payload.success ? payload.data.errors ?? {} : {};
  const codes = Object.values(validationErrors).flat();
  const serverCode = payload.success ? payload.data.error?.code : undefined;
  const appointmentErrorKeys: Record<string, string> = {
    APPOINTMENT_CONFLICT: "service:conflict", APPOINTMENT_CLIENT_REQUIRED: "service:clientRequired",
    APPOINTMENT_VEHICLE_REQUIRED: "service:vehicleRequired", APPOINTMENT_TIME_INVALID: "service:timeInvalid",
    APPOINTMENT_OUTSIDE_HOURS: "service:outsideHours", APPOINTMENT_BOOKING_LEAD: "service:bookingLead",
    APPOINTMENT_STATUS_INVALID: "service:statusInvalid", APPOINTMENT_ADDRESS_CONFIRMATION: "service:addressConfirmation",
    APPOINTMENT_POSTAL_INVALID: "service:postalInvalid", HISTORY_REFERENCED: "api:historyReferenced",
  };
  const appointmentErrorKey = codes.map((code) => appointmentErrorKeys[code]).find(Boolean);
  const translationKey = serverCode === 'INTERVENTION_INVOICED' ? 'commerce:serverInvoiced'
    : serverCode === 'INVENTORY_LINE_ALREADY_REVERSED' ? 'commerce:serverAlreadyReversed'
    : codes.includes('INSUFFICIENT_STOCK') ? 'commerce:serverInsufficientStock'
    : response.status === 409 && payload.success && payload.data.message === "APPOINTMENT_VERSION_CONFLICT" ? "api:concurrentUpdate"
    : response.status === 422 && appointmentErrorKey ? appointmentErrorKey
    : codes.includes("LAST_VEHICLE_REQUIRED") ? "errors:lastVehicle"
    : response.status === 422 && codes.includes("INVALID_CREDENTIALS") ? "api:invalidCredentials"
    : response.status === 401 && authenticationContext === "login" ? "api:invalidCredentials"
    : response.status === 419 ? "api:csrfFailed"
    : response.status === 401 ? authenticationContext === "protected" ? "api:sessionExpired" : "api:requestFailed"
    : response.status === 403 ? "api:forbidden"
    : response.status === 400 ? "api:companyRequired"
    : response.status === 404 ? "api:notFound"
    : response.status === 409 ? "api:importConflict"
    : response.status === 422 ? "api:validation"
    : response.status === 429 ? "api:tooManyRequests"
    : response.status === 503 ? "api:unavailable"
    : "api:requestFailed";
  if (authenticationContext === "protected" && response.status === 401) {
    for (const listener of sessionExpirationListeners) listener();
  }
  return new ApiError(response.status, translationKey, validationErrors);
}

export async function requestApi(path: string, method = "GET", body?: unknown, authenticationContext: AuthenticationContext = "protected", additionalHeaders: { "X-Company-ID"?: string; "Idempotency-Key"?: string } = {}): Promise<unknown> {
  const controller = new AbortController();
  pendingApiRequestControllers.add(controller);
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, API_REQUEST_TIMEOUT_MS);
  try {
    const requestId = globalThis.crypto.randomUUID();
    const csrfCookie = document.cookie.split("; ").find((cookie) => cookie.startsWith("XSRF-TOKEN="));
    const response = await fetch(`${backendUrl}${path}`, {
      method,
      credentials: "include",
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        "Accept-Language": i18n.resolvedLanguage ?? "fr-CA",
        "X-Requested-With": "XMLHttpRequest",
        "X-Request-ID": requestId,
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(csrfCookie ? { "X-XSRF-TOKEN": decodeURIComponent(csrfCookie.slice("XSRF-TOKEN=".length)) } : {}),
        ...additionalHeaders,
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    if (!response.ok) throw await responseError(response, authenticationContext);
    if (response.status === 204) return undefined;
    try {
      return await response.json();
    } catch {
      if (controller.signal.aborted) throw new ApiError(0, timedOut ? "api:timeout" : "api:requestCancelled");
      throw new ApiError(response.status, "api:invalidResponse");
    }
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(0, controller.signal.aborted ? timedOut ? "api:timeout" : "api:requestCancelled" : "api:unavailable");
  } finally {
    clearTimeout(timeoutId);
    pendingApiRequestControllers.delete(controller);
  }
}

export async function verifySession(): Promise<void> {
  await requestApi("/api/user", "GET", undefined, "session-check");
}

export async function loadCurrentUser(): Promise<{ id: string; name: string; email: string }> {
  const profile = z.object({
    id: z.union([z.string(), z.number().int().positive()]),
    name: z.string(),
    email: z.string().email(),
  }).safeParse(await requestApi('/api/user', 'GET', undefined, 'session-check'));
  if (!profile.success) {
    throw new ApiError(200, 'api:invalidResponse');
  }

  return { ...profile.data, id: String(profile.data.id) };
}

export async function login(email: string, password: string): Promise<void> {
  await requestApi("/sanctum/csrf-cookie", "GET", undefined, "session-check");
  await requestApi("/login", "POST", { email, password }, "login");
}

export async function logout(): Promise<void> {
  await requestApi("/logout", "POST", undefined, "logout");
}
