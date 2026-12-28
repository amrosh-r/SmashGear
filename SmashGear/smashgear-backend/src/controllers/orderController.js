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
const ALLOWED_PAYMENT_METHODS = ["COD", "ONLINE", "WALLET"];
const CANCEL_WINDOW_DAYS = 2;
const CANCEL_WINDOW_MS = CANCEL_WINDOW_DAYS * 24 * 60 * 60 * 1000;

const ALLOWED_ORDER_STATUSES = [
  "PLACED",
  "CONFIRMED",
  "SHIPPED",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "RETURNED",
  "CANCELLED",
];

// Cancellable only before shipping (PLACED / CONFIRMED)
const ALLOWED_TRANSITIONS = {
  PLACED: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["SHIPPED", "CANCELLED"],
  SHIPPED: ["OUT_FOR_DELIVERY"],
  OUT_FOR_DELIVERY: ["DELIVERED"],
  DELIVERED: ["RETURNED"],
  RETURNED: [],
  CANCELLED: [],
};

const FAILED_ONLINE_FILTER = {
  payment_method: "ONLINE",
  payment_status: "FAILED",
};

const generateOrderNumber = () => {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const randomPart = Math.floor(100000 + Math.random() * 900000);
  return `SG-${datePart}-${randomPart}`;
};

const generateTrackingNumber = (carrier = "Delhivery") => {
  const prefix =
    String(carrier || "SGX")
      .replace(/[^A-Za-z]/g, "")
      .slice(0, 3)
      .toUpperCase() || "SGX";
  const stamp = Date.now().toString().slice(-6);
  const rand = Math.floor(100000 + Math.random() * 900000);
  return `${prefix}${stamp}${rand}IN`;
};

const isProductPurchasable = (p) =>
  Boolean(
    p && p.is_active !== false && p.is_published !== false && p.is_deleted !== true
  );

const isShoeProductDoc = (p) => {
  if (!p) return false;
  const text = `${p.name || ""} ${p.brand || ""}`.toLowerCase();
  return Boolean(
    p.is_shoe ||
      p.shoe_sizes?.length ||
      p.specs?.size_label ||
      text.includes("shoe") ||
      text.includes("footwear")
  );
};

const normalizeShoeSize = (val) =>
  typeof val === "string" && val.trim() ? val.trim() : null;

const appendHistory = (order, status, note, userId = null) => {
  order.status_history = order.status_history || [];
  order.status_history.push({
    status,
    note,
    changed_by: userId,
    changed_at: new Date(),
  });
};

const findOrderOrThrow = async (id, filterExtra = {}) => {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError("Invalid order ID.", 400);
  }
  const order = await Order.findOne({ _id: id, ...filterExtra });
  if (!order) throw new AppError("Order not found.", 404);
  return order;
};

const findAuthorizedOrder = async (orderId, user, populateUser = false) => {
  const order = await findOrderOrThrow(orderId);
  if (populateUser) {
    await order.populate("user_id", "full_name email phone");
  }
  const ownerId =
    typeof order.user_id === "object" && order.user_id?._id
      ? order.user_id._id.toString()
      : order.user_id.toString();

  if (ownerId !== user._id.toString() && user.role !== "ADMIN") {
    throw new AppError("You do not have permission to access this order.", 403);
  }
  return order;
};

const restoreStockOnce = async (order) => {
  if (!order.stock_deducted || order.stock_restored) return;
  const claimed = await Order.findOneAndUpdate(
    { _id: order._id, stock_deducted: true, stock_restored: false },
    { $set: { stock_restored: true } },
    { new: true }
  );
  if (!claimed) return;

  await Promise.all(
    order.items.map((item) =>
      Product.findByIdAndUpdate(item.product_id, { $inc: { stock: item.quantity } })
    )
  );
  order.stock_restored = true;
};

const releaseCouponUsageOnce = async (order) => {
  if (!order?.coupon_id) return false;
  const deleted = await CouponUsage.findOneAndDelete({
    order_id: order._id,
    coupon_id: order.coupon_id,
  });
  if (!deleted) return false;

  await Coupon.findOneAndUpdate(
    { _id: order.coupon_id, used_count: { $gt: 0 } },
    { $inc: { used_count: -1 } }
  );
  return true;
};

