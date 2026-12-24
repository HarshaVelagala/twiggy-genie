import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import jwt from "jsonwebtoken";
import request from "supertest";
import app from "../src/app.js";
import Cart from "../src/models/cart.js";
import Dish from "../src/models/dish.js";
import Restaurant from "../src/models/restaurant.js";
import User from "../src/models/user.js";
import * as commerce from "../src/services/commerce.js";

const userId = "64c000000000000000000099";
const token = () => jwt.sign({}, process.env.JWT_SECRET, { subject: userId });
const baseUser = { supportedDiet: "veg", allergens: ["peanut"], defaultBudget: 300 };
const baseCart = { items: [{ dishId: "D0001", quantity: 2 }] };
const baseDish = { id: "D0001", restaurant_id: "R001", name: "Plain dosa", veg_type: "veg", jain_friendly: true, allergens: [], spice_level: 1, price: 100, prep_minutes: 15 };
const baseRestaurant = { id: "R001", name: "Cafe", is_open: true };
const lean = (value) => ({ lean: vi.fn().mockResolvedValue(value) });

beforeEach(() => { vi.stubEnv("JWT_SECRET", "order-preview-test-secret"); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

describe("authenticated checkout preview", () => {
  it("returns a read-only preview with line totals, fees, total and prep-only ETA", async () => {
    vi.spyOn(User, "findById").mockReturnValue(lean(baseUser));
    vi.spyOn(Cart, "findOne").mockReturnValue(lean(baseCart));
    vi.spyOn(Dish, "find").mockReturnValue(lean([baseDish]));
    vi.spyOn(Restaurant, "find").mockReturnValue(lean([baseRestaurant]));
    const createOrders = vi.spyOn(commerce, "createOrdersForCart");
    const response = await request(app).post("/api/orders/preview").set("Authorization", `Bearer ${token()}`).send({ deliveryAddress: "Home", paymentMethod: "cod" });
    expect(response.status).toBe(200);
    expect(response.body.preview).toMatchObject({ subtotal: 200, fees: 0, total: 200, availability: true, eta: { minutes: null, preparationMinutes: 15, status: "delivery_eta_unavailable" } });
    expect(response.body.preview.items[0]).toMatchObject({ dishId: "D0001", quantity: 2, available: true });
    expect(createOrders).not.toHaveBeenCalled();
  });

  it("blocks diet, allergen, and aggregate budget traps", async () => {
    vi.spyOn(User, "findById").mockReturnValue(lean(baseUser));
    vi.spyOn(Cart, "findOne").mockReturnValue(lean(baseCart));
    vi.spyOn(Dish, "find").mockReturnValue(lean([{ ...baseDish, allergens: ["peanut"] }]));
    vi.spyOn(Restaurant, "find").mockReturnValue(lean([baseRestaurant]));
    const allergyPreview = await commerce.previewOrderForCart({ userId, checkout: { deliveryAddress: "Home", paymentMethod: "cod" } });
    expect(allergyPreview.availability).toBe(false);
    expect(allergyPreview.items[0].issues).toContain("allergen_restriction");
    const budgetPreview = await commerce.previewOrderForCart({ userId, checkout: { deliveryAddress: "Home", paymentMethod: "cod", dietaryRestrictions: { maxTotal: 150 } } });
    expect(budgetPreview.budgetExceeded).toBe(true);
    expect(budgetPreview.availability).toBe(false);
  });

  it("fails closed for unsupported vegan claims and diet requests that conflict with the saved profile", async () => {
    vi.spyOn(User, "findById").mockReturnValue(lean(baseUser));
    vi.spyOn(Cart, "findOne").mockReturnValue(lean(baseCart));
    vi.spyOn(Dish, "find").mockReturnValue(lean([baseDish]));
    vi.spyOn(Restaurant, "find").mockReturnValue(lean([baseRestaurant]));
    const vegan = await commerce.previewOrderForCart({ userId, checkout: { deliveryAddress: "Home", paymentMethod: "cod", dietaryRestrictions: { diet: "vegan" } } });
    const egg = await commerce.previewOrderForCart({ userId, checkout: { deliveryAddress: "Home", paymentMethod: "cod", dietaryRestrictions: { diet: "egg" } } });
    expect(vegan.restrictionsVerified).toBe(false);
    expect(vegan.availability).toBe(false);
    expect(egg.availability).toBe(false);
  });

  it("enforces a requested spice level again in the backend preview", async () => {
    vi.spyOn(User, "findById").mockReturnValue(lean(baseUser));
    vi.spyOn(Cart, "findOne").mockReturnValue(lean(baseCart));
    vi.spyOn(Dish, "find").mockReturnValue(lean([baseDish]));
    vi.spyOn(Restaurant, "find").mockReturnValue(lean([baseRestaurant]));
    const preview = await commerce.previewOrderForCart({ userId, checkout: { deliveryAddress: "Home", paymentMethod: "cod", dietaryRestrictions: { spicePreference: "spicy" } } });
    expect(preview.availability).toBe(false);
    expect(preview.items[0].issues).toContain("spice_restriction");
  });

  it("validates preview request fields and requires authentication", async () => {
    expect((await request(app).post("/api/orders/preview").send({ deliveryAddress: "Home", paymentMethod: "cod" })).status).toBe(401);
    const invalid = await request(app).post("/api/orders/preview").set("Authorization", `Bearer ${token()}`).send({ deliveryAddress: "Home", paymentMethod: "cod", userId });
    expect(invalid.status).toBe(400);
  });
});
