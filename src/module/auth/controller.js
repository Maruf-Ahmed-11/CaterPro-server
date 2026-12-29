import { SignJWT } from "jose";
import { resolveUserRole } from "../../middleware/resolveUserRole.js";
import { findUserByEmailFromDB } from "./model.js";

const ALLOWED_ROLES = ["customer", "manager", "admin"];

export async function generateJWT(req, res) {
  try {
    const email = String(req.body?.email || "").toLowerCase().trim();
    const name = String(req.body?.name || "").trim();
    const requestedRole = String(req.body?.role || "customer")
      .toLowerCase()
      .trim();

    if (!email) {
      return res
        .status(400)
        .send({ message: "Valid email is required to generate token" });
    }
    if (!process.env.JWT_SECRET) {
      return res
        .status(500)
        .send({ message: "JWT_SECRET is not configured on server" });
    }

    let role = ALLOWED_ROLES.includes(requestedRole)
      ? requestedRole
      : "customer";
    let userId = req.body?.id || req.body?.sub || "";

    const userDoc = await findUserByEmailFromDB(email);
    if (userDoc) {
      if (
        userDoc.role &&
        ALLOWED_ROLES.includes(String(userDoc.role).toLowerCase())
      ) {
        role = String(userDoc.role).toLowerCase();
      }
      userId = String(userDoc._id || userId);
    }

    const payload = {
      sub: userId || email,
      email,
      name: name || email.split("@")[0],
      role,
    };

    const secret = new TextEncoder().encode(process.env.JWT_SECRET);
    const token = await new SignJWT(payload)
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt()
      .setExpirationTime("7d")
      .sign(secret);

    res.send({ token });
  } catch (err) {
    res
      .status(500)
      .send({ message: "Failed to generate token", error: err.message });
  }
}

export async function getAuthenticatedUser(req, res) {
  try {
    const role = await resolveUserRole(req);
    res.send({
      user: {
        id: req.user?.sub || req.user?.id || "",
        email: req.user?.email || "",
        name: req.user?.name || "",
        role,
      },
    });
  } catch (err) {
    res.status(500).send({
      message: "Failed to resolve authenticated user",
      error: err.message,
    });
  }
}
