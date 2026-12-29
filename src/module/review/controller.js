import { escapeRx, getObjectId } from "../../config/db.js";
import { updateBookingInDB } from "../booking/model.js";
import { updatePackageInDB } from "../package/model.js";
import {
  findPaidBookingForReviewFromDB,
  getReviewsByPackageIdFromDB,
  upsertReviewInDB,
} from "./model.js";

export async function getReviews(req, res) {
  try {
    const { packageId } = req.query;
    if (!packageId) {
      return res.status(400).send({ message: "packageId is required" });
    }

    const reviews = await getReviewsByPackageIdFromDB(packageId);
    const totalReviews = reviews.length;
    const averageRating =
      totalReviews > 0
        ? Number(
            (
              reviews.reduce((sum, r) => sum + Number(r.rating || 0), 0) /
              totalReviews
            ).toFixed(1)
          )
        : 0;

    res.send({ reviews, totalReviews, averageRating });
  } catch (err) {
    res
      .status(500)
      .send({ message: "Failed to fetch reviews", error: err.message });
  }
}

export async function createOrUpdateReview(req, res) {
  try {
    const { packageId, bookingId, rating, comment } = req.body;
    const customerEmail = (req.user?.email || "").toLowerCase().trim();
    const numRating = Number(rating);

    if (!packageId || !comment?.trim() || numRating < 1 || numRating > 5) {
      return res.status(400).send({
        message: "Valid packageId, rating (1-5), and comment are required",
      });
    }

    const bookingFilter = {
      packageId: String(packageId),
      customerEmail: { $regex: new RegExp(`^${escapeRx(customerEmail)}$`, "i") },
      paymentStatus: "paid",
    };

    if (bookingId) {
      const objId = getObjectId(bookingId);
      bookingFilter.$or = objId
        ? [{ _id: objId }, { id: bookingId }]
        : [{ _id: bookingId }];
    }

    const paidBooking = await findPaidBookingForReviewFromDB(bookingFilter);
    if (!paidBooking) {
      return res.status(403).send({
        message:
          "Only customers with a paid booking can review this package",
      });
    }

    await upsertReviewInDB(packageId, customerEmail, {
      packageId: String(packageId),
      bookingId: String(bookingId || paidBooking._id),
      customerName: req.user?.name || paidBooking.customerName || "Customer",
      customerEmail,
      rating: numRating,
      comment: comment.trim(),
      updatedAt: new Date(),
    });

    await updateBookingInDB(String(paidBooking._id), {
      reviewSubmitted: true,
      updatedAt: new Date(),
    });

    const pkgReviews = await getReviewsByPackageIdFromDB(packageId);
    const reviewCount = pkgReviews.length;
    const avgRating =
      reviewCount > 0
        ? Number(
            (
              pkgReviews.reduce((sum, r) => sum + Number(r.rating || 0), 0) /
              reviewCount
            ).toFixed(1)
          )
        : 0;

    await updatePackageInDB(packageId, {
      rating: avgRating,
      reviewCount,
    });

    res.send({ success: true, message: "Review submitted successfully" });
  } catch (err) {
    res
      .status(500)
      .send({ message: "Failed to submit review", error: err.message });
  }
}
