import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/services/commerce.js", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, createOrdersForCartActual: actual.createOrdersForCart, createOrdersForCart: vi.fn() };
});
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import request from "supertest";
import app from "../src/app.js";
import Cart from "../src/models/cart.js";
import Dish from "../src/models/dish.js";
import Restaurant from "../src/models/restaurant.js";
import Order from "../src/models/order.js";
import User from "../src/models/user.js";
import { createOrdersForCart, createOrdersForCartActual, previewOrderForCart } from "../src/services/commerce.js";

const secret = "commerce-tests-jwt-secret";
const userId = "64c000000000000000000009";
const auth = () => `Bearer ${jwt.sign({}, secret, { subject: userId })}`;
const dish = { id: "D0001", restaurant_id: "R001", name: "Dosa", veg_type: "veg", jain_friendly: true, allergens: [], spice_level: 1, price: 100, prep_minutes: 10 };
const restaurant = { id: "R001", name: "Cafe", is_open: true };
function query(value) { const result = { lean: vi.fn().mockResolvedValue(value), session: vi.fn().mockReturnThis(), sort: vi.fn().mockResolvedValue(value), then: (resolve, reject) => Promise.resolve(value).then(resolve, reject) }; return result; }
beforeEach(() => { vi.stubEnv("JWT_SECRET", secret); vi.clearAllMocks(); const session = { withTransaction: vi.fn(async (callback) => callback()), endSession: vi.fn() }; vi.spyOn(mongoose, "startSession").mockResolvedValue(session); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

describe("cart APIs", () => {
  it("requires authentication", async () => { expect((await request(app).get("/api/cart")).status).toBe(401); });
  it("validates quantities and checks live dish and restaurant availability on add", async () => {
    expect((await request(app).post("/api/cart/items").set("Authorization", auth()).send({ dishId: "D0001", quantity: 0 })).status).toBe(400);
    vi.spyOn(Dish, "findOne").mockReturnValue(query(dish)); vi.spyOn(Restaurant, "findOne").mockReturnValue(query({ ...restaurant, is_open: false }));
    expect((await request(app).post("/api/cart/items").set("Authorization", auth()).send({ dishId: "D0001", quantity: 1 })).status).toBe(409);
  });
  it("adds, updates, removes, clears and returns current prices from MongoDB", async () => {
    const data = { items: [{ dishId: "D0001", quantity: 2 }] };
    const cartDoc = { items: [{ dishId: "D0001", quantity: 2 }], save: vi.fn().mockResolvedValue(undefined) };
    vi.spyOn(User, "findById").mockReturnValue(query({ supportedDiet: "veg", allergens: [], defaultBudget: 0 }));
    vi.spyOn(Dish, "findOne").mockReturnValue(query(dish)); vi.spyOn(Restaurant, "findOne").mockReturnValue(query(restaurant));
    vi.spyOn(Cart, "findOneAndUpdate").mockResolvedValue(cartDoc);
    const cartFind = vi.spyOn(Cart, "findOne").mockReturnValueOnce(query(null)).mockReturnValue(query(data)); vi.spyOn(Cart.prototype, "save").mockResolvedValue(undefined); vi.spyOn(Dish, "find").mockReturnValue(query([dish])); vi.spyOn(Restaurant, "find").mockReturnValue(query([restaurant]));
    let response = await request(app).post("/api/cart/items").set("Authorization", auth()).send({ dishId: "D0001", quantity: 2 });
    expect(response.status).toBe(200); expect(response.body.cart.total).toBe(200);
    cartFind.mockReturnValueOnce(query(cartDoc)).mockReturnValueOnce(query(data));
    response = await request(app).patch("/api/cart/items/D0001").set("Authorization", auth()).send({ quantity: 3 }); expect(response.status).toBe(200);
    cartFind.mockReturnValueOnce(query(cartDoc)).mockReturnValueOnce(query(data));
    response = await request(app).delete("/api/cart/items/D0001").set("Authorization", auth()); expect(response.status).toBe(200);
    response = await request(app).delete("/api/cart").set("Authorization", auth()); expect(response.status).toBe(200); expect(response.body.cart.count).toBe(0);
  });
});

describe("order APIs", () => {
  it("requires authentication for order listing, detail access, and status changes", async () => {
    const protectedRequests = [
      request(app).get("/api/orders"),
      request(app).get("/api/orders/64c000000000000000000001"),
      request(app).patch("/api/orders/64c000000000000000000001").send({ status: "delivered" }),
      request(app).put("/api/orders/64c000000000000000000001").send({ status: "delivered" }),
    ];
    const responses = await Promise.all(protectedRequests);
    expect(responses.map(({ status }) => status)).toEqual([401, 401, 401, 401]);
    expect((await request(app).post("/api/orders").send({})).status).toBe(401);
  });
  it("lists only orders belonging to the authenticated user", async () => {
    const ownOrders = [{ _id: "order_owned_by_user", userId }];
    const sorted = { lean: vi.fn().mockResolvedValue(ownOrders) };
    const sort = vi.fn().mockReturnValue(sorted);
    const find = vi.spyOn(Order, "find").mockReturnValue({ sort });
    const response = await request(app).get("/api/orders").set("Authorization", auth());
    expect(response.status).toBe(200);
    expect(response.body.orders).toEqual(ownOrders);
    expect(find).toHaveBeenCalledWith({ userId });
    expect(sort).toHaveBeenCalledWith({ createdAt: -1 });
  });
  it("does not allow changing order status through the customer API", async () => {
    const find = vi.spyOn(Order, "find"); const findOne = vi.spyOn(Order, "findOne");
    const id = "64c000000000000000000001";
    const patch = await request(app).patch(`/api/orders/${id}`).set("Authorization", auth()).send({ status: "delivered" });
    const put = await request(app).put(`/api/orders/${id}`).set("Authorization", auth()).send({ status: "delivered" });
    expect(patch.status).toBe(404);
    expect(put.status).toBe(404);
    expect(find).not.toHaveBeenCalled();
    expect(findOne).not.toHaveBeenCalled();
  });
  it("rejects checkout without both a fresh preview fingerprint and explicit confirmation", async () => {
    const find = vi.spyOn(Order, "find");
    const response = await request(app).post("/api/orders").set("Authorization", auth()).set("Idempotency-Key", "checkout_0002").send({ deliveryAddress: "Here", paymentMethod: "cod" });
    expect(response.status).toBe(400);
    expect(response.body.error).toMatch(/explicit confirmation/i);
    expect(find).not.toHaveBeenCalled();
  });
  it("does not expose another user's order when the order ID is changed", async () => {
    expect((await request(app).post("/api/orders").set("Authorization", auth()).send({ deliveryAddress: "Here", paymentMethod: "card" })).status).toBe(400);
    const find = vi.spyOn(Order, "findOne").mockReturnValue(query(null));
    const otherUsersOrderId = "64c000000000000000000001";
    const response = await request(app).get(`/api/orders/${otherUsersOrderId}`).set("Authorization", auth());
    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: "Order not found" });
    expect(find).toHaveBeenCalledWith({ _id: otherUsersOrderId, userId });
  });
  it("creates multi-restaurant orders and replays a duplicate idempotency key", async () => {
    const orders = [{ _id: "o1", restaurantId: "R001" }, { _id: "o2", restaurantId: "R002" }];
    vi.spyOn(Order, "find").mockReturnValue(query([])); vi.spyOn(Cart, "findOne").mockResolvedValue({ items: [{ dishId: "D0001", quantity: 1 }] }); createOrdersForCart.mockResolvedValue(orders);
    const response = await request(app).post("/api/orders").set("Authorization", auth()).set("Idempotency-Key", "checkout_0001").set("X-Checkout-Preview", "a".repeat(64)).set("X-Checkout-Confirmed", "true").send({ deliveryAddress: "Here", paymentMethod: "cod" });
    expect(response.status).toBe(201); expect(response.body.orders).toHaveLength(2);
    expect(createOrdersForCart).toHaveBeenCalledWith(expect.objectContaining({ userId, checkoutKey: "checkout_0001", checkout: { deliveryAddress: "Here", paymentMethod: "cod" } }));
    vi.spyOn(Order, "find").mockReturnValue(query(orders));
    const replay = await request(app).post("/api/orders").set("Authorization", auth()).set("Idempotency-Key", "checkout_0001").set("X-Checkout-Preview", "a".repeat(64)).set("X-Checkout-Confirmed", "true").send({ deliveryAddress: "Here", paymentMethod: "cod" });
    expect(replay.status).toBe(200); expect(replay.body.replayed).toBe(true); expect(createOrdersForCart).toHaveBeenCalledTimes(1);
  });
  it("preserves the cart if checkout fails", async () => {
    vi.spyOn(Order, "find").mockReturnValue(query([])); vi.spyOn(Cart, "findOne").mockResolvedValue({ items: [{ dishId: "D0001", quantity: 1 }] });
    createOrdersForCart.mockRejectedValue(Object.assign(new Error("Dish unavailable"), { status: 409 }));
    const response = await request(app).post("/api/orders").set("Authorization", auth()).set("X-Checkout-Preview", "a".repeat(64)).set("X-Checkout-Confirmed", "true").send({ deliveryAddress: "Here", paymentMethod: "cod" });
    expect(response.status).toBe(409); expect(Cart.findOne).toHaveBeenCalledWith({ userId });
  });
  it("hydrates current prices and groups items by restaurant", async () => {
    const { hydrateCart } = await import("../src/services/commerce.js");
    vi.spyOn(Dish, "find").mockReturnValue(query([{ ...dish, price: 125 }])); vi.spyOn(Restaurant, "find").mockReturnValue(query([restaurant]));
    const result = await hydrateCart({ items: [{ dishId: "D0001", quantity: 2 }] });
    expect(result.total).toBe(250); expect(result.groups).toHaveLength(1); expect(result.items[0].dish.price).toBe(125);
  });
  it("snapshots current prices into separate orders and clears only within the transaction", async () => {
    const cart = { items: [{ dishId: "D0001", quantity: 2 }, { dishId: "D0002", quantity: 1 }], save: vi.fn().mockResolvedValue(undefined) };
    const session = { withTransaction: vi.fn(async (callback) => callback()), endSession: vi.fn() };
    vi.spyOn(mongoose, "startSession").mockResolvedValue(session);
    vi.spyOn(Cart, "findOne").mockReturnValue(query(cart));
    vi.spyOn(User, "findById").mockReturnValue(query({ supportedDiet: "veg", allergens: [], defaultBudget: 0 }));
    vi.spyOn(Dish, "find").mockReturnValue({ session: vi.fn().mockReturnThis(), lean: vi.fn().mockResolvedValue([{ ...dish, price: 125 }, { id: "D0002", restaurant_id: "R002", name: "Idli", veg_type: "veg", jain_friendly: true, allergens: [], spice_level: 1, prep_minutes: 8, price: 50 }]) });
    vi.spyOn(Restaurant, "find").mockReturnValue({ session: vi.fn().mockReturnThis(), lean: vi.fn().mockResolvedValue([restaurant, { id: "R002", name: "Tiffin", is_open: true }]) });
    vi.spyOn(Order, "insertMany").mockImplementation(async (rows) => rows);
    const checkout = { deliveryAddress: "Here", paymentMethod: "cod" };
    vi.spyOn(Cart, "findOne").mockReturnValue(query(cart));
    const preview = await previewOrderForCart({ userId, checkout });
    const result = await createOrdersForCartActual({ userId, cart, checkout, checkoutKey: "key_123456", expectedPreviewFingerprint: preview.fingerprint });
    expect(result).toHaveLength(2); expect(result.map((order) => order.total)).toEqual([250, 50]);
    expect(result[0].items[0]).toMatchObject({ dishId: "D0001", dishName: "Dosa", unitPrice: 125, subtotal: 250 });
    expect(cart.save).toHaveBeenCalledWith({ session }); expect(session.endSession).toHaveBeenCalled();
  });
  it("leaves cart untouched when checkout finds an unavailable dish", async () => {
    const cart = { items: [{ dishId: "D0001", quantity: 1 }], save: vi.fn() };
    const session = { withTransaction: vi.fn(async (callback) => callback()), endSession: vi.fn() };
    vi.spyOn(mongoose, "startSession").mockResolvedValue(session);
    vi.spyOn(Cart, "findOne").mockReturnValue(query(cart));
    vi.spyOn(User, "findById").mockReturnValue(query({ supportedDiet: "veg", allergens: [], defaultBudget: 0 }));
    vi.spyOn(Dish, "find").mockReturnValue({ session: vi.fn().mockReturnThis(), lean: vi.fn().mockResolvedValue([]) });
    vi.spyOn(Restaurant, "find").mockReturnValue({ session: vi.fn().mockReturnThis(), lean: vi.fn().mockResolvedValue([]) });
    const insert = vi.spyOn(Order, "insertMany");
    await expect(createOrdersForCartActual({ userId, cart, checkout: { deliveryAddress: "Here", paymentMethod: "cod" }, checkoutKey: "key_123456", expectedPreviewFingerprint: "a".repeat(64) })).rejects.toMatchObject({ status: 409 });
    expect(cart.save).not.toHaveBeenCalled(); expect(insert).not.toHaveBeenCalled();
  });
});
