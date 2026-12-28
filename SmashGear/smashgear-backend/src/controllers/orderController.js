import mongoose from "mongoose";
import Order from "../models/Order.js";
import Cart from "../models/Cart.js";
import Product from "../models/Product.js";
import Address from "../models/Address.js";
import Coupon from "../models/Coupon.js";
import CouponUsage from "../models/CouponUsage.js";
import User from "../models/User.js";
import { calculateCouponDiscountPaise } from "./couponController.js";
import { AppError } from "../utils/AppError.js";
import { streamOrderInvoicePdf } from "../utils/invoicePdf.js";

const MAX_QTY_PER_ITEM = 10;
const ALLOWED_PAYMENT_METHODS = ["COD", "ONLINE"];

const ALLOWED_ORDER_STATUSES = [
  "PLACED",
  "CONFIRMED",
  "SHIPPED",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "RETURNED",
  "CANCELLED",
];

// Strict step-by-step fulfillment transitions (no PLACED -> DELIVERED jump)
const ALLOWED_TRANSITIONS = {
  PLACED: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["SHIPPED", "CANCELLED"],
  SHIPPED: ["OUT_FOR_DELIVERY"],
  OUT_FOR_DELIVERY: ["DELIVERED"],
  DELIVERED: ["RETURNED"],
  RETURNED: [],
  CANCELLED: [],
};

const generateOrderNumber = () => {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const randomPart = Math.floor(100000 + Math.random() * 900000);
  return `SG-${datePart}-${randomPart}`;
};

const isProductPurchasable = (product) =>
  Boolean(
    product &&
      product.is_active !== false &&
      product.is_published !== false &&
      product.is_deleted !== true
  );

const isShoeProductDoc = (product) => {
  if (!product) return false;
  const prodName = String(product.name || "").toLowerCase();
  const brandName = String(product.brand || "").toLowerCase();
  const hasShoeSizes =
    Array.isArray(product.shoe_sizes) && product.shoe_sizes.length > 0;
  const hasSizeLabel = Boolean(product.specs?.size_label);

  return (
    Boolean(product.is_shoe) ||
    hasShoeSizes ||
    hasSizeLabel ||
    prodName.includes("shoe") ||
    prodName.includes("footwear") ||
    brandName.includes("shoe")
  );
};

const normalizeShoeSize = (val) => {
  if (typeof val !== "string") return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
};

const appendHistory = (order, status, note, userId = null) => {
  if (!Array.isArray(order.status_history)) {
    order.status_history = [];
  }
  order.status_history.push({
    status,
    note,
    changed_by: userId,
    changed_at: new Date(),
  });
};

// Atomic/idempotent stock restoration so duplicate retries never double-increment
const restoreStockOnce = async (order) => {
  if (!order.stock_deducted || order.stock_restored) {
    return;
  }

  const claimed = await Order.findOneAndUpdate(
    { _id: order._id, stock_deducted: true, stock_restored: false },
    { $set: { stock_restored: true } },
    { new: true }
  );

  if (!claimed) {
    return;
  }

  await Promise.all(
    order.items.map((item) =>
      Product.findByIdAndUpdate(item.product_id, {
        $inc: { stock: item.quantity },
      })
    )
  );

  order.stock_restored = true;
};

// Idempotently release a consumed coupon when an order is cancelled
const releaseCouponUsageOnce = async (order) => {
  if (!order?.coupon_id) return false;

  const deletedUsage = await CouponUsage.findOneAndDelete({
    order_id: order._id,
    coupon_id: order.coupon_id,
  });

  if (!deletedUsage) return false;

  await Coupon.findOneAndUpdate(
    { _id: order.coupon_id, used_count: { $gt: 0 } },
    { $inc: { used_count: -1 } }
  );

  return true;
};

