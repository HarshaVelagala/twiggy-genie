import User from "../models/user.js";
import { toSafeUser } from "./auth.js";
import { validateProfileUpdate } from "../utils/requestValidation.js";

export async function getProfile(request, response, next) {
  try {
    const user = await User.findById(request.userId);
    if (!user) {
      return response.status(404).json({ error: "User not found" });
    }
    return response.status(200).json({ user: toSafeUser(user) });
  } catch (error) {
    return next(error);
  }
}

export async function updateProfile(request, response, next) {
  const validation = validateProfileUpdate(request.body);
  if (!validation.valid) {
    return response.status(400).json({ error: "Invalid profile details" });
  }

  try {
    const user = await User.findById(request.userId);
    if (!user) {
      return response.status(404).json({ error: "User not found" });
    }
    Object.assign(user, validation.value);
    await user.save();
    return response.status(200).json({ user: toSafeUser(user) });
  } catch (error) {
    return next(error);
  }
}
