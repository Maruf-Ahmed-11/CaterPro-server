import express from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyAdmin } from "../../middleware/verifyAdmin.js";
import { createCategory, getAllCategories } from "./controller.js";

const router = express.Router();

router.get("/", getAllCategories);
router.post("/", verifyToken, verifyAdmin, createCategory);

export default router;
