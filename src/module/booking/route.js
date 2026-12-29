import express from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyCustomer } from "../../middleware/verifyCustomer.js";
import { verifyManager } from "../../middleware/verifyManager.js";
import {
  countBookings,
  createBooking,
  deleteBooking,
  getAllBookings,
  getBookingById,
  updateBookingStatus,
} from "./controller.js";

const router = express.Router();

router.post("/", verifyToken, createBooking);
router.get("/count", verifyToken, countBookings);
router.get("/", verifyToken, getAllBookings);
router.get("/:id", verifyToken, getBookingById);
router.patch("/:id", verifyToken, verifyManager, updateBookingStatus);
router.delete("/:id", verifyToken, verifyCustomer, deleteBooking);

export default router;
