import { escapeRx } from "../../config/db.js";
import { resolveUserRole } from "../../middleware/resolveUserRole.js";
import { getPackageByIdFromDB } from "../package/model.js";
import {
  countBookingsInDB,
  createBookingInDB,
  deleteBookingFromDB,
  getBookingByIdFromDB,
  getBookingsFromDB,
  updateBookingInDB,
} from "./model.js";

const VALID_BOOKING_STATUSES = [
  "pending",
  "confirmed",
  "in_progress",
  "completed",
  "rejected",
];

export async function createBooking(req, res) {
  try {
    const data = req.body;
    const customerEmail = (data.customerEmail || req.user?.email || "")
      .toLowerCase()
      .trim();

    if (!data.packageId || !data.eventDate || !data.eventLocation?.trim()) {
      return res.status(400).send({
        message: "packageId, eventDate, and eventLocation are required",
      });
    }

    const guestCount = Number(data.guestCount) || 0;
    if (guestCount <= 0) {
      return res
        .status(400)
        .send({ message: "Guest count must be greater than zero" });
    }

    const pkgDoc = await getPackageByIdFromDB(data.packageId);
    if (
      pkgDoc &&
      (guestCount < pkgDoc.minGuests || guestCount > pkgDoc.maxGuests)
    ) {
      return res.status(400).send({
        message: `Guest count must be between ${pkgDoc.minGuests} and ${pkgDoc.maxGuests}.`,
      });
    }

    const totalAmount = pkgDoc
      ? guestCount * Number(pkgDoc.pricePerGuest)
      : Number(data.totalAmount) || 0;

    const doc = {
      packageId: String(data.packageId),
      packageTitle: pkgDoc?.title || data.packageTitle || "Catering Package",
      category: pkgDoc?.category || data.category || "",
      customerName: data.customerName || req.user?.name || "Customer",
      customerEmail,
      customerPhone: data.customerPhone || "",
      managerName:
        pkgDoc?.managerName || data.managerName || "Catering Manager",
      managerEmail: (pkgDoc?.managerEmail || data.managerEmail || "")
        .toLowerCase()
        .trim(),
      eventDate: data.eventDate,
      eventLocation: data.eventLocation.trim(),
      guestCount,
      specialRequirements: data.specialRequirements?.trim() || "",
      totalAmount,
      status: "pending",
      paymentStatus: "unpaid",
      reviewSubmitted: false,
      createdAt: new Date(),
    };

    const result = await createBookingInDB(doc);
    res.status(201).send(result);
  } catch (err) {
    res
      .status(500)
      .send({ message: "Failed to create booking", error: err.message });
  }
}

export async function countBookings(req, res) {
  try {
    const query = {};
    if (req.query.customerEmail) {
      query.customerEmail = {
        $regex: new RegExp(`^${escapeRx(req.query.customerEmail)}$`, "i"),
      };
    }
    if (req.query.managerEmail) {
      query.managerEmail = {
        $regex: new RegExp(`^${escapeRx(req.query.managerEmail)}$`, "i"),
      };
    }
    if (req.query.status) {
      query.status = req.query.status;
    }
    const count = await countBookingsInDB(query);
    res.send({ count });
  } catch (err) {
    res
      .status(500)
      .send({ message: "Failed to count bookings", error: err.message });
  }
}

export async function getAllBookings(req, res) {
  try {
    const role = await resolveUserRole(req);
    const reqEmail = (req.user?.email || "").toLowerCase().trim();
    const query = {};

    if (role === "admin") {
      if (req.query.customerEmail) {
        query.customerEmail = {
          $regex: new RegExp(`^${escapeRx(req.query.customerEmail)}$`, "i"),
        };
      }
      if (req.query.managerEmail) {
        query.managerEmail = {
          $regex: new RegExp(`^${escapeRx(req.query.managerEmail)}$`, "i"),
        };
      }
    } else if (role === "manager") {
      query.managerEmail = {
        $regex: new RegExp(`^${escapeRx(reqEmail)}$`, "i"),
      };
    } else {
      query.customerEmail = {
        $regex: new RegExp(`^${escapeRx(reqEmail)}$`, "i"),
      };
    }

    if (req.query.status) {
      query.status = req.query.status;
    }
    if (req.query.paymentStatus) {
      query.paymentStatus = req.query.paymentStatus;
    }

    const result = await getBookingsFromDB(query);
    res.send(result);
  } catch (err) {
    res
      .status(500)
      .send({ message: "Failed to fetch bookings", error: err.message });
  }
}

export async function getBookingById(req, res) {
  try {
    const booking = await getBookingByIdFromDB(req.params.id);
    if (!booking) {
      return res.status(404).send({ message: "Booking not found" });
    }

    const role = await resolveUserRole(req);
    const reqEmail = (req.user?.email || "").toLowerCase().trim();
    const isCustomerOwner = booking.customerEmail?.toLowerCase() === reqEmail;
    const isManagerOwner = booking.managerEmail?.toLowerCase() === reqEmail;

    if (role !== "admin" && !isCustomerOwner && !isManagerOwner) {
      return res
        .status(403)
        .send({ message: "Forbidden: You do not have access to this booking" });
    }

    res.send(booking);
  } catch (err) {
    res
      .status(500)
      .send({ message: "Failed to fetch booking", error: err.message });
  }
}

export async function updateBookingStatus(req, res) {
  try {
    const { id } = req.params;
    const { status } = req.body;

    if (!VALID_BOOKING_STATUSES.includes(status)) {
      return res.status(400).send({
        message: `Invalid booking status. Must be one of: ${VALID_BOOKING_STATUSES.join(", ")}`,
      });
    }

    const existing = await getBookingByIdFromDB(id);
    if (!existing) {
      return res.status(404).send({ message: "Booking not found" });
    }

    const reqEmail = (req.user?.email || "").toLowerCase().trim();
    if (
      req.userRole !== "admin" &&
      existing.managerEmail &&
      reqEmail &&
      existing.managerEmail.toLowerCase() !== reqEmail
    ) {
      return res.status(403).send({
        message: "Forbidden: You can only manage bookings assigned to you",
      });
    }

    const result = await updateBookingInDB(id, {
      status,
      updatedAt: new Date(),
    });
    res.send(result);
  } catch (err) {
    res
      .status(500)
      .send({ message: "Failed to update booking", error: err.message });
  }
}

export async function deleteBooking(req, res) {
  try {
    const { id } = req.params;
    const existing = await getBookingByIdFromDB(id);
    if (!existing) {
      return res.status(404).send({ message: "Booking not found" });
    }

    if (
      req.user?.email &&
      existing.customerEmail &&
      existing.customerEmail.toLowerCase() !== req.user.email.toLowerCase()
    ) {
      return res
        .status(403)
        .send({ message: "Forbidden: You can only cancel your own booking" });
    }
    if (String(existing.status || "pending").toLowerCase() !== "pending") {
      return res
        .status(400)
        .send({ message: "Only pending bookings can be cancelled" });
    }

    const result = await deleteBookingFromDB(id);
    res.send(result);
  } catch (err) {
    res
      .status(500)
      .send({ message: "Failed to delete booking", error: err.message });
  }
}
