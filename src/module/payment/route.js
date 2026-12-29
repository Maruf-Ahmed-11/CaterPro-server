import express from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyCustomer } from "../../middleware/verifyCustomer.js";
import {
  createCheckoutSession,
  getPayments,
  verifyPayment,
} from "./controller.js";

const router = express.Router();

router.post(
  "/create-checkout-session",
  verifyToken,
  verifyCustomer,
  createCheckoutSession
);
router.post("/verify", verifyToken, verifyPayment);
router.get("/", verifyToken, getPayments);

export default router;
