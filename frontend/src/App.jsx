import { useState } from "react";
import { BrowserRouter, Link, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext.jsx";
import ProtectedRoute from "./components/ProtectedRoute.jsx";
import LoginPage from "./pages/LoginPage.jsx";
import ProfilePage from "./pages/ProfilePage.jsx";
import RegisterPage from "./pages/RegisterPage.jsx";
import RestaurantsPage from "./pages/RestaurantsPage.jsx";
import RestaurantDetailsPage from "./pages/RestaurantDetailsPage.jsx";
import RestaurantMenuPage from "./pages/RestaurantMenuPage.jsx";
import AIRecommendationsPage from "./pages/AIRecommendationsPage.jsx";
import GeniePage from "./pages/GeniePage.jsx";
import { CartProvider, useCart } from "./context/CartContext.jsx";
import CartPage from "./pages/CartPage.jsx";
import OrdersPage from "./pages/OrdersPage.jsx";
import OrderDetailsPage from "./pages/OrderDetailsPage.jsx";
import OrderConfirmationPage from "./pages/OrderConfirmationPage.jsx";
import ProtectedAdminRoute from "./components/ProtectedAdminRoute.jsx";
import AdminDashboardPage from "./pages/AdminDashboardPage.jsx";
import AdminRestaurantsPage from "./pages/AdminRestaurantsPage.jsx";
import AdminDishesPage from "./pages/AdminDishesPage.jsx";
import AdminOrdersPage from "./pages/AdminOrdersPage.jsx";

function Navigation() {
  const { user, logout } = useAuth();
  const { cart } = useCart();
  const [logoutError, setLogoutError] = useState("");
  return (
    <header className="border-b border-slate-200 bg-white">
      <nav className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
        <Link className="text-lg font-bold text-emerald-800" to="/">Twiggy Genie</Link>
        <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2 text-xs sm:gap-4 sm:text-sm">
          <Link className="text-slate-700 hover:text-emerald-800" to="/">Discover</Link>
          {user ? (
            <>
              <Link className="text-slate-700 hover:text-emerald-800" to="/recommendations">AI picks</Link>
              <Link className="font-semibold text-emerald-800 hover:text-emerald-900" to="/genie">Genie</Link>
              <Link className="text-slate-700 hover:text-emerald-800" to="/profile">Profile</Link>
              <Link className="text-slate-700 hover:text-emerald-800" to="/cart">Cart ({cart.count})</Link>
              <Link className="text-slate-700 hover:text-emerald-800" to="/orders">My orders</Link>
              {user.role === "admin" && <Link className="font-semibold text-emerald-800" to="/admin">Admin</Link>}
              <button className="font-medium text-slate-700 hover:text-emerald-800" onClick={() => { setLogoutError(""); logout().catch((error) => setLogoutError(error.message)); }} type="button">Sign out</button>
            </>
          ) : (
            <>
              <Link className="text-slate-700 hover:text-emerald-800" to="/login">Sign in</Link>
              <Link className="rounded-lg bg-emerald-700 px-3 py-2 font-medium text-white hover:bg-emerald-800" to="/register">Create account</Link>
            </>
          )}
        </div>
        {logoutError && <p className="text-xs text-red-700" role="alert">{logoutError}</p>}
      </nav>
    </header>
  );
}

function AppRoutes() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <Navigation />
      <main className="px-4">
        <Routes>
          <Route path="/" element={<RestaurantsPage />} />
          <Route path="/restaurants/:restaurantId" element={<RestaurantDetailsPage />} />
          <Route path="/restaurants/:restaurantId/menu" element={<RestaurantMenuPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route
            path="/recommendations"
            element={
              <ProtectedRoute>
                <AIRecommendationsPage />
              </ProtectedRoute>
            }
          />
          <Route path="/genie" element={<ProtectedRoute><GeniePage /></ProtectedRoute>} />
          <Route
            path="/profile"
            element={
              <ProtectedRoute>
                <ProfilePage />
              </ProtectedRoute>
            }
          />
          <Route path="/cart" element={<ProtectedRoute><CartPage /></ProtectedRoute>} />
          <Route path="/orders" element={<ProtectedRoute><OrdersPage /></ProtectedRoute>} />
          <Route path="/orders/:orderId" element={<ProtectedRoute><OrderDetailsPage /></ProtectedRoute>} />
          <Route path="/orders/confirmation" element={<ProtectedRoute><OrderConfirmationPage /></ProtectedRoute>} />
          <Route path="/admin" element={<ProtectedAdminRoute><AdminDashboardPage /></ProtectedAdminRoute>} />
          <Route path="/admin/restaurants" element={<ProtectedAdminRoute><AdminRestaurantsPage /></ProtectedAdminRoute>} />
          <Route path="/admin/dishes" element={<ProtectedAdminRoute><AdminDishesPage /></ProtectedAdminRoute>} />
          <Route path="/admin/orders" element={<ProtectedAdminRoute><AdminOrdersPage /></ProtectedAdminRoute>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  );
}

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <CartProvider>
          <AppRoutes />
        </CartProvider>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
