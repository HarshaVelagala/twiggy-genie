export function backendUrl(base, path) {
  const normalized = base.replace(/\/+$/, "");
  return `${normalized}${path.startsWith("/api/") ? path : `/api${path.startsWith("/") ? path : `/${path}`}`}`;
}

export async function backendRequest({ baseUrl, token, path, method = "GET", body, headers = {}, fetchImpl = fetch }) {
  const response = await fetchImpl(backendUrl(baseUrl, path), {
    method,
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json", ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(10_000),
  });
  let payload;
  try { payload = await response.json(); } catch { payload = null; }
  if (!response.ok) {
    const error = new Error(typeof payload?.error === "string" ? payload.error : "Backend request failed");
    error.status = response.status;
    error.code = response.status === 401 ? "AUTHENTICATION_FAILED" : response.status === 409 ? "CONFLICT" : "BACKEND_ERROR";
    throw error;
  }
  return payload;
}

export async function authenticateToken({ baseUrl, token, fetchImpl = fetch }) {
  try {
    const result = await backendRequest({ baseUrl, token, path: "/auth/me", fetchImpl });
    if (!result?.user?.id) throw Object.assign(new Error("Backend user identity is missing"), { code: "AUTHENTICATION_FAILED", status: 401 });
    return result.user;
  } catch (error) {
    if (error.status === 401 || error.status === 404) throw Object.assign(new Error("Authentication required"), { status: 401, code: "AUTHENTICATION_FAILED" });
    if (error.status) throw error;
    throw Object.assign(new Error("Authentication service unavailable"), { status: 503, code: "AUTH_SERVICE_UNAVAILABLE" });
  }
}
