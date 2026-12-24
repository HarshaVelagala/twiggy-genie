import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Dish from "../models/dish.js";
import Restaurant from "../models/restaurant.js";

const projectRoot = fileURLToPath(new URL("../../../", import.meta.url));
const defaultDatasetDirectory = path.join(projectRoot, "dataset");

async function readRecords(datasetDirectory, fileName) {
  const filePath = path.join(datasetDirectory, fileName);
  let contents;

  try {
    contents = await readFile(filePath, "utf8");
  } catch (error) {
    throw new Error(`Unable to read dataset file: ${fileName}`, {
      cause: error,
    });
  }

  let records;
  try {
    records = JSON.parse(contents);
  } catch (error) {
    throw new Error(`Invalid JSON in dataset file: ${fileName}`, {
      cause: error,
    });
  }

  if (!Array.isArray(records)) {
    throw new Error(`Expected an array in dataset file: ${fileName}`);
  }

  return records;
}

async function validateRecords(records, Model, collectionName) {
  const ids = new Set();

  for (const [index, record] of records.entries()) {
    if (!record || typeof record !== "object" || Array.isArray(record)) {
      throw new Error(
        `Invalid ${collectionName} record at position ${index + 1}: expected an object`,
      );
    }

    if (typeof record.id !== "string" || record.id.length === 0) {
      throw new Error(
        `Invalid ${collectionName} record at position ${index + 1}: expected a non-empty string id`,
      );
    }

    if (ids.has(record.id)) {
      throw new Error(`Duplicate ${collectionName} id in dataset: ${record.id}`);
    }
    ids.add(record.id);

    try {
      await new Model(record).validate();
    } catch (validationError) {
      throw new Error(
        `Invalid ${collectionName} record ${record.id}: ${validationError.message}`,
      );
    }
  }
}

function toUpsertOperations(records) {
  return records.map((record) => ({
    updateOne: {
      filter: { id: record.id },
      update: { $set: record },
      upsert: true,
    },
  }));
}

async function importRecords(Model, records) {
  if (records.length === 0) {
    return { processed: 0, inserted: 0, modified: 0, matched: 0 };
  }

  await Model.createIndexes();
  const result = await Model.bulkWrite(toUpsertOperations(records), {
    ordered: false,
  });

  return {
    processed: records.length,
    inserted: result.upsertedCount,
    modified: result.modifiedCount,
    matched: result.matchedCount,
  };
}

export async function seedDataset({
  datasetDirectory = defaultDatasetDirectory,
  restaurantModel = Restaurant,
  dishModel = Dish,
} = {}) {
  const [restaurants, dishes] = await Promise.all([
    readRecords(datasetDirectory, "restaurants.json"),
    readRecords(datasetDirectory, "dishes.json"),
  ]);

  await Promise.all([
    validateRecords(restaurants, restaurantModel, "restaurant"),
    validateRecords(dishes, dishModel, "dish"),
  ]);

  const importedRestaurants = await importRecords(restaurantModel, restaurants);
  const importedDishes = await importRecords(dishModel, dishes);

  return {
    restaurants: importedRestaurants,
    dishes: importedDishes,
  };
}
