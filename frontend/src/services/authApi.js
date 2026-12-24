import { apiRequest } from "./api.js";

export async function loginWithCookie(credentials) {
  await apiRequest("/api/auth/login", {
    method: "POST",
    headers: { "X-Twiggy-Auth-Transport": "cookie" },
    body: JSON.stringify(credentials),
  });
  try { return await restoreSession(); }
  catch (error) {
    await logoutSession().catch(() => {});
    throw error;
  }
}
export const restoreSession = () => apiRequest("/api/auth/me");
export const logoutSession = () => apiRequest("/api/auth/logout", { method: "POST" });
export function clearLegacyStoredToken() {
  try { globalThis.localStorage?.removeItem("twiggy-genie-token"); } catch { /* Storage may be disabled by the browser. */ }
}