// Atomic/idempotent wallet refund credit for paid orders (returns & cancellations)
const creditOrderRefundToWalletOnce = async (order, actorId = null) => {
  const paymentStatus = String(order?.payment_status || "").toUpperCase();
  if (!["PAID", "REFUND_PENDING"].includes(paymentStatus)) {
    return { credited: false, amountPaise: 0 };
  }

  const refundRupees = Number(
    order?.pricing?.total_amount ?? order?.total_amount ?? 0
  );
  const refundPaise = Math.max(0, Math.round(refundRupees * 100));
  if (refundPaise <= 0) {
    return { credited: false, amountPaise: 0 };
  }

  const claimed = await Order.findOneAndUpdate(
    { _id: order._id, wallet_refunded: { $ne: true } },
    {
      $set: {
        wallet_refunded: true,
        wallet_refunded_paise: refundPaise,
        wallet_refunded_at: new Date(),
      },
    },
    { new: true }
  );

  if (!claimed) {
    return { credited: false, amountPaise: 0 };
  }

  const ownerId =
    typeof order.user_id === "object" && order.user_id?._id
      ? order.user_id._id
      : order.user_id;

  await User.findByIdAndUpdate(ownerId, {
    $inc: { wallet_balance_paise: refundPaise },
  });

  order.wallet_refunded = true;
  order.wallet_refunded_paise = refundPaise;
  order.payment_status = "REFUNDED";

  appendHistory(
    order,
    "REFUNDED_TO_WALLET",
    `₹${(refundPaise / 100).toFixed(2)} credited to customer wallet.`,
    actorId
  );

  return { credited: true, amountPaise: refundPaise };
};

const findAuthorizedOrder = async (orderId, user, populateUser = false) => {
  if (!mongoose.Types.ObjectId.isValid(orderId)) {
    throw new AppError("Invalid order ID.", 400);
  }

  const query = Order.findById(orderId);
  if (populateUser) {
    query.populate("user_id", "full_name email phone");
  }

  const order = await query;
  if (!order) {
    throw new AppError("Order not found.", 404);
  }

  const ownerId =
    typeof order.user_id === "object" && order.user_id?._id
      ? order.user_id._id.toString()
      : order.user_id.toString();

  const isOwner = ownerId === user._id.toString();
  if (!isOwner && user.role !== "ADMIN") {
    throw new AppError("You do not have permission to access this order.", 403);
  }

  return order;
};

const evaluateCouponForOrder = async ({ couponCode, subtotal, userId }) => {
  const normalizedCode = String(couponCode || "").trim().toUpperCase();
  if (!normalizedCode) {
    return { coupon: null, discountPaise: 0 };
  }

  const eligibleSubtotalPaise = Math.round(Number(subtotal || 0) * 100);
  if (eligibleSubtotalPaise <= 0) {
    return { coupon: null, discountPaise: 0 };
  }

  const coupon = await Coupon.findOne({ code: normalizedCode });
  if (!coupon || !coupon.is_active) {
    throw new AppError("Invalid or inactive coupon code.", 400);
  }

  if (new Date() > new Date(coupon.expires_at)) {
    throw new AppError("This coupon has expired.", 400);
  }

  if (
    coupon.usage_limit_total !== null &&
    coupon.usage_limit_total !== undefined &&
    coupon.used_count >= coupon.usage_limit_total
  ) {
    throw new AppError("This coupon has reached its total usage limit.", 400);
  }

  if (eligibleSubtotalPaise < coupon.min_order_paise) {
    const minRupees = (coupon.min_order_paise / 100).toFixed(0);
    throw new AppError(
      `Minimum order amount of ₹${minRupees} is required for this coupon.`,
      400
    );
  }

  const userUsageCount = await CouponUsage.countDocuments({
    coupon_id: coupon._id,
    user_id: userId,
  });

  if (userUsageCount >= coupon.usage_limit_per_user) {
    throw new AppError(
      "You have already reached the usage limit for this coupon.",
      400
    );
  }

  const discountPaise = calculateCouponDiscountPaise(
    coupon,
    eligibleSubtotalPaise
  );

  return { coupon, discountPaise };
};

