import { createRemoteJWKSet, jwtVerify } from "jose";

let JWKS;

function getJWKS() {
  if (JWKS) return JWKS;

  if (!process.env.CLIENT_URL) {
    throw new Error("CLIENT_URL is not configured");
  }

  const clientURL = process.env.CLIENT_URL.replace(/\/+$/, "");
  JWKS = createRemoteJWKSet(new URL(`${clientURL}/api/auth/jwks`));
  return JWKS;
}

export async function verifyToken(req, res, next) {
  const authHeader = req.headers.authorization || req.headers.Authorization;

  if (!authHeader) {
    return res.status(401).json({ message: "Authorization token is required" });
  }

  const [scheme, rawToken] = authHeader.split(" ");
  const token = scheme === "Bearer" ? rawToken?.trim() : authHeader.trim();

  if (!token) {
    return res.status(401).json({ message: "Use: Bearer <token>" });
  }

  try {
    // 1. Primary: Verify against Better-Auth Remote JWKS
    const { payload } = await jwtVerify(token, getJWKS());
    req.user = payload;
    req.token = token;
    return next();
  } catch (jwksError) {
    // 2. Fallback: Verify with HS256 secret if JWT_SECRET is configured
    if (process.env.JWT_SECRET) {
      try {
        const secret = new TextEncoder().encode(process.env.JWT_SECRET);
        const { payload } = await jwtVerify(token, secret);
        req.user = payload;
        req.token = token;
        return next();
      } catch {
        console.error("JWT verification failed:", jwksError.message);
        return res.status(401).json({ message: "Invalid or expired token" });
      }
    }

    console.error("JWT verification failed:", jwksError.message);
    return res.status(401).json({ message: "Invalid or expired token" });
  }
}