const creditOrderRefundToWalletOnce = async (order, actorId = null) => {
  const paymentStatus = String(order?.payment_status || "").toUpperCase();
  if (!["PAID", "REFUND_PENDING"].includes(paymentStatus)) {
    return { credited: false, amountPaise: 0, walletBalancePaise: null };
  }

  const refundRupees = Number(
    order?.pricing?.total_amount ??
      order?.total_amount ??
      (Number(order?.total_amount_paise || 0) / 100) ??
      0
  );
  const refundPaise = Math.max(0, Math.round(refundRupees * 100));
  if (refundPaise <= 0) {
    return { credited: false, amountPaise: 0, walletBalancePaise: null };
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
    return { credited: false, amountPaise: 0, walletBalancePaise: null };
  }

  const ownerId =
    typeof order.user_id === "object" && order.user_id?._id
      ? order.user_id._id
      : order.user_id;

  const updatedUser = await User.findByIdAndUpdate(
    ownerId,
    { $inc: { wallet_balance_paise: refundPaise } },
    { new: true }
  );

  if (!updatedUser) {
    await Order.findByIdAndUpdate(order._id, {
      $set: {
        wallet_refunded: false,
        wallet_refunded_paise: 0,
        wallet_refunded_at: null,
      },
    });
    throw new AppError("Customer account not found for wallet refund.", 404);
  }

  order.wallet_refunded = true;
  order.wallet_refunded_paise = refundPaise;
  order.payment_status = "REFUNDED";

  appendHistory(
    order,
    "REFUNDED_TO_WALLET",
    `₹${(refundPaise / 100).toFixed(2)} credited to customer wallet.`,
    actorId
  );

  return {
    credited: true,
    amountPaise: refundPaise,
    walletBalancePaise: updatedUser.wallet_balance_paise ?? null,
  };
};

const evaluateCouponForOrder = async ({ couponCode, subtotal, userId }) => {
  const code = String(couponCode || "").trim().toUpperCase();
  const subtotalPaise = Math.round(Number(subtotal || 0) * 100);
  if (!code || subtotalPaise <= 0) return { coupon: null, discountPaise: 0 };

  const coupon = await Coupon.findOne({ code });
  if (!coupon || !coupon.is_active) {
    throw new AppError("Invalid or inactive coupon code.", 400);
  }
  if (new Date() > new Date(coupon.expires_at)) {
    throw new AppError("This coupon has expired.", 400);
  }
  if (
    coupon.usage_limit_total != null &&
    coupon.used_count >= coupon.usage_limit_total
  ) {
    throw new AppError("This coupon has reached its total usage limit.", 400);
  }
  if (subtotalPaise < coupon.min_order_paise) {
    throw new AppError(
      `Minimum order amount of ₹${(coupon.min_order_paise / 100).toFixed(0)} is required for this coupon.`,
      400
    );
  }

  const userUses = await CouponUsage.countDocuments({
    coupon_id: coupon._id,
    user_id: userId,
  });
  if (userUses >= coupon.usage_limit_per_user) {
    throw new AppError(
      "You have already reached the usage limit for this coupon.",
      400
    );
  }

  return {
    coupon,
    discountPaise: calculateCouponDiscountPaise(coupon, subtotalPaise),
  };
};

