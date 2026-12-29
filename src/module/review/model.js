import { getDB } from "../../config/db.js";

function reviewCollection() {
  return getDB().collection("reviews");
}

function bookingCollection() {
  return getDB().collection("bookings");
}

export function getReviewsByPackageIdFromDB(packageId) {
  return reviewCollection()
    .find({ packageId: String(packageId) })
    .sort({ createdAt: -1 })
    .toArray();
}

export function findPaidBookingForReviewFromDB(filter) {
  return bookingCollection().findOne(filter);
}

export function upsertReviewInDB(packageId, customerEmail, reviewData) {
  return reviewCollection().updateOne(
    { packageId: String(packageId), customerEmail },
    {
      $set: reviewData,
      $setOnInsert: { createdAt: new Date() },
    },
    { upsert: true }
  );
}
