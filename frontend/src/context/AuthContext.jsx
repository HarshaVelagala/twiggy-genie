import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { apiRequest } from "../services/api.js";
import { clearLegacyStoredToken, loginWithCookie, logoutSession, restoreSession } from "../services/authApi.js";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const authRevision = useRef(0);

  useEffect(() => {
    clearLegacyStoredToken();
    let active = true;
    const revision = authRevision.current;
    restoreSession()
      .then(({ user: currentUser }) => { if (active && revision === authRevision.current) setUser(currentUser); })
      .catch(() => { if (active && revision === authRevision.current) setUser(null); })
      .finally(() => { if (active && revision === authRevision.current) setLoading(false); });
    return () => { active = false; };
  }, []);

  const login = useCallback(async (credentials) => {
    const revision = ++authRevision.current;
    const result = await loginWithCookie(credentials);
    if (revision === authRevision.current) { setUser(result.user); setLoading(false); }
    return result.user;
  }, []);

  const logout = useCallback(async () => {
    ++authRevision.current;
    await logoutSession();
    setUser(null);
    setLoading(false);
  }, []);

  const register = useCallback(
    (details) => apiRequest("/api/auth/register", { method: "POST", body: JSON.stringify(details) }),
    [],
  );

  const updateProfile = useCallback(async (details) => {
    const { user: updatedUser } = await apiRequest("/api/users/profile", {
      method: "PUT",
      body: JSON.stringify(details),
    });
    setUser(updatedUser);
    return updatedUser;
  }, []);

  return <AuthContext.Provider value={{ user, loading, login, logout, register, updateProfile }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within an AuthProvider");
  return context;
}
