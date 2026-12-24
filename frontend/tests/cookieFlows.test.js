import { afterEach, describe, expect, it, vi } from "vitest";
import { getRestaurant, getRestaurantMenu, getRestaurants } from "../src/services/discoveryApi.js";
import { getFoodRecommendations } from "../src/services/aiApi.js";
import { addCartItem, checkout, clearCart, getCart, getOrder, getOrders, removeCartItem, updateCartItem } from "../src/services/commerceApi.js";
import { getAdminDashboard, getAdminDishes, getAdminOrder, getAdminOrders, getAdminRestaurants, saveAdminDish, saveAdminRestaurant, updateAdminOrderStatus } from "../src/services/adminApi.js";

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const ok = () => ({ ok: true, headers: new Headers({ "content-type": "application/json" }), json: async () => ({}) });

describe("cookie credentials across customer and admin API services", () => {
  it("keeps discovery, AI, commerce, order, and admin calls on the cookie/CSRF client", async () => {
    vi.stubGlobal("document", { cookie: "twiggy_genie_csrf=flow-csrf" });
    const fetch = vi.fn().mockImplementation(async () => ok());
    vi.stubGlobal("fetch", fetch);
    await getRestaurants(); await getRestaurant("R001"); await getRestaurantMenu("R001");
    await getFoodRecommendations("comfort food");
    await getCart(); await addCartItem("D0001", 1); await updateCartItem("D0001", 2); await removeCartItem("D0001"); await clearCart();
    await checkout({ deliveryAddress: "Here", paymentMethod: "cod" }, "checkout_1234"); await getOrders(); await getOrder("64c000000000000000000001");
    await getAdminDashboard(); await getAdminRestaurants(); await saveAdminRestaurant("", { id: "R999" });
    await getAdminDishes(); await saveAdminDish("", { id: "D9999" }); await getAdminOrders(); await getAdminOrder("64c000000000000000000001"); await updateAdminOrderStatus("64c000000000000000000001", "confirmed");
    expect(fetch).toHaveBeenCalledTimes(20);
    for (const [, options] of fetch.mock.calls) {
      expect(options.credentials).toBe("include");
      expect(options.headers.has("Authorization")).toBe(false);
    }
    for (const [, options] of fetch.mock.calls.filter(([, value]) => value.method && value.method !== "GET")) {
      expect(options.headers.get("X-CSRF-Token")).toBe("flow-csrf");
    }
  });
});
