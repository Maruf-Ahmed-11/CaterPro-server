import { resolveUserRole } from "./resolveUserRole.js";

export async function verifyAdmin(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ message: "Please log in first" });
  }

  const role = await resolveUserRole(req);
  if (role !== "admin") {
    return res.status(403).json({ message: "Admin access is required" });
  }

  req.userRole = role;
  next();
}
