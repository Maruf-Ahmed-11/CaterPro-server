import { escapeRx, getDB } from "../../config/db.js";

function userCollection() {
  return getDB().collection("user");
}

export function findUserByEmailFromDB(email) {
  return userCollection().findOne({
    email: { $regex: new RegExp(`^${escapeRx(email)}$`, "i") },
  });
}