// POST /api/orders/checkout
export const placeOrder = async (req, res, next) => {
  const deductedItems = [];

  try {
    const {
      address_id,
      payment_method = "COD",
      notes = "",
      coupon_code = "",
    } = req.body;

    if (!ALLOWED_PAYMENT_METHODS.includes(payment_method)) {
      throw new AppError("Invalid payment method. Use COD or ONLINE.", 400);
    }

    if (payment_method === "ONLINE") {
      throw new AppError(
        "Use Razorpay order creation and verification endpoints for ONLINE payments.",
        400
      );
    }

    let address = null;
    if (address_id) {
      if (!mongoose.Types.ObjectId.isValid(address_id)) {
        throw new AppError("Invalid address ID.", 400);
      }
      address = await Address.findOne({
        _id: address_id,
        user_id: req.user._id,
      });
    } else {
      address = await Address.findOne({
        user_id: req.user._id,
        is_default: true,
      });
    }

    if (!address) {
      throw new AppError(
        "Shipping address not found. Please add or select a valid address.",
        400
      );
    }

    const cart = await Cart.findOne({ user_id: req.user._id }).populate(
      "items.product_id"
    );

    if (!cart || cart.items.length === 0) {
      throw new AppError("Your cart is empty.", 400);
    }

    const orderItems = [];
    let subtotal = 0;

    for (const item of cart.items) {
      const product = item.product_id;

      if (!isProductPurchasable(product)) {
        throw new AppError(
          "One or more items in your cart are unavailable or have been removed.",
          400
        );
      }

      const itemShoeSize = normalizeShoeSize(item.shoe_size);
      if (isShoeProductDoc(product) && !itemShoeSize) {
        throw new AppError(
          `Please select a shoe size for "${product.name}" before checking out.`,
          400
        );
      }

      if (item.quantity < 1 || item.quantity > MAX_QTY_PER_ITEM) {
        throw new AppError(
          `Invalid quantity for "${product.name}". Maximum ${MAX_QTY_PER_ITEM} allowed per item.`,
          400
        );
      }

      const liveStock = Number(product.stock || 0);
      if (liveStock < item.quantity) {
        throw new AppError(
          `Insufficient stock for "${product.name}". Only ${liveStock} left.`,
          400
        );
      }

      const basePrice = Number(product.price || 0);
      const hasDiscount =
        product.discount_price !== null &&
        product.discount_price !== undefined &&
        Number(product.discount_price) < basePrice;
      const unitPrice = hasDiscount ? Number(product.discount_price) : basePrice;

      const lineTotal = unitPrice * item.quantity;
      subtotal += lineTotal;

      orderItems.push({
        product_id: product._id,
        name: product.name,
        brand: product.brand,
        image: product.images?.[0] || "",
        unit_price: unitPrice,
        quantity: item.quantity,
        shoe_size: itemShoeSize,
        string_tension_lbs: item.string_tension_lbs || null,
        line_total: lineTotal,
      });
    }

    const { coupon: appliedCoupon, discountPaise: couponDiscountPaise } =
      await evaluateCouponForOrder({
        couponCode: coupon_code,
        subtotal,
        userId: req.user._id,
      });

    for (const item of orderItems) {
      const updated = await Product.findOneAndUpdate(
        {
          _id: item.product_id,
          is_active: { $ne: false },
          is_published: { $ne: false },
          is_deleted: { $ne: true },
          stock: { $gte: item.quantity },
        },
        { $inc: { stock: -item.quantity } },
        { new: true }
      );

      if (!updated) {
        throw new AppError(
          `Stock or availability changed while processing "${item.name}". Please review your cart.`,
          409
        );
      }

      deductedItems.push({
        product_id: item.product_id,
        quantity: item.quantity,
      });
    }

    const couponDiscountRupees = couponDiscountPaise / 100;
    const discountedSubtotal = Math.max(0, subtotal - couponDiscountRupees);
    const shippingFee = discountedSubtotal >= 1500 ? 0 : 99;
    const totalAmount = discountedSubtotal + shippingFee;

    let order = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        order = await Order.create({
          order_number: generateOrderNumber(),
          user_id: req.user._id,
          items: orderItems,
          shipping_address: {
            full_name: address.full_name,
            phone: address.phone,
            address_line1: address.address_line1,
            address_line2: address.address_line2 || "",
            city: address.city,
            state: address.state,
            postal_code:
              address.postal_code || address.pincode || address.zip_code,
            country: address.country || "India",
            label: address.label || "HOME",
          },
          coupon_id: appliedCoupon?._id || null,
          coupon_code_snapshot: appliedCoupon?.code || null,
          coupon_discount_paise: couponDiscountPaise,
          pricing: {
            subtotal,
            coupon_discount: couponDiscountRupees,
            discount_amount: couponDiscountRupees,
            shipping_fee: shippingFee,
            total_amount: totalAmount,
          },
          payment_method: "COD",
          payment_status: "PENDING",
          order_status: "CONFIRMED",
          stock_deducted: true,
          stock_restored: false,
          wallet_refunded: false,
          notes: String(notes).trim().slice(0, 300),
          status_history: [
            {
              status: "CONFIRMED",
              note: "COD order placed and confirmed.",
              changed_by: req.user._id,
            },
          ],
        });
        break;
      } catch (err) {
        if (err?.code === 11000 && attempt < 2) {
          continue;
        }
        throw err;
      }
    }

    if (appliedCoupon && couponDiscountPaise > 0) {
      await CouponUsage.create({
        coupon_id: appliedCoupon._id,
        user_id: req.user._id,
        order_id: order._id,
        discount_applied_paise: couponDiscountPaise,
        used_at: new Date(),
      });

      await Coupon.findByIdAndUpdate(appliedCoupon._id, {
        $inc: { used_count: 1 },
      });
    }

    if (cart.applied_coupon_id) {
      cart.applied_coupon_id = null;
    }
    cart.items = [];
    await cart.save();

    return res.status(201).json({
      success: true,
      message: "Order placed successfully.",
      order,
    });
  } catch (err) {
    if (deductedItems.length > 0) {
      await Promise.all(
        deductedItems.map((d) =>
          Product.findByIdAndUpdate(d.product_id, {
            $inc: { stock: d.quantity },
          })
        )
      );
    }
    next(err);
  }
};

