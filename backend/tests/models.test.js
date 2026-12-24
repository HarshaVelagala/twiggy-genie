import { describe, expect, it } from "vitest";
import Dish from "../src/models/dish.js";
import Restaurant from "../src/models/restaurant.js";
import User from "../src/models/user.js";

describe("dataset models", () => {
  it("validates a restaurant using the dataset field types", () => {
    const restaurant = new Restaurant({
      id: "R001",
      name: "Chaat Hub",
      city: "Bengaluru",
      cuisine: "South Indian",
      description: "Fresh food",
      lat: 13.04,
      lng: 77.61,
      rating: 4.7,
      open_hours: "10:00-23:00",
      is_open: true,
      price_band: 2,
    });

    return expect(restaurant.validate()).resolves.toBeUndefined();
  });

  it("validates a dish and keeps its source IDs", () => {
    const dish = new Dish({
      id: "D0001",
      restaurant_id: "R001",
      name: "Mysore Masala Dosa",
      veg_type: "veg",
      jain_friendly: false,
      spice_level: 4,
      allergens: [],
      price: 343,
      prep_minutes: 10,
      rating: 4.1,
    });

    expect(dish.id).toBe("D0001");
    expect(dish.restaurant_id).toBe("R001");
    return expect(dish.validate()).resolves.toBeUndefined();
  });
});

describe("user model", () => {
  it("accepts supported diets and does not select password hashes by default", async () => {
    const user = new User({
      name: "Test User",
      email: "test@example.com",
      passwordHash: "hashed-password",
      address: "1 Test Street",
      supportedDiet: "eggetarian",
      allergens: ["peanut"],
      defaultBudget: 500,
      city: "Bengaluru",
    });

    await expect(user.validate()).resolves.toBeUndefined();
    expect(User.schema.path("passwordHash").options.select).toBe(false);
  });

  it("rejects unsupported diets", async () => {
    const user = new User({
      name: "Test User",
      email: "test@example.com",
      passwordHash: "hashed-password",
      address: "1 Test Street",
      supportedDiet: "vegan",
      defaultBudget: 500,
      city: "Bengaluru",
    });

    await expect(user.validate()).rejects.toMatchObject({
      errors: { supportedDiet: expect.anything() },
    });
  });
});
