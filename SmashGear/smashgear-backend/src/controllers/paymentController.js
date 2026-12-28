import crypto from "crypto";
import mongoose from "mongoose";
import Razorpay from "razorpay";
import Order from "../models/Order.js";
import Cart from "../models/Cart.js";
import Address from "../models/Address.js";
import Coupon from "../models/Coupon.js";
import CouponUsage from "../models/CouponUsage.js";
import User from "../models/User.js";
import { calculateCouponDiscountPaise } from "./couponController.js";
import { AppError } from "../utils/AppError.js";
import {
  buildOrderItemsAndPricing,
  normalizeShippingAddress,
  deductStockForOrder,
  isDuplicateKeyError,
} from "../utils/checkoutTx.js";

const getRazorpayClient = () => {
  if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
    throw new AppError("Razorpay keys are not configured on the server.", 500);
  }
  return new Razorpay({
    key_id: process.env.RAZORPAY_KEY_ID,
    key_secret: process.env.RAZORPAY_KEY_SECRET,
  });
};

const generateOrderNumber = () => {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const randomPart = crypto.randomInt(100000, 999999);
  return `SG-${datePart}-${randomPart}`;
};

const resolveShippingAddress = async ({ address_id, shipping_address, userId }) => {
  if (address_id) {
    if (!mongoose.Types.ObjectId.isValid(address_id)) {
      throw new AppError("Invalid address ID.", 400);
    }
    const addr = await Address.findOne({ _id: address_id, user_id: userId });
    if (!addr) {
      throw new AppError("Shipping address not found.", 400);
    }
    return normalizeShippingAddress({
      full_name: addr.full_name,
      phone: addr.phone,
      address_line1: addr.address_line1,
      address_line2: addr.address_line2 || "",
      city: addr.city,
      state: addr.state,
      postal_code: addr.postal_code || addr.pincode || addr.zip_code,
      country: addr.country || "India",
      label: addr.label || "HOME",
    });
  }

  if (shipping_address && typeof shipping_address === "object") {
    return normalizeShippingAddress(shipping_address);
  }

  const defaultAddr = await Address.findOne({ user_id: userId, is_default: true });
  if (!defaultAddr) {
    throw new AppError(
      "Shipping address not found. Please provide address_id, shipping_address, or set a default address.",
      400
    );
  }

  return normalizeShippingAddress({
    full_name: defaultAddr.full_name,
    phone: defaultAddr.phone,
    address_line1: defaultAddr.address_line1,
    address_line2: defaultAddr.address_line2 || "",
    city: defaultAddr.city,
    state: defaultAddr.state,
    postal_code:
      defaultAddr.postal_code || defaultAddr.pincode || defaultAddr.zip_code,
    country: defaultAddr.country || "India",
    label: defaultAddr.label || "HOME",
  });
};

