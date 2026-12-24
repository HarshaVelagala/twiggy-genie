import { afterEach, describe, expect, it, vi } from "vitest";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import request from "supertest";
import app from "../src/app.js";
import User from "../src/models/user.js";
import { cookieNames, getAuthCookieOptions } from "../src/config/security.js";
import Cart from "../src/models/cart.js";

const secret = "test-jwt-secret-for-auth-tests";
const userId = "64c000000000000000000001";

function makeUser(overrides = {}) {
  return {
    _id: userId,
    name: "Test User",
    email: "test@example.com",
    passwordHash: "$2b$04$example",
    phone: "",
    address: "",
    city: "",
    supportedDiet: "veg",
    allergens: [],
    defaultBudget: 0,
    createdAt: new Date("2025-01-01T00:00:00.000Z"),
    updatedAt: new Date("2025-01-01T00:00:00.000Z"),
    ...overrides,
  };
}

function bearerToken() {
  return jwt.sign({}, secret, { subject: userId, expiresIn: "1h" });
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("authentication APIs", () => {
  it("registers a user and returns no password data", async () => {
    vi.stubEnv("JWT_SECRET", secret);
    vi.spyOn(User, "findOne").mockResolvedValue(null);
    vi.spyOn(User.prototype, "save").mockImplementation(async function save() {
      this._id = userId;
      this.createdAt = new Date();
      this.updatedAt = this.createdAt;
      return this;
    });

    const response = await request(app).post("/api/auth/register").send({
      name: "Test User",
      email: "TEST@example.com",
      password: "password-123",
    });

    expect(response.status).toBe(201);
    expect(response.body.user).toMatchObject({
      id: userId,
      email: "test@example.com",
      supportedDiet: "veg",
      defaultBudget: 0,
      role: "customer",
    });
    expect(response.body).not.toHaveProperty("passwordHash");
    expect(response.body.user).not.toHaveProperty("passwordHash");
    expect(
      await bcrypt.compare(
        "password-123",
        User.prototype.save.mock.instances[0]?.passwordHash ?? "",
      ),
    ).toBe(true);
  });

  it("rejects duplicate email registration", async () => {
    vi.spyOn(User, "findOne").mockResolvedValue(makeUser());
    const save = vi.spyOn(User.prototype, "save");

    const response = await request(app).post("/api/auth/register").send({
      name: "Test User",
      email: "test@example.com",
      password: "password-123",
    });

    expect(response.status).toBe(409);
    expect(save).not.toHaveBeenCalled();
  });

  it("logs in with a valid password and returns a JWT", async () => {
    vi.stubEnv("JWT_SECRET", secret);
    const passwordHash = await bcrypt.hash("password-123", 4);
    const user = makeUser({ passwordHash });
    vi.spyOn(User, "findOne").mockReturnValue({
      select: vi.fn().mockResolvedValue(user),
    });

    const response = await request(app).post("/api/auth/login").send({
      email: "TEST@example.com",
      password: "password-123",
    });

    expect(response.status).toBe(200);
    expect(response.body.token).toEqual(expect.any(String));
    expect(response.body.csrfToken).toEqual(expect.any(String));
    expect(response.headers["set-cookie"]).toEqual(expect.arrayContaining([
      expect.stringContaining(`${cookieNames.auth}=`),
      expect.stringContaining(`${cookieNames.csrf}=`),
    ]));
    expect(response.headers["set-cookie"].find((value) => value.startsWith(`${cookieNames.auth}=`))).toMatch(/HttpOnly/i);
    expect(jwt.verify(response.body.token, secret)).toMatchObject({ sub: userId });
    expect(response.body.user).not.toHaveProperty("passwordHash");
  });

  it("supports cookie-only frontend login while retaining the default Bearer response", async () => {
    vi.stubEnv("JWT_SECRET", secret);
    const passwordHash = await bcrypt.hash("password-123", 4);
    vi.spyOn(User, "findOne").mockReturnValue({ select: vi.fn().mockResolvedValue(makeUser({ passwordHash })) });
    const response = await request(app).post("/api/auth/login")
      .set("X-Twiggy-Auth-Transport", "cookie")
      .send({ email: "test@example.com", password: "password-123" });
    expect(response.status).toBe(200);
    expect(response.body).not.toHaveProperty("token");
    expect(response.body).toHaveProperty("csrfToken");
    expect(response.headers["set-cookie"]).toEqual(expect.arrayContaining([
      expect.stringContaining("twiggy_genie_auth="),
      expect.stringContaining("twiggy_genie_csrf="),
    ]));
  });

  it("rejects an invalid password without revealing which credential failed", async () => {
    const user = makeUser({
      passwordHash: await bcrypt.hash("correct-password", 4),
    });
    vi.spyOn(User, "findOne").mockReturnValue({
      select: vi.fn().mockResolvedValue(user),
    });

    const response = await request(app).post("/api/auth/login").send({
      email: "test@example.com",
      password: "wrong-password",
    });

    expect(response.status).toBe(401);
    expect(response.body.error).toBe("Invalid email or password");
  });

  it("rejects malformed registration details", async () => {
    const response = await request(app).post("/api/auth/register").send({
      name: "",
      email: "not-an-email",
      password: "short",
    });

    expect(response.status).toBe(400);
  });
});

describe("cookie authentication", () => {
  it("sets SameSite from deployment configuration and forces Secure in production", () => {
    vi.stubEnv("AUTH_COOKIE_SAME_SITE", "strict");
    vi.stubEnv("NODE_ENV", "production");
    expect(getAuthCookieOptions()).toMatchObject({ sameSite: "strict", secure: true, httpOnly: true, maxAge: 7 * 24 * 60 * 60 * 1000 });
    vi.stubEnv("AUTH_COOKIE_SAME_SITE", "none");
    expect(getAuthCookieOptions()).toMatchObject({ sameSite: "none", secure: true });
  });

  it("authenticates a valid JWT cookie for read requests", async () => {
    vi.stubEnv("JWT_SECRET", secret);
    vi.spyOn(User, "findById").mockResolvedValue(makeUser());
    const csrf = "cookie-csrf-token";
    const response = await request(app).get("/api/auth/me")
      .set("Cookie", `${cookieNames.auth}=${bearerToken()}; ${cookieNames.csrf}=${csrf}`);
    expect(response.status).toBe(200);
    expect(response.body.user.id).toBe(userId);
    expect(response.body.csrfToken).toBe(csrf);
  });

  it("rejects cookie-authenticated writes without matching CSRF and trusted Origin", async () => {
    vi.stubEnv("JWT_SECRET", secret);
    const jwtToken = bearerToken(); const csrf = "cookie-csrf-token";
    const missing = await request(app).delete("/api/cart").set("Cookie", `${cookieNames.auth}=${jwtToken}; ${cookieNames.csrf}=${csrf}`);
    const mismatch = await request(app).delete("/api/cart").set("Origin", "http://localhost:5173").set("Cookie", `${cookieNames.auth}=${jwtToken}; ${cookieNames.csrf}=${csrf}`).set("X-CSRF-Token", "wrong-token");
    const wrongOrigin = await request(app).delete("/api/cart").set("Origin", "https://attacker.invalid").set("Cookie", `${cookieNames.auth}=${jwtToken}; ${cookieNames.csrf}=${csrf}`).set("X-CSRF-Token", csrf);
    expect(missing.status).toBe(403);
    expect(mismatch.status).toBe(403);
    expect(wrongOrigin.status).toBe(403);
  });

  it("allows a cookie-authenticated write when Origin and CSRF double-submit token match", async () => {
    vi.stubEnv("JWT_SECRET", secret);
    vi.spyOn(Cart, "findOneAndUpdate").mockResolvedValue({});
    const csrf = "valid-csrf-token";
    const response = await request(app).delete("/api/cart")
      .set("Origin", "http://localhost:5173")
      .set("Cookie", `${cookieNames.auth}=${bearerToken()}; ${cookieNames.csrf}=${csrf}`)
      .set("X-CSRF-Token", csrf);
    expect(response.status).toBe(200);
  });

  it("clears both authentication cookies at logout", async () => {
    const csrf = "logout-csrf-token";
    const response = await request(app).post("/api/auth/logout")
      .set("Origin", "http://localhost:5173")
      .set("Cookie", `${cookieNames.auth}=${bearerToken()}; ${cookieNames.csrf}=${csrf}`)
      .set("X-CSRF-Token", csrf);
    expect(response.status).toBe(200);
    const cookies = response.headers["set-cookie"];
    expect(cookies).toHaveLength(2);
    expect(cookies.find((value) => value.startsWith(`${cookieNames.auth}=`))).toMatch(/Max-Age=0|Expires=/i);
    expect(cookies.find((value) => value.startsWith(`${cookieNames.csrf}=`))).toMatch(/Max-Age=0|Expires=/i);
  });
});

describe("user profile APIs", () => {
  it("requires a JWT and rejects invalid JWTs", async () => {
    const missing = await request(app).get("/api/users/profile");
    vi.stubEnv("JWT_SECRET", secret);
    const invalid = await request(app)
      .get("/api/users/profile")
      .set("Authorization", "Bearer invalid");

    expect(missing.status).toBe(401);
    expect(invalid.status).toBe(401);
  });

  it("retrieves a profile without returning the password hash", async () => {
    vi.stubEnv("JWT_SECRET", secret);
    vi.spyOn(User, "findById").mockResolvedValue(makeUser());

    const response = await request(app)
      .get("/api/users/profile")
      .set("Authorization", `Bearer ${bearerToken()}`);

    expect(response.status).toBe(200);
    expect(response.body.user).toMatchObject({
      id: userId,
      email: "test@example.com",
    });
    expect(response.body.user).not.toHaveProperty("passwordHash");
  });

  it("updates allowed profile fields and retains immutable credentials", async () => {
    vi.stubEnv("JWT_SECRET", secret);
    const user = new User(makeUser());
    vi.spyOn(User, "findById").mockResolvedValue(user);
    vi.spyOn(User.prototype, "save").mockImplementation(async function save() {
      return this;
    });

    const response = await request(app)
      .put("/api/users/profile")
      .set("Authorization", `Bearer ${bearerToken()}`)
      .send({
        name: "Updated User",
        phone: "555-0100",
        supportedDiet: "jain",
        allergens: ["peanut"],
        defaultBudget: 750,
      });

    expect(response.status).toBe(200);
    expect(response.body.user).toMatchObject({
      name: "Updated User",
      email: "test@example.com",
      phone: "555-0100",
      supportedDiet: "jain",
      allergens: ["peanut"],
      defaultBudget: 750,
    });
    expect(user.passwordHash).toBe("$2b$04$example");
    expect(response.body.user).not.toHaveProperty("passwordHash");
  });

  it("rejects invalid profile data and attempts to change credentials", async () => {
    vi.stubEnv("JWT_SECRET", secret);
    const authorization = `Bearer ${bearerToken()}`;
    const invalid = await request(app)
      .put("/api/users/profile")
      .set("Authorization", authorization)
      .send({ defaultBudget: -1 });
    const immutable = await request(app)
      .put("/api/users/profile")
      .set("Authorization", authorization)
      .send({ email: "other@example.com" });

    expect(invalid.status).toBe(400);
    expect(immutable.status).toBe(400);
  });
});
