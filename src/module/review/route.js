import express from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyCustomer } from "../../middleware/verifyCustomer.js";
import { createOrUpdateReview, getReviews } from "./controller.js";

const router = express.Router();

router.get("/", getReviews);
router.post("/", verifyToken, verifyCustomer, createOrUpdateReview);

export default router;
