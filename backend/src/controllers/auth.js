import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { randomBytes } from "node:crypto";
import User from "../models/user.js";
import { validateLogin, validateRegistration } from "../utils/requestValidation.js";
import { cookieNames, getAuthCookieOptions, getCsrfCookieOptions } from "../config/security.js";
import { getCsrfCookieToken, hasCookie, validateCookieCsrf } from "../middleware/authenticate.js";

export function toSafeUser(user) {
  return {
    id: String(user._id),
    role: user.role ?? "customer",
    name: user.name,
    email: user.email,
    phone: user.phone ?? "",
    address: user.address ?? "",
    city: user.city ?? "",
    supportedDiet: user.supportedDiet,
    allergens: user.allergens ?? [],
    defaultBudget: user.defaultBudget,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export async function register(request, response, next) {
  console.info("Registration request received", {
    bodyFields: Object.keys(request.body ?? {}),
  });
  const validation = validateRegistration(request.body);
  if (!validation.valid) {
    console.warn("Registration request rejected by validation");
    return response.status(400).json({ error: "Invalid registration details" });
  }

  try {
    const { password, ...userDetails } = validation.value;
    const existingUser = await User.findOne({ email: userDetails.email });
    if (existingUser) {
      return response.status(409).json({ error: "Email is already registered" });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const user = new User({ ...userDetails, passwordHash });
    await user.save();
    return response.status(201).json({ user: toSafeUser(user) });
  } catch (error) {
    if (error?.code === 11000) {
      return response.status(409).json({ error: "Email is already registered" });
    }
    console.error("Registration operation failed", {
      errorName: error?.name ?? "Error",
    });
    return next(error);
  }
}

export async function login(request, response, next) {
  const validation = validateLogin(request.body);
  if (!validation.valid) {
    return response.status(400).json({ error: "Invalid login details" });
  }

  try {
    const user = await User.findOne({ email: validation.value.email }).select(
      "+passwordHash",
    );
    if (
      !user ||
      !(await bcrypt.compare(validation.value.password, user.passwordHash))
    ) {
      return response.status(401).json({ error: "Invalid email or password" });
    }

    const secret = process.env.JWT_SECRET;
    if (!secret) {
      return next(new Error("JWT_SECRET is not configured"));
    }
    const token = jwt.sign({}, secret, {
      subject: String(user._id),
      expiresIn: "7d",
    });
    const csrfToken = randomBytes(32).toString("base64url");
    response.cookie(cookieNames.auth, token, getAuthCookieOptions());
    response.cookie(cookieNames.csrf, csrfToken, getCsrfCookieOptions());
    const result = { csrfToken, user: toSafeUser(user) };
    if (request.get("X-Twiggy-Auth-Transport") !== "cookie") result.token = token;
    return response.status(200).json(result);
  } catch (error) {
    return next(error);
  }
}

export function logout(request, response) {
  if (hasCookie(request, cookieNames.auth)) {
    const csrfError = validateCookieCsrf(request);
    if (csrfError) return response.status(403).json({ error: csrfError });
  }
  response.clearCookie(cookieNames.auth, getAuthCookieOptions({ clear: true }));
  response.clearCookie(cookieNames.csrf, getCsrfCookieOptions({ clear: true }));
  return response.status(200).json({ message: "Signed out" });
}

export async function getCurrentUser(request, response, next) {
  try {
    const user = await User.findById(request.userId);
    if (!user) {
      return response.status(404).json({ error: "User not found" });
    }
    return response.status(200).json({ user: toSafeUser(user), csrfToken: getCsrfCookieToken(request) });
  } catch (error) {
    return next(error);
  }
}
