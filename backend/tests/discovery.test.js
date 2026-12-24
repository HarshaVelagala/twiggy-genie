import { afterEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import app from "../src/app.js";
import Dish from "../src/models/dish.js";
import Restaurant from "../src/models/restaurant.js";

const restaurant = {
  id: "R001",
  name: "Chaat Hub 1",
  city: "Bengaluru",
  cuisine: "South Indian",
  description: "South Indian favourites in Bengaluru, cooked fresh.",
  lat: 13.04221,
  lng: 77.61355,
  rating: 4.7,
  open_hours: "10:00-23:00",
  is_open: true,
  price_band: 2,
};

const dish = {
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
};

function makeQuery(value) {
  return {
    sort: vi.fn().mockReturnThis(),
    skip: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    lean: vi.fn().mockResolvedValue(value),
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("restaurant discovery APIs", () => {
  it("lists restaurants with search, city, cuisine, sorting, and pagination", async () => {
    const query = makeQuery([restaurant]);
    vi.spyOn(Restaurant, "find").mockReturnValue(query);
    vi.spyOn(Restaurant, "countDocuments").mockResolvedValue(1);

    const response = await request(app).get(
      "/api/restaurants?search=Chaat&city=Bengaluru&cuisine=South%20Indian&minRating=4&sortBy=name&order=asc&page=2&limit=5",
    );

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      data: [expect.objectContaining({ id: "R001", name: "Chaat Hub 1" })],
      pagination: { page: 2, limit: 5, total: 1, totalPages: 1 },
    });
    const filter = Restaurant.find.mock.calls[0][0];
    expect(filter.name).toBeInstanceOf(RegExp);
    expect(String(filter.city)).toBe("/^Bengaluru$/i");
    expect(String(filter.cuisine)).toBe("/^South Indian$/i");
    expect(filter.rating).toEqual({ $gte: 4 });
    expect(query.sort).toHaveBeenCalledWith({ name: 1, id: 1 });
    expect(query.skip).toHaveBeenCalledWith(5);
    expect(query.limit).toHaveBeenCalledWith(5);
  });

  it("returns all restaurant details by dataset ID", async () => {
    vi.spyOn(Restaurant, "findOne").mockReturnValue(makeQuery(restaurant));

    const response = await request(app).get("/api/restaurants/R001");

    expect(response.status).toBe(200);
    expect(response.body.restaurant).toEqual(restaurant);
    expect(Restaurant.findOne).toHaveBeenCalledWith({ id: "R001" });
  });

  it("retrieves a restaurant menu with dietary, price, allergen, and page filters", async () => {
    const restaurantQuery = makeQuery(restaurant);
    const dishQuery = makeQuery([dish]);
    vi.spyOn(Restaurant, "findOne").mockReturnValue(restaurantQuery);
    vi.spyOn(Dish, "find").mockReturnValue(dishQuery);
    vi.spyOn(Dish, "countDocuments").mockResolvedValue(1);

    const response = await request(app).get(
      "/api/restaurants/R001/menu?vegetarian=true&maxPrice=400&allergens=peanut&page=2&limit=5",
    );

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      restaurantId: "R001",
      data: [expect.objectContaining({ id: "D0001" })],
      pagination: { page: 2, limit: 5, total: 1, totalPages: 1 },
    });
    expect(Dish.find).toHaveBeenCalledWith({
      restaurant_id: "R001",
      veg_type: "veg",
      price: { $lte: 400 },
      allergens: { $type: "array", $nin: ["peanut"] },
    });
  });

  it("returns an empty page with pagination metadata when no restaurants match", async () => {
    vi.spyOn(Restaurant, "find").mockReturnValue(makeQuery([]));
    vi.spyOn(Restaurant, "countDocuments").mockResolvedValue(0);

    const response = await request(app).get("/api/restaurants?city=Unknown");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      data: [],
      pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
    });
  });
});

describe("dish discovery APIs", () => {
  it("searches dishes by name and filters by price range with pagination", async () => {
    const query = makeQuery([dish]);
    vi.spyOn(Dish, "find").mockReturnValue(query);
    vi.spyOn(Dish, "countDocuments").mockResolvedValue(1);

    const response = await request(app).get(
      "/api/dishes?search=Mysore&minPrice=200&maxPrice=400&page=2&limit=5&sortBy=price&order=asc",
    );

    expect(response.status).toBe(200);
    expect(response.body.pagination).toEqual({
      page: 2,
      limit: 5,
      total: 1,
      totalPages: 1,
    });
    const filter = Dish.find.mock.calls[0][0];
    expect(filter.name).toBeInstanceOf(RegExp);
    expect(filter.price).toEqual({ $gte: 200, $lte: 400 });
    expect(query.sort).toHaveBeenCalledWith({ price: 1, id: 1 });
    expect(query.skip).toHaveBeenCalledWith(5);
  });

  it("maps non-vegetarian filtering to dataset veg_type values", async () => {
    vi.spyOn(Dish, "find").mockReturnValue(makeQuery([]));
    vi.spyOn(Dish, "countDocuments").mockResolvedValue(0);

    const response = await request(app).get("/api/dishes?vegetarian=false");

    expect(response.status).toBe(200);
    expect(Dish.find).toHaveBeenCalledWith({
      veg_type: { $in: ["egg", "nonveg"] },
    });
  });

  it("returns a dish by dataset ID", async () => {
    vi.spyOn(Dish, "findOne").mockReturnValue(makeQuery(dish));

    const response = await request(app).get("/api/dishes/D0001");

    expect(response.status).toBe(200);
    expect(response.body.dish).toEqual(dish);
    expect(Dish.findOne).toHaveBeenCalledWith({ id: "D0001" });
  });

  it("returns an empty dish page with pagination metadata", async () => {
    vi.spyOn(Dish, "find").mockReturnValue(makeQuery([]));
    vi.spyOn(Dish, "countDocuments").mockResolvedValue(0);

    const response = await request(app).get("/api/dishes?search=not-a-dish");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      data: [],
      pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
    });
  });

  it("rejects malformed IDs, unsupported categories, and unsupported vegan filtering", async () => {
    const invalidRestaurant = await request(app).get("/api/restaurants/not-an-id");
    const invalidDish = await request(app).get("/api/dishes/D1");
    const category = await request(app).get("/api/dishes?category=snack");
    const vegan = await request(app).get("/api/dishes?vegan=true");

    expect(invalidRestaurant.status).toBe(400);
    expect(invalidDish.status).toBe(400);
    expect(category.status).toBe(400);
    expect(category.body.error).toContain("no category field");
    expect(vegan.status).toBe(400);
    expect(vegan.body.error).toContain("does not identify vegan dishes");
  });

  it("rejects invalid pagination and unknown allergen filters", async () => {
    const badPage = await request(app).get("/api/dishes?page=0");
    const unknownAllergen = await request(app).get(
      "/api/dishes?allergens=unlisted-allergen",
    );

    expect(badPage.status).toBe(400);
    expect(unknownAllergen.status).toBe(400);
  });
});
