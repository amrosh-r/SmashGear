import { Router } from "express";
import { body, validationResult } from "express-validator";
import {
  getCart,
  addToCart,
  updateCartItem,
  removeCartItem,
  clearCart,
} from "../controllers/cartController.js";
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

router.get("/", getCart);

router.post(
  "/items",
  [
    body("product_id").notEmpty().withMessage("Product ID is required"),
    body("quantity")
      .optional()
      .isInt({ min: 1, max: 20 })
      .withMessage("Quantity must be between 1 and 20"),
    body("string_tension_lbs")
      .optional({ values: "null" })
      .isInt({ min: 15, max: 45 })
      .withMessage("String tension must be between 15 and 45 lbs"),
  ],
  validate,
  addToCart
);

router.patch(
  "/items/:itemId",
  [
    body("quantity")
      .optional()
      .isInt({ min: 0, max: 20 })
      .withMessage("Quantity must be between 0 and 20"),
    body("string_tension_lbs")
      .optional({ values: "null" })
      .isInt({ min: 15, max: 45 })
      .withMessage("String tension must be between 15 and 45 lbs"),
  ],
  validate,
  updateCartItem
);

router.delete("/items/:itemId", removeCartItem);
router.delete("/", clearCart);

export default router;