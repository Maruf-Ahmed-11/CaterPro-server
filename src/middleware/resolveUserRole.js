import { escapeRx, getDB } from "../config/db.js";

export async function resolveUserRole(req) {
  const email = (req.user?.email || "").toLowerCase().trim();
  if (email) {
    const userDoc = await getDB()
      .collection("user")
      .findOne({
        email: { $regex: new RegExp(`^${escapeRx(email)}$`, "i") },
      });
    if (userDoc?.role) return String(userDoc.role).toLowerCase();
  }
  return String(req.user?.role || "customer").toLowerCase();
}

