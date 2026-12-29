import express from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyAdmin } from "../../middleware/verifyAdmin.js";
import { getAllUsers, updateUserRole } from "./controller.js";

const router = express.Router();

router.get("/users", verifyToken, verifyAdmin, getAllUsers);
router.patch("/users", verifyToken, verifyAdmin, updateUserRole);

export default router;
