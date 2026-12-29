import express from "express";
import {
  getAvailableCoupons,
  applyCoupon,
  createCoupon,
  getAllCoupons,
  toggleCouponStatus,
  deleteCoupon,
} from "../controllers/couponController.js";
import { protect } from "../middlewares/authMiddleware.js";

const router = express.Router();

const requireAdmin = (req, res, next) => {
  if (String(req.user?.role || "").toUpperCase() !== "ADMIN") {
    return res.status(403).json({
      success: false,
      message: "Admin access required.",
    });
  }
  next();
};

router.get("/available", protect, getAvailableCoupons);
router.post("/apply", protect, applyCoupon);
router.get("/", protect, requireAdmin, getAllCoupons);
router.post("/", protect, requireAdmin, createCoupon);
router.patch("/:id/status", protect, requireAdmin, toggleCouponStatus);
router.delete("/:id", protect, requireAdmin, deleteCoupon);

export default router;