const evaluateCouponForOnlineOrder = async ({ couponCode, subtotal, userId }) => {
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

// POST /api/payments/razorpay/create-order
export const createRazorpayOrder = async (req, res, next) => {
  try {
    const {
      orderId,
      address_id,
      shipping_address,
      pricing,
      notes,
      coupon_code = "",
      use_wallet = false,
    } = req.body;
    const razorpay = getRazorpayClient();

    let order;

    if (orderId) {
      if (!mongoose.Types.ObjectId.isValid(orderId)) {
        throw new AppError("Invalid order ID.", 400);
      }

      order = await Order.findOne({ _id: orderId, user_id: req.user._id });
      if (!order) {
        throw new AppError("Order not found.", 404);
      }
      if (order.payment_method !== "ONLINE") {
        throw new AppError("Order is not an ONLINE payment order.", 400);
      }
      if (order.payment_status === "PAID") {
        throw new AppError("This order has already been paid.", 400);
      }
      if (order.order_status === "CANCELLED") {
        throw new AppError("Cannot retry payment for a cancelled order.", 400);
      }
    } else {
      const normalizedAddress = await resolveShippingAddress({
        address_id,
        shipping_address,
        userId: req.user._id,
      });

      const cart = await Cart.findOne({ user_id: req.user._id }).populate(
        "items.product_id"
      );
      const { items, pricing: computedPricing } = buildOrderItemsAndPricing(
        cart?.items || [],
        pricing
      );

      const baseSubtotal = Number(computedPricing.subtotal || 0);
      const { coupon: appliedCoupon, discountPaise: couponDiscountPaise } =
        await evaluateCouponForOnlineOrder({
          couponCode: coupon_code,
          subtotal: baseSubtotal,
          userId: req.user._id,
        });

      const couponDiscountRupees = couponDiscountPaise / 100;
      const discountedSubtotal = Math.max(0, baseSubtotal - couponDiscountRupees);
      const shippingFee =
        computedPricing.shipping_fee !== undefined
          ? Number(computedPricing.shipping_fee)
          : discountedSubtotal >= 1500
          ? 0
          : 99;
      const taxAmount = Number(computedPricing.tax_amount || 0);
      const finalTotalAmount = Math.max(
        0,
        discountedSubtotal + shippingFee + taxAmount
      );

      const finalPricing = {
        ...computedPricing,
        coupon_discount: couponDiscountRupees,
        discount_amount: couponDiscountRupees,
        shipping_fee: shippingFee,
        total_amount: finalTotalAmount,
      };

      const totalPaise = Math.round(finalTotalAmount * 100);
      let walletAppliedPaise = 0;

      if (Boolean(use_wallet) && totalPaise > 0) {
        const userDoc = await User.findById(req.user._id).select(
          "wallet_balance_paise"
        );
        const availablePaise = Math.max(
          0,
          Number(userDoc?.wallet_balance_paise || 0)
        );
        walletAppliedPaise = Math.min(availablePaise, totalPaise);
      }

      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          order = await Order.create({
            order_number: generateOrderNumber(),
            user_id: req.user._id,
            items,
            shipping_address: normalizedAddress,
            coupon_id: appliedCoupon?._id || null,
            coupon_code_snapshot: appliedCoupon?.code || null,
            coupon_discount_paise: couponDiscountPaise,
            pricing: finalPricing,
            payment_method: "ONLINE",
            payment_status: "PENDING",
            order_status: "PLACED",
            stock_deducted: false,
            stock_restored: false,
            wallet_applied_paise: walletAppliedPaise,
            razorpay: {},
            notes: String(notes || "").trim().slice(0, 300),
            status_history: [
              {
                status: "PLACED",
                note:
                  walletAppliedPaise > 0
                    ? `Order created with ₹${(walletAppliedPaise / 100).toFixed(2)} Court Wallet split; awaiting Razorpay.`
                    : "Order created; awaiting online payment.",
                changed_by: req.user._id,
              },
            ],
          });
          break;
        } catch (err) {
          if (isDuplicateKeyError(err) && attempt < 2) {
            continue;
          }
          throw err;
        }
      }
    }

    const totalOrderPaise = Math.round(Number(order.pricing.total_amount) * 100);
    const walletApplied = Math.max(0, Number(order.wallet_applied_paise || 0));
    const amountInPaise = Math.max(0, totalOrderPaise - walletApplied);

    if (!Number.isInteger(amountInPaise) || amountInPaise <= 0) {
      throw new AppError(
        "Remaining amount is ₹0. Use WALLET payment method for full wallet checkout.",
        400
      );
    }

    const rzpOrder = await razorpay.orders.create({
      amount: amountInPaise,
      currency: "INR",
      receipt: order.order_number,
      notes: {
        orderId: String(order._id),
        userId: String(req.user._id),
        walletAppliedPaise: String(walletApplied),
      },
    });

    order.razorpay = order.razorpay || {};
    order.razorpay.order_id = rzpOrder.id;
    order.razorpay.last_error = null;
    await order.save();

    return res.status(200).json({
      success: true,
      data: {
        orderId: order._id,
        orderNumber: order.order_number,
        razorpayOrderId: rzpOrder.id,
        amount: rzpOrder.amount,
        walletAppliedPaise: walletApplied,
        currency: rzpOrder.currency,
        keyId: process.env.RAZORPAY_KEY_ID,
      },
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/payments/razorpay/failed
export const markRazorpayPaymentFailed = async (req, res, next) => {
  try {
    const { orderId, razorpay_order_id, reason } = req.body;

    if (!orderId && !razorpay_order_id) {
      throw new AppError("Provide orderId or razorpay_order_id.", 400);
    }

    if (orderId && !mongoose.Types.ObjectId.isValid(orderId)) {
      throw new AppError("Invalid order ID.", 400);
    }

    const filter = orderId
      ? { _id: orderId, user_id: req.user._id }
      : { "razorpay.order_id": razorpay_order_id, user_id: req.user._id };

    const order = await Order.findOne(filter);
    if (!order) {
      throw new AppError("Order not found.", 404);
    }

    if (order.payment_status !== "PAID" && order.order_status !== "CANCELLED") {
      order.payment_status = "FAILED";
      order.razorpay = order.razorpay || {};
      order.razorpay.last_error = String(
        reason || "Payment failed or cancelled"
      ).trim();
      order.status_history.push({
        status: order.order_status,
        note: `Razorpay payment failed: ${order.razorpay.last_error}`,
        changed_by: req.user._id,
      });
      await order.save();
    }

    return res.status(200).json({
      success: true,
      message: "Payment failure recorded. You can retry payment on this order.",
      data: order,
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/payments/razorpay/verify
export const verifyRazorpayPayment = async (req, res, next) => {
  const session = await mongoose.startSession();

  try {
    const {
      orderId,
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
    } = req.body;

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      throw new AppError("Missing Razorpay payment verification fields.", 400);
    }

    if (orderId && !mongoose.Types.ObjectId.isValid(orderId)) {
      throw new AppError("Invalid order ID.", 400);
    }

    if (!process.env.RAZORPAY_KEY_SECRET) {
      throw new AppError("RAZORPAY_KEY_SECRET is not configured.", 500);
    }

    const expectedSignature = crypto
      .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest("hex");

    const sigBuf = Buffer.from(String(razorpay_signature), "utf8");
    const expBuf = Buffer.from(expectedSignature, "utf8");

    const signaturesMatch =
      sigBuf.length === expBuf.length && crypto.timingSafeEqual(sigBuf, expBuf);

    if (!signaturesMatch) {
      throw new AppError("Invalid Razorpay payment signature.", 400);
    }

    let verifiedOrder;

    await session.withTransaction(async () => {
      const query = orderId
        ? { _id: orderId, user_id: req.user._id }
        : { "razorpay.order_id": razorpay_order_id, user_id: req.user._id };

      const order = await Order.findOne(query).session(session);
      if (!order) {
        throw new AppError("Order not found for payment verification.", 404);
      }

      if (order.order_status === "CANCELLED") {
        throw new AppError("Order has already been cancelled.", 400);
      }

      // Idempotent path: already verified with this exact payment ID
      if (
        order.payment_status === "PAID" &&
        order.razorpay?.payment_id === razorpay_payment_id
      ) {
        await deductStockForOrder(order, session);
        verifiedOrder = order;
        return;
      }

      const walletApplied = Math.max(
        0,
        Number(order.wallet_applied_paise || 0)
      );
      if (walletApplied > 0 && !order.wallet_deducted) {
        const walletUpdated = await User.findOneAndUpdate(
          {
            _id: order.user_id,
            wallet_balance_paise: { $gte: walletApplied },
          },
          { $inc: { wallet_balance_paise: -walletApplied } },
          { new: true, session }
        );
        if (!walletUpdated) {
          throw new AppError(
            "Insufficient Court Wallet balance for split payment.",
            409
          );
        }
        order.wallet_deducted = true;
      }

      await deductStockForOrder(order, session);

      order.payment_status = "PAID";
      order.order_status = "CONFIRMED";
      order.razorpay = order.razorpay || {};
      order.razorpay.order_id = razorpay_order_id;
      order.razorpay.payment_id = razorpay_payment_id;
      order.razorpay.signature = razorpay_signature;
      order.razorpay.last_error = null;
      order.status_history.push({
        status: "CONFIRMED",
        note:
          walletApplied > 0
            ? `Split paid: ₹${(walletApplied / 100).toFixed(2)} Wallet + Razorpay (${razorpay_payment_id}).`
            : `Razorpay payment verified (${razorpay_payment_id}).`,
        changed_by: req.user._id,
      });

      await order.save({ session });

      if (order.coupon_id && Number(order.coupon_discount_paise || 0) > 0) {
        const existingUsage = await CouponUsage.findOne({
          order_id: order._id,
        }).session(session);

        if (!existingUsage) {
          await CouponUsage.create(
            [
              {
                coupon_id: order.coupon_id,
                user_id: order.user_id,
                order_id: order._id,
                discount_applied_paise: Number(order.coupon_discount_paise),
                used_at: new Date(),
              },
            ],
            { session }
          );

          await Coupon.findByIdAndUpdate(
            order.coupon_id,
            { $inc: { used_count: 1 } },
            { session }
          );
        }
      }

      await Cart.findOneAndUpdate(
        { user_id: req.user._id },
        { $set: { items: [], applied_coupon_id: null } },
        { session }
      );

      verifiedOrder = order;
    });

    return res.status(200).json({
      success: true,
      message: "Payment verified and order confirmed.",
      data: verifiedOrder,
    });
  } catch (err) {
    next(err);
  } finally {
    await session.endSession();
  }
};