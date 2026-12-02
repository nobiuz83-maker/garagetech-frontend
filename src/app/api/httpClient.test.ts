// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { API_REQUEST_TIMEOUT_MS, login, requestApi, subscribeToSessionExpiration } from "./httpClient";

beforeEach(() => { vi.stubGlobal("fetch", vi.fn()); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("Cookie-authenticated HTTP requests", () => {
  it("obtains CSRF protection before login and sends cookies and the decoded token", async () => {
    vi.spyOn(document, "cookie", "get").mockReturnValue("XSRF-TOKEN=encoded%3Dtoken");
    vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 204 }));
    await login("browser@example.test", "temporary test value");
    expect(fetch).toHaveBeenNthCalledWith(1, expect.stringContaining("/sanctum/csrf-cookie"), expect.objectContaining({ credentials: "include" }));
    expect(fetch).toHaveBeenNthCalledWith(2, expect.stringContaining("/login"), expect.objectContaining({
      method: "POST", credentials: "include",
      headers: expect.objectContaining({ "X-XSRF-TOKEN": "encoded=token" }),
    }));
    const csrfRequestHeaders = vi.mocked(fetch).mock.calls[0][1]?.headers as Record<string, string>;
    const loginRequestHeaders = vi.mocked(fetch).mock.calls[1][1]?.headers as Record<string, string>;
    for (const requestHeaders of [csrfRequestHeaders, loginRequestHeaders]) {
      expect(requestHeaders["X-Request-ID"]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    }
    expect(loginRequestHeaders["X-Request-ID"]).not.toBe(csrfRequestHeaders["X-Request-ID"]);
  });

  it("aborts an unresponsive request and reports a translated timeout", async () => {
    vi.useFakeTimers();
    vi.mocked(fetch).mockImplementation((_url, options) => new Promise((_resolve, reject) => {
      options?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
    }));
    const assertion = expect(requestApi("/api/v1/clients")).rejects.toMatchObject({ translationKey: "api:timeout" });
    await vi.advanceTimersByTimeAsync(API_REQUEST_TIMEOUT_MS);
    await assertion;
    expect(vi.getTimerCount()).toBe(0);
  });

  it("notifies session listeners only for protected 401 responses", async () => {
    const listener = vi.fn();
    const unsubscribe = subscribeToSessionExpiration(listener);
    for (const status of [401, 419, 403]) {
      vi.mocked(fetch).mockResolvedValueOnce(new Response("{}", { status }));
      await expect(requestApi("/api/v1/clients")).rejects.toMatchObject({ status, translationKey: status === 403 ? "api:forbidden" : status === 419 ? "api:csrfFailed" : "api:sessionExpired" });
    }
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    vi.mocked(fetch).mockResolvedValueOnce(new Response("{}", { status: 401 }));
    await expect(requestApi("/api/v1/clients")).rejects.toMatchObject({ status: 401 });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("reports AuthService unavailability without expiring the browser session", async () => {
    const listener = vi.fn();
    const unsubscribe = subscribeToSessionExpiration(listener);
    vi.mocked(fetch).mockResolvedValueOnce(new Response('{"error":"AUTH_SERVICE_UNAVAILABLE"}', { status: 503 }));

    await expect(requestApi("/api/v1/clients")).rejects.toMatchObject({ status: 503, translationKey: "api:unavailable" });
    expect(listener).not.toHaveBeenCalled();
    unsubscribe();
  });

  it.each([
    [401, {}, "api:invalidCredentials"],
    [419, {}, "api:csrfFailed"],
    [422, { errors: { email: ["INVALID_CREDENTIALS"] } }, "api:invalidCredentials"],
    [422, { errors: { email: ["required"] } }, "api:validation"],
    [429, {}, "api:tooManyRequests"],
    [500, {}, "api:requestFailed"],
  ])("reports login HTTP %s accurately without expiring a session", async (status, payload, translationKey) => {
    const listener = vi.fn();
    const unsubscribe = subscribeToSessionExpiration(listener);
    vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify(payload), { status }));
    try {
      await expect(login("browser@example.test", "incorrect password")).rejects.toMatchObject({ status, translationKey });
      expect(listener).not.toHaveBeenCalled();
    } finally {
      unsubscribe();
    }
  });

  it("preserves validation locations without presenting server error messages as user text", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({ errors: { email: ["Invalid email"] } }), { status: 422 }));
    await expect(requestApi("/api/v1/clients", "POST", {})).rejects.toMatchObject({
      status: 422, translationKey: "api:validation", validationErrors: { email: ["Invalid email"] },
    });
    vi.mocked(fetch).mockRejectedValueOnce(new TypeError("Network error"));
    await expect(requestApi("/api/v1/clients")).rejects.toMatchObject({ translationKey: "api:unavailable" });
  });
});
