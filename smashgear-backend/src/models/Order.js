import mongoose from "mongoose";

const orderItemSchema = new mongoose.Schema(
  {
    product_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Product",
      required: true,
    },
    name: { type: String, required: true, trim: true },
    brand: { type: String, required: true, trim: true },
    image: { type: String, default: "" },
    unit_price: { type: Number, required: true, min: 0 },
    quantity: { type: Number, required: true, min: 1 },
    shoe_size: { type: String, trim: true, default: null },
    string_tension_lbs: { type: Number, default: null },
    line_total: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const addressSnapshotSchema = new mongoose.Schema(
  {
    full_name: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
    address_line1: { type: String, required: true, trim: true },
    address_line2: { type: String, default: "" },
    city: { type: String, required: true, trim: true },
    state: { type: String, required: true, trim: true },
    postal_code: { type: String, required: true, trim: true },
    country: { type: String, default: "India" },
    label: { type: String, default: "HOME" },
  },
  { _id: false }
);

const statusHistorySchema = new mongoose.Schema(
  {
    status: { type: String, required: true },
    note: { type: String, trim: true, default: "" },
    changed_by: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    changed_at: { type: Date, default: Date.now },
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    order_number: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    user_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    items: {
      type: [orderItemSchema],
      required: true,
      validate: [(v) => v.length > 0, "Order must contain at least one item"],
    },
    shipping_address: {
      type: addressSnapshotSchema,
      required: true,
    },
    coupon_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Coupon",
      default: null,
    },
    coupon_code_snapshot: {
      type: String,
      default: null,
      trim: true,
      uppercase: true,
    },
    coupon_discount_paise: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    pricing: {
      subtotal: { type: Number, required: true, min: 0 },
      coupon_discount: { type: Number, required: true, min: 0, default: 0 },
      shipping_fee: { type: Number, required: true, min: 0, default: 0 },
      tax_amount: { type: Number, required: true, min: 0, default: 0 },
      discount_amount: { type: Number, required: true, min: 0, default: 0 },
      total_amount: { type: Number, required: true, min: 0 },
    },
    payment_method: {
      type: String,
      enum: ["COD", "ONLINE", "WALLET"],
      default: "COD",
    },
    payment_status: {
      type: String,
      enum: ["PENDING", "PAID", "FAILED", "REFUND_PENDING", "REFUNDED"],
      default: "PENDING",
      index: true,
    },
    razorpay: {
      order_id: { type: String, default: null, index: true },
      payment_id: { type: String, default: null },
      signature: { type: String, default: null },
      last_error: { type: String, default: null },
    },
    order_status: {
      type: String,
      enum: [
        "PLACED",
        "CONFIRMED",
        "SHIPPED",
        "OUT_FOR_DELIVERY",
        "DELIVERED",
        "RETURNED",
        "CANCELLED",
      ],
      default: "PLACED",
      index: true,
    },
    stock_deducted: {
      type: Boolean,
      default: false,
    },
    stock_restored: {
      type: Boolean,
      default: false,
    },
    wallet_applied_paise: {
      type: Number,
      default: 0,
      min: 0,
    },
    wallet_deducted: {
      type: Boolean,
      default: false,
    },
    wallet_refunded: {
      type: Boolean,
      default: false,
    },
    wallet_refunded_paise: {
      type: Number,
      default: 0,
      min: 0,
    },
    wallet_refunded_at: {
      type: Date,
      default: null,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 300,
      default: "",
    },
    cancelled_reason: {
      type: String,
      trim: true,
      default: "",
    },
    return_request: {
      status: {
        type: String,
        enum: ["NONE", "REQUESTED", "APPROVED", "REJECTED", "COMPLETED"],
        default: "NONE",
      },
      type: {
        type: String,
        enum: ["RETURN", "REPLACEMENT"],
        default: "RETURN",
      },
      reason: { type: String, trim: true, default: "" },
      requested_at: { type: Date, default: null },
      resolved_at: { type: Date, default: null },
    },
    tracking: {
      carrier: { type: String, trim: true, default: "" },
      tracking_number: { type: String, trim: true, default: "" },
      updated_at: { type: Date, default: null },
    },
    status_history: {
      type: [statusHistorySchema],
      default: [],
    },
    delivered_at: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
  }
);

export default mongoose.model("Order", orderSchema);