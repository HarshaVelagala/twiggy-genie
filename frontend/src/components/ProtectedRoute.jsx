import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import { getRouteAccess } from "../utils/routeAccess.js";

export default function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  const access = getRouteAccess({ user, loading });
  if (access === "loading") {
    return <p className="p-8 text-center text-slate-600">Loading your profile…</p>;
  }
  if (access === "unauthenticated") {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }
  return children;
}
