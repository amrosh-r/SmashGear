import mongoose from "mongoose";

const couponUsageSchema = new mongoose.Schema(
  {
    coupon_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Coupon",
      required: true,
    },
    user_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    order_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Order",
      required: true,
      unique: true,
    },
    discount_applied_paise: {
      type: Number,
      required: true,
      min: 0,
    },
    used_at: {
      type: Date,
      required: true,
      default: Date.now,
    },
  },
  { timestamps: false }
);

couponUsageSchema.index({ coupon_id: 1, user_id: 1 });

export default mongoose.model("CouponUsage", couponUsageSchema);