import { Router } from "express";
import { body, validationResult } from "express-validator";
import {
  getProducts,
  getProductByIdOrSlug,
  createProduct,
  updateProduct,
  deleteProduct,
} from "../controllers/catalogController.js";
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

const discountValidator = body("discount_price")
  .optional({ values: "nullable" })
  .custom((val) => {
    if (val === "" || val === null || val === undefined) return true;
    if (Number.isNaN(Number(val)) || Number(val) < 0) {
      throw new Error("Discount price must be a non-negative number");
    }
    return true;
  });

// Public catalog discovery & detail
router.get("/", getProducts);
router.get("/:idOrSlug", getProductByIdOrSlug);

// Admin product management
router.post(
  "/",
  protect,
  restrictTo("ADMIN"),
  [
    body("name")
      .trim()
      .isLength({ min: 2, max: 140 })
      .withMessage("Product name must be 2–140 characters"),
    body("category_id")
      .isMongoId()
      .withMessage("Valid category ID is required"),
    body("brand_id")
      .optional({ values: "falsy" })
      .isMongoId()
      .withMessage("Invalid brand ID"),
    body("brand")
      .optional({ values: "falsy" })
      .trim()
      .isLength({ max: 80 })
      .withMessage("Brand name is too long"),
    body("price")
      .isFloat({ min: 0 })
      .withMessage("Valid non-negative price is required"),
    discountValidator,
    body("stock")
      .optional()
      .isInt({ min: 0 })
      .withMessage("Stock must be a non-negative integer"),
    body("is_published")
      .optional()
      .isBoolean()
      .withMessage("is_published must be boolean"),
  ],
  validate,
  createProduct
);

router.patch(
  "/:id",
  protect,
  restrictTo("ADMIN"),
  [
    body("name")
      .optional()
      .trim()
      .isLength({ min: 2, max: 140 })
      .withMessage("Product name must be 2–140 characters"),
    body("category_id")
      .optional()
      .isMongoId()
      .withMessage("Valid category ID is required"),
    body("brand_id")
      .optional({ values: "falsy" })
      .isMongoId()
      .withMessage("Invalid brand ID"),
    body("brand")
      .optional({ values: "falsy" })
      .trim()
      .isLength({ max: 80 })
      .withMessage("Brand name is too long"),
    body("price")
      .optional()
      .isFloat({ min: 0 })
      .withMessage("Price must be non-negative"),
    discountValidator,
    body("stock")
      .optional()
      .isInt({ min: 0 })
      .withMessage("Stock must be a non-negative integer"),
    body("is_published")
      .optional()
      .isBoolean()
      .withMessage("is_published must be boolean"),
  ],
  validate,
  updateProduct
);

// Soft-delete product
router.delete("/:id", protect, restrictTo("ADMIN"), deleteProduct);

export default router;