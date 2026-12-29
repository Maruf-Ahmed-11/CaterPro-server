import { getAllUsersFromDB, updateUserRoleByEmailInDB } from "./model.js";

export async function getAllUsers(req, res) {
  try {
    const users = await getAllUsersFromDB();
    res.send({ users });
  } catch (err) {
    res
      .status(500)
      .send({ message: "Failed to fetch users", error: err.message });
  }
}

export async function updateUserRole(req, res) {
  try {
    const { email, role } = req.body;
    if (!email || !["customer", "manager", "admin"].includes(role)) {
      return res.status(400).send({
        message: "Valid email and role (customer | manager | admin) are required",
      });
    }

    const result = await updateUserRoleByEmailInDB(email, role);
    res.send({ success: true, result });
  } catch (err) {
    res
      .status(500)
      .send({ message: "Failed to update user role", error: err.message });
  }
}
