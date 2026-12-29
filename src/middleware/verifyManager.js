import { resolveUserRole } from "./resolveUserRole.js";

export async function verifyManager(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ message: "Please log in first" });
  }

  const role = await resolveUserRole(req);
  if (role !== "manager" && role !== "admin") {
    return res
      .status(403)
      .json({ message: "Catering Manager access is required" });
  }

  req.userRole = role;
  next();
}

