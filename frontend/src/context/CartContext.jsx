import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { addCartItem, clearCart, getCart, removeCartItem, updateCartItem } from "../services/commerceApi.js";
import { useAuth } from "./AuthContext.jsx";

const CartContext = createContext(null);
const emptyCart = { items: [], groups: [], total: 0, count: 0 };

export function CartProvider({ children }) {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const [cart, setCart] = useState(emptyCart);
  const [loading, setLoading] = useState(false);
  const [loadedUser, setLoadedUser] = useState(null);

  const refresh = useCallback(async () => {
    if (!user) { setCart(emptyCart); return emptyCart; }
    setLoading(true);
    try { const result = await getCart(); setCart(result.cart); setLoadedUser(user); return result.cart; }
    finally { setLoading(false); }
  }, [user]);

  useEffect(() => {
    if (!user || pathname === "/genie") return undefined;
    let active = true;
    getCart().then((result) => { if (active) { setCart(result.cart); setLoadedUser(user); } })
      .catch(() => { if (active) { setCart(emptyCart); setLoadedUser(user); } });
    return () => { active = false; };
  }, [user, pathname]);

  const mutate = useCallback(async (operation) => {
    if (!user) throw new Error("Sign in to add items to your cart");
    const result = await operation();
    setCart(result.cart);
    setLoadedUser(user);
    return result.cart;
  }, [user]);

  const syncFromMcp = useCallback((nextCart) => {
    if (!nextCart || !Array.isArray(nextCart.items) || !Array.isArray(nextCart.groups)) return;
    setCart(nextCart);
    setLoadedUser(user);
  }, [user]);

  const value = {
    cart: user ? cart : emptyCart,
    loading: user ? loading || loadedUser !== user : false,
    refresh,
    syncFromMcp,
    add: (id, quantity = 1) => mutate(() => addCartItem(id, quantity)),
    update: (id, quantity) => mutate(() => updateCartItem(id, quantity)),
    remove: (id) => mutate(() => removeCartItem(id)),
    clear: () => mutate(clearCart),
  };
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const value = useContext(CartContext);
  if (!value) throw new Error("useCart must be used within CartProvider");
  return value;
}
