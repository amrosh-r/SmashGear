import mongoose from "mongoose";

const couponSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
    },
    description: {
      type: String,
      trim: true,
      default: "",
    },
    discount_type: {
      type: String,
      enum: ["PERCENTAGE", "FLAT"],
      required: true,
    },
    discount_value: {
      type: Number,
      required: true,
      min: 1,
    },
    max_discount_paise: {
      type: Number,
      default: null,
      min: 0,
    },
    min_order_paise: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    usage_limit_total: {
      type: Number,
      default: null,
      min: 1,
    },
    usage_limit_per_user: {
      type: Number,
      required: true,
      default: 1,
      min: 1,
    },
    used_count: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    expires_at: {
      type: Date,
      required: true,
    },
    is_active: {
      type: Boolean,
      required: true,
      default: true,
    },
  },
  {
    timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
  }
);

couponSchema.index({ is_active: 1, expires_at: 1 });

export default mongoose.model("Coupon", couponSchema);