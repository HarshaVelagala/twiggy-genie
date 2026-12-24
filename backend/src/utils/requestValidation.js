const supportedDiets = new Set(["veg", "nonveg", "jain", "eggetarian"]);

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function rejectUnknownFields(body, allowedFields) {
  return Object.keys(body).find((field) => !allowedFields.has(field));
}

function optionalString(body, field, { maxLength = 200 } = {}) {
  const value = body[field];
  if (value === undefined) {
    return { valid: true };
  }
  if (typeof value !== "string" || value.trim().length > maxLength) {
    return { valid: false, field };
  }
  return { valid: true, value: value.trim() };
}

export function validateRegistration(body) {
  const allowedFields = new Set([
    "name",
    "email",
    "password",
    "phone",
    "address",
    "city",
    "supportedDiet",
    "allergens",
    "defaultBudget",
  ]);
  if (!isRecord(body) || rejectUnknownFields(body, allowedFields)) {
    return { valid: false };
  }

  const name = optionalString(body, "name", { maxLength: 100 });
  const email = optionalString(body, "email", { maxLength: 254 });
  const password = body.password;
  if (
    !name.valid ||
    !name.value ||
    !email.valid ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value ?? "") ||
    typeof password !== "string" ||
    Buffer.byteLength(password, "utf8") < 8 ||
    Buffer.byteLength(password, "utf8") > 72
  ) {
    return { valid: false };
  }

  const optionalFields = ["phone", "address", "city"];
  const values = {};
  for (const field of optionalFields) {
    const result = optionalString(body, field);
    if (!result.valid) {
      return { valid: false };
    }
    if (result.value !== undefined) {
      values[field] = result.value;
    }
  }

  if (
    body.supportedDiet !== undefined &&
    !supportedDiets.has(body.supportedDiet)
  ) {
    return { valid: false };
  }
  if (
    body.allergens !== undefined &&
    (!Array.isArray(body.allergens) ||
      body.allergens.some(
        (allergen) =>
          typeof allergen !== "string" ||
          !allergen.trim() ||
          allergen.trim().length > 100,
      ))
  ) {
    return { valid: false };
  }
  if (
    body.defaultBudget !== undefined &&
    (typeof body.defaultBudget !== "number" ||
      !Number.isFinite(body.defaultBudget) ||
      body.defaultBudget < 0)
  ) {
    return { valid: false };
  }

  return {
    valid: true,
    value: {
      name: name.value,
      email: email.value.toLowerCase(),
      password,
      ...values,
      ...(body.supportedDiet === undefined
        ? {}
        : { supportedDiet: body.supportedDiet }),
      ...(body.allergens === undefined
        ? {}
        : { allergens: body.allergens.map((allergen) => allergen.trim()) }),
      ...(body.defaultBudget === undefined
        ? {}
        : { defaultBudget: body.defaultBudget }),
    },
  };
}

export function validateLogin(body) {
  if (!isRecord(body) || rejectUnknownFields(body, new Set(["email", "password"]))) {
    return { valid: false };
  }
  const email = optionalString(body, "email", { maxLength: 254 });
  if (
    !email.valid ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value ?? "") ||
    typeof body.password !== "string" ||
    !body.password
  ) {
    return { valid: false };
  }
  return {
    valid: true,
    value: { email: email.value.toLowerCase(), password: body.password },
  };
}

export function validateProfileUpdate(body) {
  const allowedFields = new Set([
    "name",
    "phone",
    "address",
    "city",
    "supportedDiet",
    "allergens",
    "defaultBudget",
  ]);
  if (
    !isRecord(body) ||
    Object.keys(body).length === 0 ||
    rejectUnknownFields(body, allowedFields)
  ) {
    return { valid: false };
  }

  const value = {};
  for (const field of ["name", "phone", "address", "city"]) {
    if (body[field] === undefined) {
      continue;
    }
    const result = optionalString(body, field, {
      maxLength: field === "name" ? 100 : 200,
    });
    if (!result.valid || (field === "name" && !result.value)) {
      return { valid: false };
    }
    value[field] = result.value;
  }
  if (
    body.supportedDiet !== undefined &&
    !supportedDiets.has(body.supportedDiet)
  ) {
    return { valid: false };
  }
  if (body.supportedDiet !== undefined) {
    value.supportedDiet = body.supportedDiet;
  }
  if (
    body.allergens !== undefined &&
    (!Array.isArray(body.allergens) ||
      body.allergens.some(
        (allergen) =>
          typeof allergen !== "string" ||
          !allergen.trim() ||
          allergen.trim().length > 100,
      ))
  ) {
    return { valid: false };
  }
  if (body.allergens !== undefined) {
    value.allergens = body.allergens.map((allergen) => allergen.trim());
  }
  if (
    body.defaultBudget !== undefined &&
    (typeof body.defaultBudget !== "number" ||
      !Number.isFinite(body.defaultBudget) ||
      body.defaultBudget < 0)
  ) {
    return { valid: false };
  }
  if (body.defaultBudget !== undefined) {
    value.defaultBudget = body.defaultBudget;
  }
  return { valid: true, value };
}
