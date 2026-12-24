import dotenv from "dotenv";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { connectToDatabase } from "../src/config/database.js";
import User from "../src/models/user.js";

dotenv.config({ path: resolve(dirname(fileURLToPath(import.meta.url)), "../.env") });
const email = process.argv[2]?.trim().toLowerCase();
const authorizedEmail = process.env.ADMIN_BOOTSTRAP_EMAIL?.trim().toLowerCase();
if (!email || !authorizedEmail || email !== authorizedEmail) {
  console.error("Set ADMIN_BOOTSTRAP_EMAIL to the existing account email and pass the same email as the command argument.");
  process.exitCode = 1;
} else {
  try {
    await connectToDatabase();
    const user = await User.findOne({ email });
    if (!user) throw new Error("No existing user found for ADMIN_BOOTSTRAP_EMAIL");
    if (user.role === "admin") throw new Error("This account is already an administrator");
    user.role = "admin";
    await user.save();
    console.info(`Administrator role granted to ${email}`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    const mongoose = await import("mongoose");
    await mongoose.default.disconnect();
  }
}
