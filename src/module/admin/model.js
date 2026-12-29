import { escapeRx, getDB } from "../../config/db.js";

function userCollection() {
  return getDB().collection("user");
}

export function getAllUsersFromDB() {
  return userCollection().find().sort({ createdAt: -1 }).toArray();
}

export function updateUserRoleByEmailInDB(email, role) {
  return userCollection().updateOne(
    { email: { $regex: new RegExp(`^${escapeRx(email)}$`, "i") } },
    { $set: { role, updatedAt: new Date() } }
  );
}
