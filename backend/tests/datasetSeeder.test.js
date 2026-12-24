import { afterEach, describe, expect, it, vi } from "vitest";
import Dish from "../src/models/dish.js";
import Restaurant from "../src/models/restaurant.js";
import { seedDataset } from "../src/services/datasetSeeder.js";

describe("seedDataset", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("upserts all dataset records while preserving their IDs", async () => {
    const restaurantBulkWrite = vi
      .spyOn(Restaurant, "bulkWrite")
      .mockResolvedValue({
        upsertedCount: 120,
        modifiedCount: 0,
        matchedCount: 0,
      });
    const dishBulkWrite = vi.spyOn(Dish, "bulkWrite").mockResolvedValue({
      upsertedCount: 3000,
      modifiedCount: 0,
      matchedCount: 0,
    });
    vi.spyOn(Restaurant, "createIndexes").mockResolvedValue([]);
    vi.spyOn(Dish, "createIndexes").mockResolvedValue([]);

    const result = await seedDataset();

    expect(result.restaurants).toEqual({
      processed: 120,
      inserted: 120,
      modified: 0,
      matched: 0,
    });
    expect(result.dishes).toEqual({
      processed: 3000,
      inserted: 3000,
      modified: 0,
      matched: 0,
    });

    const restaurantOperations = restaurantBulkWrite.mock.calls[0][0];
    const dishOperations = dishBulkWrite.mock.calls[0][0];
    expect(restaurantOperations).toHaveLength(120);
    expect(restaurantOperations[0].updateOne.filter.id).toBe("R001");
    expect(restaurantOperations[0].updateOne.upsert).toBe(true);
    expect(dishOperations).toHaveLength(3000);
    expect(dishOperations[0].updateOne.filter.id).toBe("D0001");
    expect(dishOperations[0].updateOne.upsert).toBe(true);
  });
});
