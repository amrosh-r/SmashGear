import Coupon from "../models/Coupon.js";
import CouponUsage from "../models/CouponUsage.js";

export const calculateCouponDiscountPaise = (coupon, eligibleSubtotalPaise) => {
  if (coupon.discount_type === "PERCENTAGE") {
    let discount = Math.round(
      (eligibleSubtotalPaise * coupon.discount_value) / 100
    );
    if (
      coupon.max_discount_paise !== null &&
      coupon.max_discount_paise !== undefined &&
      discount > coupon.max_discount_paise
    ) {
      discount = coupon.max_discount_paise;
    }
    return Math.min(Math.max(0, discount), eligibleSubtotalPaise);
  }

  return Math.min(Math.max(0, coupon.discount_value), eligibleSubtotalPaise);
};

// GET /api/coupons/available (Customer)
export const getAvailableCoupons = async (req, res, next) => {
  try {
    const now = new Date();
    const coupons = await Coupon.find({
      is_active: true,
      expires_at: { $gt: now },
      $or: [
        { usage_limit_total: null },
        { usage_limit_total: { $exists: false } },
        { $expr: { $lt: ["$used_count", "$usage_limit_total"] } },
      ],
    })
      .select(
        "code description discount_type discount_value max_discount_paise min_order_paise expires_at"
      )
      .sort({ min_order_paise: 1, created_at: -1 });

    return res.status(200).json({
      success: true,
      count: coupons.length,
      coupons,
    });
  } catch (err) {
    next(err);
  }
};

export const applyCoupon = async (req, res, next) => {
  try {
    const code = String(req.body.code || "").trim().toUpperCase();
    const eligibleSubtotalPaise = Number(req.body.eligible_subtotal_paise || 0);

    if (!code) {
      return res.status(400).json({
        success: false,
        message: "Please enter a coupon code.",
      });
    }

    if (!Number.isInteger(eligibleSubtotalPaise) || eligibleSubtotalPaise <= 0) {
      return res.status(400).json({
        success: false,
        message: "Eligible subtotal in paise must be a positive integer.",
      });
    }

    const coupon = await Coupon.findOne({ code });
    if (!coupon || !coupon.is_active) {
      return res.status(404).json({
        success: false,
        message: "Invalid or inactive coupon code.",
      });
    }

    if (new Date() > new Date(coupon.expires_at)) {
      return res.status(400).json({
        success: false,
        message: "This coupon has expired.",
      });
    }

    if (
      coupon.usage_limit_total !== null &&
      coupon.usage_limit_total !== undefined &&
      coupon.used_count >= coupon.usage_limit_total
    ) {
      return res.status(400).json({
        success: false,
        message: "This coupon has reached its total usage limit.",
      });
    }

    if (eligibleSubtotalPaise < coupon.min_order_paise) {
      const minRupees = (coupon.min_order_paise / 100).toFixed(0);
      return res.status(400).json({
        success: false,
        message: `Minimum order amount of ₹${minRupees} is required for this coupon.`,
      });
    }

    const userUsageCount = await CouponUsage.countDocuments({
      coupon_id: coupon._id,
      user_id: req.user._id,
    });

    if (userUsageCount >= coupon.usage_limit_per_user) {
      return res.status(400).json({
        success: false,
        message: "You have already reached the usage limit for this coupon.",
      });
    }

    const couponDiscountPaise = calculateCouponDiscountPaise(
      coupon,
      eligibleSubtotalPaise
    );

    return res.status(200).json({
      success: true,
      message: `Coupon ${coupon.code} applied.`,
      coupon: {
        _id: coupon._id,
        code: coupon.code,
        discount_type: coupon.discount_type,
        discount_value: coupon.discount_value,
        max_discount_paise: coupon.max_discount_paise,
        min_order_paise: coupon.min_order_paise,
      },
      eligible_subtotal_paise: eligibleSubtotalPaise,
      coupon_discount_paise: couponDiscountPaise,
      discounted_subtotal_paise: Math.max(
        0,
        eligibleSubtotalPaise - couponDiscountPaise
      ),
    });
  } catch (err) {
    next(err);
  }
};

export const createCoupon = async (req, res, next) => {
  try {
    const code = String(req.body.code || "").trim().toUpperCase();
    const existing = await Coupon.findOne({ code });
    if (existing) {
      return res.status(400).json({
        success: false,
        message: "Coupon code already exists.",
      });
    }

    const coupon = await Coupon.create({
      code,
      description: req.body.description || "",
      discount_type: req.body.discount_type,
      discount_value: Number(req.body.discount_value),
      max_discount_paise:
        req.body.max_discount_paise !== undefined &&
        req.body.max_discount_paise !== null
          ? Number(req.body.max_discount_paise)
          : null,
      min_order_paise: Number(req.body.min_order_paise || 0),
      usage_limit_total:
        req.body.usage_limit_total !== undefined &&
        req.body.usage_limit_total !== null
          ? Number(req.body.usage_limit_total)
          : null,
      usage_limit_per_user: Number(req.body.usage_limit_per_user || 1),
      expires_at: req.body.expires_at,
      is_active:
        req.body.is_active !== undefined ? Boolean(req.body.is_active) : true,
    });

    return res.status(201).json({
      success: true,
      message: "Coupon created successfully.",
      coupon,
    });
  } catch (err) {
    next(err);
  }
};

export const getAllCoupons = async (req, res, next) => {
  try {
    const coupons = await Coupon.find().sort({ created_at: -1 });
    return res.status(200).json({ success: true, coupons });
  } catch (err) {
    next(err);
  }
};

export const deleteCoupon = async (req, res, next) => {
  try {
    const deleted = await Coupon.findByIdAndDelete(req.params.id);
    if (!deleted) {
      return res
        .status(404)
        .json({ success: false, message: "Coupon not found." });
    }
    return res.status(200).json({ success: true, message: "Coupon deleted." });
  } catch (err) {
    next(err);
  }
};

// PATCH /api/coupons/:id/status (Admin)
export const toggleCouponStatus = async (req, res, next) => {
  try {
    const coupon = await Coupon.findById(req.params.id);
    if (!coupon) {
      return res.status(404).json({
        success: false,
        message: "Coupon not found.",
      });
    }

    coupon.is_active =
      typeof req.body.is_active === "boolean"
        ? req.body.is_active
        : !coupon.is_active;

    await coupon.save();

    return res.status(200).json({
      success: true,
      message: `Coupon ${coupon.code} is now ${
        coupon.is_active ? "ACTIVE" : "INACTIVE"
      }.`,
      coupon,
    });
  } catch (err) {
    next(err);
  }
};