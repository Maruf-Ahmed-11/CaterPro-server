import { getDB, getObjectId } from "../../config/db.js";

function bookingCollection() {
  return getDB().collection("bookings");
}

function buildBookingIdQuery(id) {
  const objId = getObjectId(id);
  return objId ? { $or: [{ _id: objId }, { id }] } : { _id: id };
}

export function createBookingInDB(bookingData) {
  return bookingCollection().insertOne(bookingData);
}

export function countBookingsInDB(query) {
  return bookingCollection().countDocuments(query);
}

export function getBookingsFromDB(query) {
  return bookingCollection().find(query).sort({ createdAt: -1 }).toArray();
}

export function getBookingByIdFromDB(id) {
  return bookingCollection().findOne(buildBookingIdQuery(id));
}

export function updateBookingInDB(id, updateData) {
  return bookingCollection().updateOne(buildBookingIdQuery(id), {
    $set: updateData,
  });
}

export function deleteBookingFromDB(id) {
  return bookingCollection().deleteOne(buildBookingIdQuery(id));
}
