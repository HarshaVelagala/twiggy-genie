function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function validateRecommendationBody(body) {
  if (
    !isRecord(body) ||
    Object.keys(body).length !== 1 ||
    Object.keys(body)[0] !== "message" ||
    typeof body.message !== "string" ||
    body.message.trim().length === 0 ||
    body.message.trim().length > 2000
  ) {
    return { error: "Provide a message between 1 and 2000 characters." };
  }
  return { value: { message: body.message.trim() } };
}