// GET /api/orders/my
export const getMyOrders = async (req, res, next) => {
  try {
    const { search = "", status = "" } = req.query;
    const filter = { user_id: req.user._id };

    if (status) {
      filter.order_status = String(status).toUpperCase();
    }

    if (String(search).trim()) {
      const term = String(search).trim();
      filter.$or = [
        { order_number: { $regex: term, $options: "i" } },
        { "items.name": { $regex: term, $options: "i" } },
        { "items.brand": { $regex: term, $options: "i" } },
      ];
    }

    const orders = await Order.find(filter).sort({ created_at: -1 });

    return res.status(200).json({
      success: true,
      count: orders.length,
      orders,
    });
  } catch (err) {
    next(err);
  }
};

// GET /api/orders/:id
export const getOrderById = async (req, res, next) => {
  try {
    const order = await findAuthorizedOrder(req.params.id, req.user, true);
    return res.status(200).json({
      success: true,
      order,
    });
  } catch (err) {
    next(err);
  }
};

// GET /api/orders/:id/invoice
export const downloadOrderInvoice = async (req, res, next) => {
  try {
    const order = await findAuthorizedOrder(req.params.id, req.user, true);
    if (res.headersSent) return;
    streamOrderInvoicePdf(order, res);
  } catch (err) {
    if (!res.headersSent) {
      next(err);
    }
  }
};

