import { getDB } from "../../config/db.js";

function paymentCollection() {
  return getDB().collection("payments");
}

export function findPaymentBySessionIdFromDB(sessionId) {
  return paymentCollection().findOne({ sessionId });
}

export function createPaymentInDB(paymentRecord) {
  return paymentCollection().insertOne(paymentRecord);
}

export function getPaymentsFromDB(query) {
  return paymentCollection().find(query).sort({ createdAt: -1 }).toArray();
}
