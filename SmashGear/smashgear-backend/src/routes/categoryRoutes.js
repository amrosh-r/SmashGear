// routes/categoryRoutes.js
import { Router } from "express";
import { body, validationResult } from "express-validator";
import {
  getCategories,
  createCategory,
  updateCategory,
  softDeleteCategory,
} from "../controllers/categoryController.js";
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

const categoryRules = [
  body("name")
    .trim()
    .isLength({ min: 2, max: 80 })
    .withMessage("Category name must be 2–80 characters"),
  body("description")
    .optional({ values: "falsy" })
    .trim()
    .isLength({ max: 400 })
    .withMessage("Description must be under 400 characters"),
];

router.get("/", getCategories);
router.post(
  "/",
  protect,
  restrictTo("ADMIN"),
  categoryRules,
  validate,
  createCategory
);
router.patch(
  "/:id",
  protect,
  restrictTo("ADMIN"),
  [
    body("name")
      .optional()
      .trim()
      .isLength({ min: 2, max: 80 })
      .withMessage("Category name must be 2–80 characters"),
  ],
  validate,
  updateCategory
);
router.delete("/:id", protect, restrictTo("ADMIN"), softDeleteCategory);

export default router;