// PATCH /api/orders/:id/cancel
export const cancelOrder = async (req, res, next) => {
  try {
    const { id } = req.params;
    const reason =
      String(req.body?.reason || "").trim().slice(0, 250) ||
      "Cancelled by customer";

    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError("Invalid order ID.", 400);
    }

    const order = await Order.findOne({ _id: id, user_id: req.user._id });
    if (!order) {
      throw new AppError("Order not found.", 404);
    }

    if (order.order_status === "CANCELLED") {
      return res.status(200).json({
        success: true,
        message: "Order is already cancelled.",
        order,
      });
    }

    if (!["PLACED", "CONFIRMED"].includes(order.order_status)) {
      throw new AppError(
        `Order cannot be cancelled once it is ${order.order_status}.`,
        400
      );
    }

    order.order_status = "CANCELLED";
    order.cancelled_reason = reason;

    appendHistory(
      order,
      "CANCELLED",
      `Cancelled by customer (${reason})`,
      req.user._id
    );

    await restoreStockOnce(order);
    const couponReleased = await releaseCouponUsageOnce(order);
    const refundResult = await creditOrderRefundToWalletOnce(
      order,
      req.user._id
    );

    await order.save();

    const parts = ["Order cancelled", "stock restored"];
    if (couponReleased) parts.push("coupon usage released");
    if (refundResult.credited) parts.push("refund credited to wallet");

    return res.status(200).json({
      success: true,
      message: `${parts.join(", ")}.`,
      order,
    });
  } catch (err) {
    next(err);
  }
};

// PATCH /api/orders/:id/return
export const requestOrderReturn = async (req, res, next) => {
  try {
    const { id } = req.params;
    const reason = String(req.body?.reason || "").trim();
    const type =
      String(req.body?.type || "RETURN").toUpperCase() === "REPLACEMENT"
        ? "REPLACEMENT"
        : "RETURN";
    const preferred_shoe_size = req.body?.preferred_shoe_size
      ? String(req.body.preferred_shoe_size).trim()
      : null;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError("Invalid order ID.", 400);
    }

    if (!reason) {
      throw new AppError("Return/replacement reason is mandatory.", 400);
    }

    const order = await Order.findOne({ _id: id, user_id: req.user._id });
    if (!order) {
      throw new AppError("Order not found.", 404);
    }

    if (order.order_status !== "DELIVERED") {
      throw new AppError(
        "Return or replacement requests are only allowed for delivered orders.",
        400
      );
    }

    if (order.return_request?.status && order.return_request.status !== "NONE") {
      throw new AppError(
        `A request is already ${order.return_request.status} for this order.`,
        400
      );
    }

    order.return_request = {
      status: "REQUESTED",
      type,
      reason,
      preferred_shoe_size,
      requested_at: new Date(),
      resolved_at: null,
    };

    appendHistory(
      order,
      type === "REPLACEMENT" ? "REPLACEMENT_REQUESTED" : "RETURN_REQUESTED",
      `Customer requested ${type.toLowerCase()}: ${reason}`,
      req.user._id
    );

    await order.save();

    return res.status(200).json({
      success: true,
      message: `${type === "REPLACEMENT" ? "Replacement" : "Return"} request submitted.`,
      order,
    });
  } catch (err) {
    next(err);
  }
};

// GET /api/orders (Admin)
export const getAllOrders = async (req, res, next) => {
  try {
    const {
      status,
      payment_status,
      include_failed = "false",
      search = "",
      sort = "-created_at",
      page = 1,
      limit = 20,
    } = req.query;

    const filter = {};

    if (status) {
      filter.order_status = String(status).toUpperCase();
    }

    if (payment_status) {
      filter.payment_status = String(payment_status).toUpperCase();
    } else if (String(include_failed).toLowerCase() !== "true") {
      filter.$nor = [{ payment_method: "ONLINE", payment_status: "FAILED" }];
    }

    if (String(search).trim()) {
      const term = String(search).trim();
      const searchCond = {
        $or: [
          { order_number: { $regex: term, $options: "i" } },
          { "shipping_address.full_name": { $regex: term, $options: "i" } },
          { "shipping_address.phone": { $regex: term, $options: "i" } },
          { "items.name": { $regex: term, $options: "i" } },
        ],
      };
      if (filter.$nor) {
        filter.$and = [{ $nor: filter.$nor }, searchCond];
        delete filter.$nor;
      } else {
        Object.assign(filter, searchCond);
      }
    }

    const sortMap = {
      "-created_at": { created_at: -1 },
      created_at: { created_at: 1 },
      "-total_amount": { "pricing.total_amount": -1 },
      total_amount: { "pricing.total_amount": 1 },
    };
    const sortSpec = sortMap[String(sort)] || { created_at: -1 };

    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(100, Math.max(1, Number(limit) || 20));
    const skip = (pageNum - 1) * limitNum;

    const [orders, total] = await Promise.all([
      Order.find(filter)
        .populate("user_id", "full_name email phone")
        .sort(sortSpec)
        .skip(skip)
        .limit(limitNum),
      Order.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      total,
      page: pageNum,
      pages: Math.max(1, Math.ceil(total / limitNum)),
      orders,
    });
  } catch (err) {
    next(err);
  }
};

