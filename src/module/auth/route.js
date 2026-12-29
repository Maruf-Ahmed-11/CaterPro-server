import express from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import { generateJWT, getAuthenticatedUser } from "./controller.js";

const router = express.Router();

router.post("/jwt", generateJWT);
router.get("/auth/me", verifyToken, getAuthenticatedUser);

export default router;
