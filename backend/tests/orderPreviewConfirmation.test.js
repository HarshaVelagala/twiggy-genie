import { afterEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import Cart from "../src/models/cart.js";
import Dish from "../src/models/dish.js";
import Order from "../src/models/order.js";
import Restaurant from "../src/models/restaurant.js";
import User from "../src/models/user.js";
import { createOrdersForCart } from "../src/services/commerce.js";

const userId = "64c000000000000000000098";
const currentCart = { items: [{ dishId: "D0001", quantity: 1 }], save: vi.fn() };
function query(value) {
  const result = { session: vi.fn(() => result), lean: vi.fn(async () => value), then: (resolve, reject) => Promise.resolve(value).then(resolve, reject) };
  return result;
}
afterEach(() => vi.restoreAllMocks());

describe("preview-bound order creation", () => {
  it("rejects a changed preview inside the checkout transaction before inserting orders or clearing cart", async () => {
    const session = { withTransaction: vi.fn(async (callback) => callback()), endSession: vi.fn() };
    vi.spyOn(mongoose, "startSession").mockResolvedValue(session);
    vi.spyOn(Cart, "findOne").mockReturnValue(query(currentCart));
    vi.spyOn(User, "findById").mockReturnValue(query({ supportedDiet: "veg", allergens: [], defaultBudget: 0 }));
    vi.spyOn(Dish, "find").mockReturnValue(query([{ id: "D0001", restaurant_id: "R001", name: "Dosa", veg_type: "veg", jain_friendly: true, allergens: [], price: 100, prep_minutes: 15 }]));
    vi.spyOn(Restaurant, "find").mockReturnValue(query([{ id: "R001", name: "Cafe", is_open: true }]));
    const insertMany = vi.spyOn(Order, "insertMany");
    await expect(createOrdersForCart({ userId, cart: currentCart, checkout: { deliveryAddress: "Home", paymentMethod: "cod" }, checkoutKey: "preview_key_123", expectedPreviewFingerprint: "0".repeat(64) })).rejects.toMatchObject({ status: 409 });
    expect(insertMany).not.toHaveBeenCalled();
    expect(currentCart.save).not.toHaveBeenCalled();
    expect(session.endSession).toHaveBeenCalledOnce();
  });
});