// PATCH /api/orders/:id/status (Admin)
export const updateOrderStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { order_status, payment_status, note = "" } = req.body || {};

    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError("Invalid order ID.", 400);
    }

    const order = await Order.findById(id);
    if (!order) {
      throw new AppError("Order not found.", 404);
    }

    if (["CANCELLED", "RETURNED"].includes(order.order_status)) {
      throw new AppError(
        `${order.order_status} orders cannot be updated.`,
        400
      );
    }

    if (order_status) {
      const nextStatus = String(order_status).toUpperCase();
      if (!ALLOWED_ORDER_STATUSES.includes(nextStatus)) {
        throw new AppError("Invalid order status.", 400);
      }

      if (nextStatus !== order.order_status) {
        const permitted = ALLOWED_TRANSITIONS[order.order_status] || [];
        if (!permitted.includes(nextStatus)) {
          throw new AppError(
            `Invalid status transition from ${order.order_status} to ${nextStatus}.`,
            400
          );
        }

        if (nextStatus === "CANCELLED") {
          await restoreStockOnce(order);
          await releaseCouponUsageOnce(order);
          await creditOrderRefundToWalletOnce(order, req.user._id);
        }

        if (nextStatus === "RETURNED") {
          order.return_request = {
            ...(order.return_request || {}),
            status: "COMPLETED",
            reason:
              order.return_request?.reason ||
              String(note).trim() ||
              "Returned item received by store.",
            requested_at: order.return_request?.requested_at || new Date(),
            resolved_at: new Date(),
          };
          await restoreStockOnce(order);
          if (order.return_request?.type !== "REPLACEMENT") {
            await creditOrderRefundToWalletOnce(order, req.user._id);
          }
        }

        order.order_status = nextStatus;
        if (nextStatus === "DELIVERED") {
          order.delivered_at = new Date();
          if (order.payment_method === "COD") {
            order.payment_status = "PAID";
          }
        }

        appendHistory(
          order,
          nextStatus,
          String(note).trim() || `Order status updated to ${nextStatus}.`,
          req.user._id
        );
      }
    }

    if (payment_status) {
      order.payment_status = String(payment_status).toUpperCase();
      appendHistory(
        order,
        order.order_status,
        `Payment status updated to ${order.payment_status}.`,
        req.user._id
      );
    }

    await order.save();

    return res.status(200).json({
      success: true,
      message: "Order updated successfully.",
      order,
    });
  } catch (err) {
    next(err);
  }
};

// PATCH /api/orders/:id/tracking (Admin)
export const updateOrderTracking = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError("Invalid order ID.", 400);
    }

    const carrier = String(req.body?.carrier || "").trim();
    const trackingNumber = String(req.body?.tracking_number || "")
      .trim()
      .toUpperCase();

    if (!trackingNumber) {
      throw new AppError("Tracking number is required.", 400);
    }

    const order = await Order.findById(id);
    if (!order) {
      throw new AppError("Order not found.", 404);
    }

    order.tracking = {
      carrier,
      tracking_number: trackingNumber,
      updated_at: new Date(),
    };

    appendHistory(
      order,
      order.order_status,
      `Tracking updated: ${carrier ? `${carrier} · ` : ""}${trackingNumber}`,
      req.user._id
    );

    await order.save();

    return res.status(200).json({
      success: true,
      message: "Tracking details updated.",
      order,
    });
  } catch (err) {
    next(err);
  }
};

