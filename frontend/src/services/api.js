export function normalizeApiBaseUrl(value) {
  return (value ?? "")
    .trim()
    .replace(/\/+$/, "")
    .replace(/\/api$/i, "");
}

const apiBaseUrl = normalizeApiBaseUrl(
  import.meta.env.VITE_API_BASE_URL ??
    (import.meta.env.DEV ? "http://localhost:3000" : ""),
);
const csrfCookieName = "twiggy_genie_csrf";
let sessionCsrfToken = "";

function readCsrfToken() {
  if (typeof document === "undefined") return sessionCsrfToken;
  const cookie = document.cookie.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${csrfCookieName}=`));
  if (cookie) {
    try { return decodeURIComponent(cookie.slice(csrfCookieName.length + 1)); } catch { return ""; }
  }
  return sessionCsrfToken;
}

export function setSessionCsrfToken(token) { sessionCsrfToken = typeof token === "string" ? token : ""; }

export async function apiRequest(path, options = {}) {
  const method = options.method ?? "GET";
  const headers = new Headers(options.headers);
  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (!["GET", "HEAD", "OPTIONS"].includes(method.toUpperCase())) {
    const csrfToken = readCsrfToken();
    if (csrfToken && !headers.has("X-CSRF-Token")) headers.set("X-CSRF-Token", csrfToken);
  }

  let response;
  try {
    response = await fetch(`${apiBaseUrl}${path}`, {
      ...options,
      headers,
      credentials: "include",
    });
  } catch (error) {
    console.warn("API request failed before receiving a response", {
      method,
      path,
      errorName: error?.name ?? "Error",
    });
    throw error;
  }

  const contentType = response.headers.get("content-type") ?? "";
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    console.warn("API request returned an error response", {
      method,
      path,
      status: response.status,
      contentType,
    });
    throw new Error(
      result.error ?? `The request could not be completed (${response.status})`,
    );
  }
  return result;
}
