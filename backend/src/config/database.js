import mongoose from "mongoose";

let connectionPromise;

mongoose.connection.on("disconnected", () => {
  connectionPromise = undefined;
});

const authenticationCodes = new Set([18, "18", "AuthenticationFailed"]);
const dnsCodes = new Set([
  "EBADNAME",
  "EBADQUERY",
  "EBADRESP",
  "EBADFAMILY",
  "EAI_AGAIN",
  "ENODATA",
  "ENOTFOUND",
  "ENOTIMP",
  "ESERVFAIL",
  "EFORMERR",
  "ETRUNCATED",
]);
const dnsSyscalls = new Set(["getaddrinfo", "querySrv", "queryTxt"]);
const networkCodes = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "EPIPE",
]);
const tlsCodes = new Set([
  "CERT_HAS_EXPIRED",
  "DEPTH_ZERO_SELF_SIGNED_CERT",
  "ERR_TLS_CERT_ALTNAME_INVALID",
  "SELF_SIGNED_CERT_IN_CHAIN",
  "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
]);
const diagnosticCodes = new Set([
  ...authenticationCodes,
  ...dnsCodes,
  ...networkCodes,
  ...tlsCodes,
  "EREFUSED",
  "ETIMEDOUT",
]);
const tlsMessagePatterns = [
  /TLS handshake|TLS connection|secure TLS connection|SSL routines/i,
  /certificate (?:verify|verification|has expired|is invalid)|self-signed certificate|unable to verify/i,
];

function getNestedMongoErrors(error) {
  const pending = [error];
  const visited = new Set();
  const errors = [];

  while (pending.length > 0 && visited.size < 50) {
    const current = pending.pop();
    if (!current || typeof current !== "object" || visited.has(current)) {
      continue;
    }

    visited.add(current);
    errors.push(current);

    for (const key of ["cause", "reason", "originalError", "error"]) {
      if (current[key] && typeof current[key] === "object") {
        pending.push(current[key]);
      }
    }
    for (const key of ["errors", "servers"]) {
      const nested = current[key];
      if (nested instanceof Map) {
        pending.push(...nested.values());
      } else if (Array.isArray(nested)) {
        pending.push(...nested);
      } else if (nested && typeof nested === "object") {
        pending.push(...Object.values(nested));
      }
    }
  }

  return errors;
}

export function getMongoConnectionErrorCodes(error) {
  const codes = new Set();
  for (const current of getNestedMongoErrors(error)) {
    const code = current.code;
    if (
      diagnosticCodes.has(code) ||
      (typeof code === "string" &&
        /^ERR_(?:TLS|SSL|OSSL)_[A-Z0-9_]+$/.test(code))
    ) {
      codes.add(String(code));
    }
  }
  return [...codes];
}

export function classifyMongoConnectionError(error) {
  const errors = getNestedMongoErrors(error);
  const has = (predicate) => errors.some(predicate);
  const getCode = (current) => current.code;
  const getName = (current) =>
    typeof current.name === "string" ? current.name : "";
  const getMessage = (current) =>
    typeof current.message === "string" ? current.message : "";

  if (
    has((current) =>
      authenticationCodes.has(getCode(current)) ||
      current.codeName === "AuthenticationFailed"
    )
  ) {
    return "authentication";
  }
  if (
    has((current) => {
      const code = getCode(current);
      return tlsCodes.has(code) ||
        (typeof code === "string" &&
          /^(ERR_TLS_|ERR_SSL_|ERR_OSSL_)/.test(code)) ||
        /tls|ssl/i.test(getName(current)) ||
        tlsMessagePatterns.some((pattern) =>
          pattern.test(getMessage(current)),
        );
    })
  ) {
    return "TLS";
  }
  if (
    has((current) => {
      const code = getCode(current);
      const syscall = current.syscall;
      return dnsCodes.has(code) ||
        (dnsSyscalls.has(syscall) &&
          ["EREFUSED", "ETIMEDOUT"].includes(code));
    })
  ) {
    return "DNS";
  }
  if (
    has((current) =>
      getCode(current) === "ETIMEDOUT" ||
      /timeout/i.test(getName(current))
    )
  ) {
    return "timeout";
  }
  if (
    has((current) =>
      networkCodes.has(getCode(current)) ||
      /mongonetworkerror|network error/i.test(getName(current))
    )
  ) {
    return "network";
  }
  if (
    has((current) =>
      /authentication failed|authenticationfailure|bad auth|auth failed/i.test(
        getMessage(current),
      )
    )
  ) {
    return "authentication";
  }
  if (
    has((current) =>
      /server selection timed out|operation timed out|connection timed out/i.test(
        getMessage(current),
      )
    )
  ) {
    return "timeout";
  }

  return "unknown";
}

export async function connectToDatabase(uri = process.env.MONGODB_URI) {
  if (!uri) {
    throw new Error("MONGODB_URI is not configured");
  }

  if (mongoose.connection.readyState === 1) return mongoose.connection;
  if (connectionPromise) return connectionPromise;

  connectionPromise = mongoose.connect(uri).then(() => mongoose.connection).catch((error) => {
    connectionPromise = undefined;
    throw new Error("Unable to connect to MongoDB", { cause: error });
  });
  return connectionPromise;
}
