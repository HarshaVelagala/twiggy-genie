import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import jwt from "jsonwebtoken";
import request from "supertest";
import app from "../src/app.js";
import User from "../src/models/user.js";
import Restaurant from "../src/models/restaurant.js";
import Dish from "../src/models/dish.js";
import Order from "../src/models/order.js";
import { cookieNames } from "../src/config/security.js";

const secret = "admin-api-test-secret";
const adminId = "64c000000000000000000011";
const customerId = "64c000000000000000000012";
const token = (id) => jwt.sign({}, secret, { subject: id });
const auth = (id = adminId) => `Bearer ${token(id)}`;
beforeEach(() => vi.stubEnv("JWT_SECRET", secret));
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });
function roleLookup(role) { return vi.spyOn(User, "findById").mockReturnValue({ select: vi.fn().mockResolvedValue(role ? { role } : null) }); }

describe("admin authorization", () => {
  it("rejects anonymous access and customer access to admin endpoints", async () => {
    const lookup = roleLookup("customer");
    const anonymous = await request(app).get("/api/admin/dashboard");
    const customer = await request(app).get("/api/admin/dashboard").set("Authorization", auth(customerId));
    expect(anonymous.status).toBe(401);
    expect(customer.status).toBe(403);
    expect(lookup).toHaveBeenCalledWith(customerId);
  });
  it("allows an admin through the database-backed role check", async () => {
    roleLookup("admin");
    const find = vi.spyOn(Restaurant, "find").mockReturnValue({ sort: vi.fn().mockReturnThis(), skip: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(), lean: vi.fn().mockResolvedValue([]) });
    vi.spyOn(Restaurant, "countDocuments").mockResolvedValue(0);
    const response = await request(app).get("/api/admin/restaurants").set("Authorization", auth());
    expect(response.status).toBe(200);
    expect(find).toHaveBeenCalled();
  });
  it("preserves administrator access through the cookie auth path", async () => {
    roleLookup("admin");
    vi.spyOn(Restaurant, "find").mockReturnValue({ sort: vi.fn().mockReturnThis(), skip: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(), lean: vi.fn().mockResolvedValue([]) });
    vi.spyOn(Restaurant, "countDocuments").mockResolvedValue(0);
    const response = await request(app).get("/api/admin/restaurants")
      .set("Cookie", `${cookieNames.auth}=${token(adminId)}`);
    expect(response.status).toBe(200);
    expect(User.findById).toHaveBeenCalledWith(adminId);
  });
  it("does not accept role escalation through registration or profile updates", async () => {
    const registration = await request(app).post("/api/auth/register").send({ name: "User", email: "user@example.com", password: "password-123", role: "admin" });
    roleLookup("customer");
    const profile = await request(app).put("/api/users/profile").set("Authorization", auth(customerId)).send({ role: "admin" });
    expect(registration.status).toBe(400);
    expect(profile.status).toBe(400);
  });
  it("prevents customers from changing an order through the admin status endpoint", async () => {
    roleLookup("customer");
    const findOrder = vi.spyOn(Order, "findById");
    const response = await request(app).patch("/api/admin/orders/64c000000000000000000001/status").set("Authorization", auth(customerId)).send({ status: "confirmed" });
    expect(response.status).toBe(403);
    expect(findOrder).not.toHaveBeenCalled();
  });
});

describe("admin management APIs", () => {
  beforeEach(() => roleLookup("admin"));
  it("rejects invalid restaurant and dish input and rejects dishes referencing missing restaurants", async () => {
    const createRestaurant = vi.spyOn(Restaurant, "create");
    const createDish = vi.spyOn(Dish, "create");
    const invalidRestaurant = await request(app).post("/api/admin/restaurants").set("Authorization", auth()).send({ id: "R001", name: "", city: "X" });
    const invalidDish = await request(app).post("/api/admin/dishes").set("Authorization", auth()).send({ id: "D0001", restaurant_id: "R001", name: "Food", veg_type: "vegan", jain_friendly: true, spice_level: 3, allergens: [], price: -1, prep_minutes: 10, rating: 4 });
    expect(invalidRestaurant.status).toBe(400);
    expect(invalidDish.status).toBe(400);
    expect(createRestaurant).not.toHaveBeenCalled();
    expect(createDish).not.toHaveBeenCalled();
    vi.spyOn(Restaurant, "exists").mockResolvedValue(null);
    const missingRestaurant = await request(app).post("/api/admin/dishes").set("Authorization", auth()).send({ id: "D0001", restaurant_id: "R001", name: "Food", veg_type: "veg", jain_friendly: true, spice_level: 3, allergens: [], price: 10, prep_minutes: 10, rating: 4 });
    expect(missingRestaurant.status).toBe(400);
    expect(createDish).not.toHaveBeenCalled();
  });
  it("allows admins to transition an order status and records who changed it", async () => {
    const order = { _id: "64c000000000000000000001", status: "placed" };
    const updated = { ...order, status: "confirmed", statusHistory: [{ status: "confirmed", changedBy: adminId }] };
    vi.spyOn(Order, "findById").mockResolvedValue(order);
    const update = vi.spyOn(Order, "findOneAndUpdate").mockResolvedValue(updated);
    const response = await request(app).patch("/api/admin/orders/64c000000000000000000001/status").set("Authorization", auth()).send({ status: "confirmed" });
    expect(response.status).toBe(200);
    expect(response.body.order.status).toBe("confirmed");
    expect(update).toHaveBeenCalledWith(
      { _id: order._id, status: "placed" },
      { $set: { status: "confirmed" }, $push: { statusHistory: expect.objectContaining({ status: "confirmed", changedBy: adminId }) } },
      { new: true, runValidators: true },
    );
  });
  it("rejects a concurrent order status update", async () => {
    vi.spyOn(Order, "findById").mockResolvedValue({ _id: "64c000000000000000000001", status: "placed" });
    vi.spyOn(Order, "findOneAndUpdate").mockResolvedValue(null);
    const response = await request(app).patch("/api/admin/orders/64c000000000000000000001/status").set("Authorization", auth()).send({ status: "confirmed" });
    expect(response.status).toBe(409);
  });
  it("rejects invalid order transitions", async () => {
    const order = { status: "placed", statusHistory: [], save: vi.fn() };
    vi.spyOn(Order, "findById").mockResolvedValue(order);
    const response = await request(app).patch("/api/admin/orders/64c000000000000000000001/status").set("Authorization", auth()).send({ status: "delivered" });
    expect(response.status).toBe(409);
    expect(order.save).not.toHaveBeenCalled();
  });
});