// PATCH /api/orders/:id/refund-wallet (Admin)
export const refundOrderToWallet = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError("Invalid order ID.", 400);
    }

    const order = await Order.findById(id);
    if (!order) {
      throw new AppError("Order not found.", 404);
    }

    if (!["CANCELLED", "RETURNED"].includes(order.order_status)) {
      throw new AppError(
        "Wallet refund is only allowed for CANCELLED or RETURNED orders.",
        400
      );
    }

    if (order.order_status === "RETURNED" && order.return_request?.type === "REPLACEMENT") {
      throw new AppError(
        "Replacement orders are not eligible for wallet refund.",
        400
      );
    }

    const result = await creditOrderRefundToWalletOnce(order, req.user._id);
    await order.save();

    return res.status(200).json({
      success: true,
      message: result.credited
        ? "Refund credited to customer Court Wallet."
        : "Wallet refund already processed or not applicable.",
      order,
    });
  } catch (err) {
    next(err);
  }
};

// PATCH /api/orders/:id/return-review (Admin)
export const reviewReturnRequest = async (req, res, next) => {
  try {
    const { id } = req.params;
    const action = String(req.body?.action || "").toUpperCase();

    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError("Invalid order ID.", 400);
    }

    if (!["APPROVE", "REJECT", "COMPLETE"].includes(action)) {
      throw new AppError(
        "Action must be APPROVE, REJECT, or COMPLETE.",
        400
      );
    }

    const order = await Order.findById(id);
    if (!order) {
      throw new AppError("Order not found.", 404);
    }

    const currentReturnStatus = order.return_request?.status || "NONE";
    const reqType = String(order.return_request?.type || "RETURN").toUpperCase();

    if (action === "APPROVE") {
      if (currentReturnStatus !== "REQUESTED") {
        throw new AppError("No pending return request to approve.", 400);
      }
      order.return_request.status = "APPROVED";
      order.return_request.resolved_at = new Date();
      appendHistory(
        order,
        reqType === "REPLACEMENT" ? "REPLACEMENT_APPROVED" : "RETURN_APPROVED",
        `${reqType} request approved. Awaiting returned item receipt.`,
        req.user._id
      );
    } else if (action === "REJECT") {
      if (currentReturnStatus !== "REQUESTED") {
        throw new AppError("No pending return request to reject.", 400);
      }
      order.return_request.status = "REJECTED";
      order.return_request.resolved_at = new Date();
      appendHistory(
        order,
        reqType === "REPLACEMENT" ? "REPLACEMENT_REJECTED" : "RETURN_REJECTED",
        `${reqType} request rejected.`,
        req.user._id
      );
    } else if (action === "COMPLETE") {
      if (!["APPROVED", "REQUESTED"].includes(currentReturnStatus)) {
        throw new AppError(
          "Return must be approved before marking as returned.",
          400
        );
      }
      order.return_request.status = "COMPLETED";
      order.return_request.resolved_at = new Date();
      order.order_status = "RETURNED";
      await restoreStockOnce(order);

      if (reqType !== "REPLACEMENT") {
        await creditOrderRefundToWalletOnce(order, req.user._id);
      }

      appendHistory(
        order,
        "RETURNED",
        reqType === "REPLACEMENT"
          ? "Replacement completed and original item received."
          : "Returned item received, marked as RETURNED, stock restored, and wallet refunded.",
        req.user._id
      );
    }

    await order.save();

    return res.status(200).json({
      success: true,
      message: `${reqType} ${order.return_request.status.toLowerCase()}.`,
      order,
    });
  } catch (err) {
    next(err);
  }
};