// POST /api/orders/checkout
export const placeOrder = async (req, res, next) => {
  const deductedItems = [];
  let walletDeductedPaise = 0;

  try {
    const {
      address_id,
      payment_method = "COD",
      notes = "",
      coupon_code = "",
    } = req.body;

    const normalizedMethod = String(payment_method || "COD").toUpperCase();

    if (!ALLOWED_PAYMENT_METHODS.includes(normalizedMethod)) {
      throw new AppError("Invalid payment method. Use COD, ONLINE, or WALLET.", 400);
    }
    if (normalizedMethod === "ONLINE") {
      throw new AppError(
        "Use Razorpay order creation and verification endpoints for ONLINE payments.",
        400
      );
    }

    const address = address_id
      ? await Address.findOne({
          _id: mongoose.Types.ObjectId.isValid(address_id) ? address_id : null,
          user_id: req.user._id,
        })
      : await Address.findOne({ user_id: req.user._id, is_default: true });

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

      const shoeSize = normalizeShoeSize(item.shoe_size);
      if (isShoeProductDoc(product) && !shoeSize) {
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
      if (Number(product.stock || 0) < item.quantity) {
        throw new AppError(
          `Insufficient stock for "${product.name}". Only ${product.stock || 0} left.`,
          400
        );
      }

      const basePrice = Number(product.price || 0);
      const unitPrice =
        product.discount_price != null && Number(product.discount_price) < basePrice
          ? Number(product.discount_price)
          : basePrice;
      const lineTotal = unitPrice * item.quantity;
      subtotal += lineTotal;

      orderItems.push({
        product_id: product._id,
        name: product.name,
        brand: product.brand,
        image: product.images?.[0] || "",
        unit_price: unitPrice,
        quantity: item.quantity,
        shoe_size: shoeSize,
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

    const couponDiscountRupees = couponDiscountPaise / 100;
    const discountedSubtotal = Math.max(0, subtotal - couponDiscountRupees);
    const shippingFee = discountedSubtotal >= 1500 ? 0 : 99;
    const totalAmount = discountedSubtotal + shippingFee;
    const totalPaise = Math.max(0, Math.round(totalAmount * 100));

    // If WALLET, atomically deduct balance before deducting stock
    if (normalizedMethod === "WALLET") {
      if (totalPaise <= 0) {
        throw new AppError("Invalid order total for wallet payment.", 400);
      }
      const walletUpdated = await User.findOneAndUpdate(
        { _id: req.user._id, wallet_balance_paise: { $gte: totalPaise } },
        { $inc: { wallet_balance_paise: -totalPaise } },
        { new: true }
      );
      if (!walletUpdated) {
        throw new AppError(
          "Insufficient Court Wallet balance for this order.",
          400
        );
      }
      walletDeductedPaise = totalPaise;
    }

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
          `Stock changed while processing "${item.name}". Please review your cart.`,
          409
        );
      }
      deductedItems.push({ product_id: item.product_id, quantity: item.quantity });
    }

    const isWallet = normalizedMethod === "WALLET";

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
          payment_method: isWallet ? "WALLET" : "COD",
          payment_status: isWallet ? "PAID" : "PENDING",
          order_status: "CONFIRMED",
          stock_deducted: true,
          stock_restored: false,
          wallet_refunded: false,
          notes: String(notes).trim().slice(0, 300),
          status_history: [
            {
              status: "CONFIRMED",
              note: isWallet
                ? `Paid ₹${totalAmount.toFixed(2)} using Court Wallet.`
                : "COD order placed and confirmed.",
              changed_by: req.user._id,
            },
          ],
        });
        break;
      } catch (err) {
        if (err?.code === 11000 && attempt < 2) continue;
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
      await Coupon.findByIdAndUpdate(appliedCoupon._id, { $inc: { used_count: 1 } });
    }

    cart.applied_coupon_id = null;
    cart.items = [];
    await cart.save();

    return res.status(201).json({
      success: true,
      message: isWallet
        ? "Order placed and paid with Court Wallet."
        : "Order placed successfully.",
      order,
    });
  } catch (err) {
    if (walletDeductedPaise > 0) {
      await User.findByIdAndUpdate(req.user._id, {
        $inc: { wallet_balance_paise: walletDeductedPaise },
      }).catch(() => {});
    }
    if (deductedItems.length > 0) {
      await Promise.all(
        deductedItems.map((d) =>
          Product.findByIdAndUpdate(d.product_id, { $inc: { stock: d.quantity } })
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
    const andConditions = [
      { user_id: req.user._id },
      { $nor: [FAILED_ONLINE_FILTER] },
    ];

    if (status) andConditions.push({ order_status: String(status).toUpperCase() });
    if (String(search).trim()) {
      const term = String(search).trim();
      andConditions.push({
        $or: [
          { order_number: { $regex: term, $options: "i" } },
          { "items.name": { $regex: term, $options: "i" } },
          { "items.brand": { $regex: term, $options: "i" } },
        ],
      });
    }

    const orders = await Order.find({ $and: andConditions }).sort({
      created_at: -1,
    });
    return res.status(200).json({ success: true, count: orders.length, orders });
  } catch (err) {
    next(err);
  }
};

// GET /api/orders/:id
export const getOrderById = async (req, res, next) => {
  try {
    const order = await findAuthorizedOrder(req.params.id, req.user, true);
    return res.status(200).json({ success: true, order });
  } catch (err) {
    next(err);
  }
};

// GET /api/orders/:id/invoice
export const downloadOrderInvoice = async (req, res, next) => {
  try {
    const order = await findAuthorizedOrder(req.params.id, req.user, true);
    if (
      String(order.payment_method || "").toUpperCase() === "ONLINE" &&
      String(order.payment_status || "").toUpperCase() === "FAILED"
    ) {
      throw new AppError(
        "Invoice is not available for failed online payments.",
        400
      );
    }
    if (!res.headersSent) streamOrderInvoicePdf(order, res);
  } catch (err) {
    if (!res.headersSent) next(err);
  }
};

// PATCH /api/orders/:id/cancel
export const cancelOrder = async (req, res, next) => {
  try {
    const reason =
      String(req.body?.reason || "").trim().slice(0, 250) ||
      "Cancelled by customer";
    const order = await findOrderOrThrow(req.params.id, { user_id: req.user._id });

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

    const createdAtMs = new Date(order.created_at || order.createdAt || 0).getTime();
    if (createdAtMs > 0 && Date.now() - createdAtMs > CANCEL_WINDOW_MS) {
      throw new AppError(
        `Order cannot be cancelled after ${CANCEL_WINDOW_DAYS} days of placing the order.`,
        400
      );
    }

    const isRefundPending =
      String(order.payment_status || "").toUpperCase() === "PAID";

    order.order_status = "CANCELLED";
    order.cancelled_reason = reason;
    if (isRefundPending) order.payment_status = "REFUND_PENDING";

    appendHistory(
      order,
      "CANCELLED",
      isRefundPending
        ? `Cancelled by customer (${reason}). Refund pending admin approval.`
        : `Cancelled by customer (${reason})`,
      req.user._id
    );

    await restoreStockOnce(order);
    await releaseCouponUsageOnce(order);
    await order.save();

    return res.status(200).json({
      success: true,
      message: isRefundPending
        ? "Order cancelled. Once admin approves, the refund will be credited to your Court Wallet."
        : "Order cancelled successfully.",
      order,
    });
  } catch (err) {
    next(err);
  }
};

// PATCH /api/orders/:id/return
export const requestOrderReturn = async (req, res, next) => {
  try {
    const reason = String(req.body?.reason || "").trim();
    if (!reason) throw new AppError("Return/replacement reason is mandatory.", 400);

    const type =
      String(req.body?.type || "RETURN").toUpperCase() === "REPLACEMENT"
        ? "REPLACEMENT"
        : "RETURN";
    const order = await findOrderOrThrow(req.params.id, { user_id: req.user._id });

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
      preferred_shoe_size: req.body?.preferred_shoe_size
        ? String(req.body.preferred_shoe_size).trim()
        : null,
      requested_at: new Date(),
      resolved_at: null,
    };

    appendHistory(
      order,
      `${type}_REQUESTED`,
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
    if (status) filter.order_status = String(status).toUpperCase();
    if (payment_status) {
      filter.payment_status = String(payment_status).toUpperCase();
    } else if (String(include_failed).toLowerCase() !== "true") {
      filter.$nor = [FAILED_ONLINE_FILTER];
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

    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(100, Math.max(1, Number(limit) || 20));

    const [orders, total] = await Promise.all([
      Order.find(filter)
        .populate("user_id", "full_name email phone")
        .sort(sortMap[String(sort)] || { created_at: -1 })
        .skip((pageNum - 1) * limitNum)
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
    const { order_status, payment_status, note = "" } = req.body || {};
    const order = await findOrderOrThrow(req.params.id);

    if (["CANCELLED", "RETURNED"].includes(order.order_status)) {
      throw new AppError(`${order.order_status} orders cannot be updated.`, 400);
    }

    if (order_status) {
      const nextStatus = String(order_status).toUpperCase();
      if (!ALLOWED_ORDER_STATUSES.includes(nextStatus)) {
        throw new AppError("Invalid order status.", 400);
      }
      if (nextStatus !== order.order_status) {
        if (!(ALLOWED_TRANSITIONS[order.order_status] || []).includes(nextStatus)) {
          throw new AppError(
            `Invalid status transition from ${order.order_status} to ${nextStatus}.`,
            400
          );
        }

        if (nextStatus === "SHIPPED" && !order.tracking?.tracking_number) {
          const carrier = order.tracking?.carrier || "Delhivery";
          order.tracking = {
            carrier,
            tracking_number: generateTrackingNumber(carrier),
            updated_at: new Date(),
          };
        }

        if (nextStatus === "CANCELLED") {
          await restoreStockOnce(order);
          await releaseCouponUsageOnce(order);
          if (String(order.payment_status || "").toUpperCase() === "PAID") {
            order.payment_status = "REFUND_PENDING";
          }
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
            if (
              ["ONLINE", "WALLET"].includes(
                String(order.payment_method || "").toUpperCase()
              ) &&
              String(order.payment_status || "").toUpperCase() === "PAID"
            ) {
              order.payment_status = "REFUND_PENDING";
            }
            await creditOrderRefundToWalletOnce(order, req.user._id);
          }
        }

        order.order_status = nextStatus;
        if (nextStatus === "DELIVERED") {
          order.delivered_at = new Date();
          if (order.payment_method === "COD") order.payment_status = "PAID";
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
    return res.status(200).json({ success: true, message: "Order updated.", order });
  } catch (err) {
    next(err);
  }
};

// PATCH /api/orders/:id/tracking (Admin)
export const updateOrderTracking = async (req, res, next) => {
  try {
    const carrier = String(req.body?.carrier || "Delhivery").trim();
    const trackingNumber = String(
      req.body?.tracking_number || generateTrackingNumber(carrier)
    )
      .trim()
      .toUpperCase();

    const order = await findOrderOrThrow(req.params.id);
    order.tracking = { carrier, tracking_number: trackingNumber, updated_at: new Date() };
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
    const order = await findOrderOrThrow(req.params.id);

    if (!["CANCELLED", "RETURNED"].includes(order.order_status)) {
      throw new AppError(
        "Wallet refund is only allowed for CANCELLED or RETURNED orders.",
        400
      );
    }
    if (
      order.order_status === "RETURNED" &&
      order.return_request?.type === "REPLACEMENT"
    ) {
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
      wallet_balance_paise: result.walletBalancePaise,
      order,
    });
  } catch (err) {
    next(err);
  }
};

// PATCH /api/orders/:id/return-review (Admin)
export const reviewReturnRequest = async (req, res, next) => {
  try {
    const action = String(req.body?.action || "").toUpperCase();
    if (!["APPROVE", "REJECT", "COMPLETE"].includes(action)) {
      throw new AppError("Action must be APPROVE, REJECT, or COMPLETE.", 400);
    }

    const order = await findOrderOrThrow(req.params.id);
    const currentStatus = order.return_request?.status || "NONE";
    const reqType = String(order.return_request?.type || "RETURN").toUpperCase();
    const now = new Date();

    if (action === "REJECT") {
      if (currentStatus !== "REQUESTED") {
        throw new AppError("No pending return request to reject.", 400);
      }
      order.return_request.status = "REJECTED";
      order.return_request.resolved_at = now;
      appendHistory(
        order,
        `${reqType}_REJECTED`,
        `${reqType} request rejected.`,
        req.user._id
      );
    } else if (action === "APPROVE") {
      if (currentStatus !== "REQUESTED") {
        throw new AppError("No pending return request to approve.", 400);
      }
      order.return_request.status = "APPROVED";
      order.return_request.resolved_at = now;
      appendHistory(
        order,
        `${reqType}_APPROVED`,
        `${reqType} request approved. Awaiting pickup/completion.`,
        req.user._id
      );
    } else {
      if (!["APPROVED", "REQUESTED"].includes(currentStatus)) {
        throw new AppError(
          "Return must be approved before marking as completed.",
          400
        );
      }

      order.return_request.status = "COMPLETED";
      order.return_request.resolved_at = now;
      order.order_status = "RETURNED";

      if (
        ["ONLINE", "WALLET"].includes(
          String(order.payment_method || "").toUpperCase()
        ) &&
        String(order.payment_status || "").toUpperCase() === "PAID"
      ) {
        order.payment_status = "REFUND_PENDING";
      }

      await restoreStockOnce(order);

      let refundResult = { credited: false, walletBalancePaise: null };
      if (reqType !== "REPLACEMENT") {
        refundResult = await creditOrderRefundToWalletOnce(order, req.user._id);
      }

      appendHistory(
        order,
        "RETURNED",
        reqType === "REPLACEMENT"
          ? "Replacement completed and original item received."
          : refundResult.credited
          ? "Return completed, stock restored, and refund credited to wallet."
          : "Return completed and stock restored.",
        req.user._id
      );

      await order.save();
      return res.status(200).json({
        success: true,
        message:
          reqType === "REPLACEMENT"
            ? "Replacement completed."
            : refundResult.credited
            ? "Return completed and refund credited to customer Court Wallet."
            : "Return completed.",
        wallet_balance_paise: refundResult.walletBalancePaise,
        order,
      });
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