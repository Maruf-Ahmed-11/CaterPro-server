import express from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyManager } from "../../middleware/verifyManager.js";
import {
  countPackages,
  createPackage,
  deletePackage,
  getAllPackages,
  getPackageById,
  updatePackage,
} from "./controller.js";

const router = express.Router();

router.get("/count", countPackages);
router.post("/", verifyToken, verifyManager, createPackage);
router.get("/", getAllPackages);
router.get("/:id", getPackageById);
router.patch("/:id", verifyToken, verifyManager, updatePackage);
router.delete("/:id", verifyToken, verifyManager, deletePackage);

export default router;
