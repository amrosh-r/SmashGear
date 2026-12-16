import { Router } from "express";
import { body, validationResult } from "express-validator";
import {
  createRazorpayOrder,
  markRazorpayPaymentFailed,
  verifyRazorpayPayment,
} from "../controllers/paymentController.js";
import { protect } from "../middlewares/authMiddleware.js";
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

router.post(
  "/razorpay/create-order",
  [
    body("orderId")
      .optional()
      .isMongoId()
      .withMessage("Invalid orderId"),
    body("notes")
      .optional()
      .isLength({ max: 300 })
      .withMessage("Notes cannot exceed 300 characters"),
  ],
  validate,
  createRazorpayOrder
);

router.post(
  "/razorpay/failed",
  [
    body("orderId")
      .optional()
      .isMongoId()
      .withMessage("Invalid orderId"),
    body("reason")
      .optional()
      .isLength({ max: 300 })
      .withMessage("Reason cannot exceed 300 characters"),
  ],
  validate,
  markRazorpayPaymentFailed
);

router.post(
  "/razorpay/verify",
  [
    body("orderId")
      .optional()
      .isMongoId()
      .withMessage("Invalid orderId"),
    body("razorpay_order_id")
      .trim()
      .notEmpty()
      .withMessage("razorpay_order_id is required"),
    body("razorpay_payment_id")
      .trim()
      .notEmpty()
      .withMessage("razorpay_payment_id is required"),
    body("razorpay_signature")
      .trim()
      .notEmpty()
      .withMessage("razorpay_signature is required"),
  ],
  validate,
  verifyRazorpayPayment
);

export default router;