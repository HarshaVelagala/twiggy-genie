import { apiRequest, setSessionCsrfToken } from "./api.js";

export async function loginWithCookie(credentials) {
  const loginResult = await apiRequest("/api/auth/login", {
    method: "POST",
    headers: { "X-Twiggy-Auth-Transport": "cookie" },
    body: JSON.stringify(credentials),
  });
  setSessionCsrfToken(loginResult.csrfToken);
  try { return await restoreSession(); }
  catch (error) {
    await logoutSession().catch(() => {});
    throw error;
  }
}
export async function restoreSession() {
  const result = await apiRequest("/api/auth/me");
  setSessionCsrfToken(result.csrfToken);
  return { user: result.user };
}
export async function logoutSession() {
  const result = await apiRequest("/api/auth/logout", { method: "POST" });
  setSessionCsrfToken("");
  return result;
}
export function clearLegacyStoredToken() {
  try { globalThis.localStorage?.removeItem("twiggy-genie-token"); } catch { /* Storage may be disabled by the browser. */ }
}
