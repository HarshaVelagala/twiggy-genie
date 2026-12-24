export function getRouteAccess({ user, loading }) {
  if (loading) return "loading";
  return user ? "allowed" : "unauthenticated";
}

export function getAdminRouteAccess({ user, loading }) {
  const access = getRouteAccess({ user, loading });
  if (access !== "allowed") return access;
  return user.role === "admin" ? "allowed" : "forbidden";
}
