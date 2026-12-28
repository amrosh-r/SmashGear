import { Router } from "express";
import { body, validationResult } from "express-validator";
import {
  placeOrder,
  getMyOrders,
  getOrderById,
  downloadOrderInvoice,
  cancelOrder,
  requestOrderReturn,
  getAllOrders,
  updateOrderStatus,
  updateOrderTracking,
  refundOrderToWallet,
  reviewReturnRequest,
} from "../controllers/orderController.js";
import { protect, restrictTo } from "../middlewares/authMiddleware.js";
import { AppError } from "../utils/AppError.js";

const router = Router();

const validate = (req, res, next) => {
  const result = validationResult(req);
  if (!result.isEmpty()) {
    return next(
      new AppError(
        "Validation failed",
        400,
        result.array().map((e) => ({ field: e.path, message: e.msg }))
      )
    );
  }
  next();
};

router.use(protect);

// Customer routes
router.post(
  "/checkout",
  [
    body("payment_method")
      .optional()
      .isIn(["COD", "ONLINE"])
      .withMessage("Payment method must be COD or ONLINE"),
    body("notes")
      .optional()
      .isLength({ max: 300 })
      .withMessage("Notes cannot exceed 300 characters"),
  ],
  validate,
  placeOrder
);

router.get("/my", getMyOrders);
router.get("/:id/invoice", downloadOrderInvoice);
router.patch("/:id/cancel", cancelOrder);
router.patch(
  "/:id/return",
  [
    body("reason")
      .trim()
      .notEmpty()
      .withMessage("Return reason is required"),
  ],
  validate,
  requestOrderReturn
);

// Admin routes
router.get("/", restrictTo("ADMIN"), getAllOrders);

router.patch(
  "/:id/status",
  restrictTo("ADMIN"),
  [
    body("order_status")
      .optional()
      .isIn([
        "PLACED",
        "CONFIRMED",
        "SHIPPED",
        "OUT_FOR_DELIVERY",
        "DELIVERED",
        "RETURNED",
        "CANCELLED",
      ])
      .withMessage("Invalid order status"),
    body("payment_status")
      .optional()
      .isIn(["PENDING", "PAID", "FAILED", "REFUND_PENDING", "REFUNDED"])
      .withMessage("Invalid payment status"),
  ],
  validate,
  updateOrderStatus
);

router.patch(
  "/:id/tracking",
  restrictTo("ADMIN"),
  [
    body("carrier")
      .optional()
      .trim()
      .isLength({ max: 80 })
      .withMessage("Carrier name cannot exceed 80 characters"),
    body("tracking_number")
      .trim()
      .notEmpty()
      .withMessage("Tracking number is required")
      .isLength({ max: 80 })
      .withMessage("Tracking number cannot exceed 80 characters"),
  ],
  validate,
  updateOrderTracking
);

router.patch(
  "/:id/refund-wallet",
  restrictTo("ADMIN"),
  refundOrderToWallet
);

router.patch(
  "/:id/return-review",
  restrictTo("ADMIN"),
  [
    body("action")
      .trim()
      .toUpperCase()
      .isIn(["APPROVE", "REJECT", "COMPLETE"])
      .withMessage("Action must be APPROVE, REJECT, or COMPLETE"),
  ],
  validate,
  reviewReturnRequest
);

// Shared customer/admin single-order lookup (keep after specific /:id/* routes)
router.get("/:id", getOrderById);

export default router;