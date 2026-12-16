import { Router } from "express";
import { body, validationResult } from "express-validator";
import {
  createOrUpdateReview,
  getProductReviews,
  deleteReview,
} from "../controllers/reviewController.js";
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

// Public route
router.get("/product/:productId", getProductReviews);

// Protected routes
router.post(
  "/",
  protect,
  [
    body("product_id").notEmpty().withMessage("Product ID is required"),
    body("rating")
      .isInt({ min: 1, max: 5 })
      .withMessage("Rating must be an integer between 1 and 5"),
    body("title")
      .optional()
      .isLength({ max: 100 })
      .withMessage("Title cannot exceed 100 characters"),
    body("comment")
      .trim()
      .notEmpty()
      .withMessage("Comment is required")
      .isLength({ max: 1000 })
      .withMessage("Comment cannot exceed 1000 characters"),
  ],
  validate,
  createOrUpdateReview
);

router.delete("/:id", protect, deleteReview);

export default router;