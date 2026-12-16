import { Router } from "express";
import { body, validationResult } from "express-validator";
import {
  getAddresses,
  addAddress,
  updateAddress,
  setDefaultAddress,
  deleteAddress,
} from "../controllers/addressController.js";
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

const createAddressRules = [
  body("label")
    .optional()
    .isIn(["HOME", "WORK", "OTHER"])
    .withMessage("Label must be HOME, WORK, or OTHER"),
  body("full_name").trim().isLength({ min: 2, max: 100 }).withMessage("Full name is required"),
  body("phone")
    .matches(/^[6-9][0-9]{9}$/)
    .withMessage("Enter a valid 10-digit Indian mobile number"),
  body("address_line1").trim().notEmpty().withMessage("Address line 1 is required"),
  body("address_line2").optional().trim(),
  body("landmark").optional().trim(),
  body("city").trim().notEmpty().withMessage("City is required"),
  body("state").trim().notEmpty().withMessage("State is required"),
  body("pincode")
    .matches(/^[1-9][0-9]{5}$/)
    .withMessage("Enter a valid 6-digit Indian pincode"),
  body("is_default").optional().isBoolean().withMessage("is_default must be boolean"),
];

const updateAddressRules = [
  body("label")
    .optional()
    .isIn(["HOME", "WORK", "OTHER"])
    .withMessage("Label must be HOME, WORK, or OTHER"),
  body("full_name").optional().trim().isLength({ min: 2, max: 100 }),
  body("phone")
    .optional()
    .matches(/^[6-9][0-9]{9}$/)
    .withMessage("Enter a valid 10-digit Indian mobile number"),
  body("address_line1").optional().trim().notEmpty(),
  body("address_line2").optional().trim(),
  body("landmark").optional().trim(),
  body("city").optional().trim().notEmpty(),
  body("state").optional().trim().notEmpty(),
  body("pincode")
    .optional()
    .matches(/^[1-9][0-9]{5}$/)
    .withMessage("Enter a valid 6-digit Indian pincode"),
  body("is_default").optional().isBoolean(),
];

router.use(protect);

router.get("/", getAddresses);
router.post("/", createAddressRules, validate, addAddress);
router.patch("/:id", updateAddressRules, validate, updateAddress);
router.patch("/:id/default", setDefaultAddress);
router.delete("/:id", deleteAddress);

export default router;