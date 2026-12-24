import "dotenv/config";
import mongoose from "mongoose";
import { connectToDatabase } from "../src/config/database.js";
import { seedDataset } from "../src/services/datasetSeeder.js";

try {
  if (process.env.SEED_ALLOW_UPSERT !== "true") {
    throw new Error("Dataset seed writes are disabled. Set SEED_ALLOW_UPSERT=true only for an intentional catalog upsert.");
  }
  await connectToDatabase();
  const result = await seedDataset();

  console.info(
    `Restaurants: processed ${result.restaurants.processed}, inserted ${result.restaurants.inserted}, updated ${result.restaurants.modified}`,
  );
  console.info(
    `Dishes: processed ${result.dishes.processed}, inserted ${result.dishes.inserted}, updated ${result.dishes.modified}`,
  );
} catch (error) {
  console.error(`Dataset seeding failed: ${error.message}`);
  if (error.cause) {
    console.error(`MongoDB connection error: ${error.cause.name}`);
  }
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
