import Product from "../models/Product.js";
import { AppError } from "./AppError.js";

const STOCK_FIELD = "stock";
const MAX_QTY_PER_ITEM = 10;
const FREE_SHIPPING_THRESHOLD = 1500;

const isProductPurchasable = (product) =>
  Boolean(
    product &&
      product._id &&
      product.is_active !== false &&
      product.is_published !== false &&
      product.is_deleted !== true
  );

export const buildOrderItemsAndPricing = (cartItems, pricingInput = {}) => {
  if (!Array.isArray(cartItems) || cartItems.length === 0) {
    throw new AppError("Your cart is empty.", 400);
  }

  const items = cartItems.map((entry) => {
    const product = entry.product_id;
    if (!isProductPurchasable(product)) {
      throw new AppError(
        "One or more items in your cart are unavailable or have been removed.",
        400
      );
    }

    const quantity = Number(entry.quantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QTY_PER_ITEM) {
      throw new AppError(
        `Invalid quantity for "${product.name || product.title}". Maximum ${MAX_QTY_PER_ITEM} allowed.`,
        400
      );
    }

    const basePrice = Number(product.price);
    if (Number.isNaN(basePrice) || basePrice < 0) {
      throw new AppError(`Invalid price for ${product.name || product.title}.`, 400);
    }

    const hasDiscount =
      product.discount_price !== null &&
      product.discount_price !== undefined &&
      Number(product.discount_price) < basePrice;
    const unitPrice = hasDiscount ? Number(product.discount_price) : basePrice;

    const lineTotal = Number((unitPrice * quantity).toFixed(2));
    const image =
      product.image ||
      (Array.isArray(product.images) ? product.images[0] : "") ||
      "";

    return {
      product_id: product._id,
      name: product.name || product.title || "SmashGear Item",
      brand: product.brand || "SmashGear",
      image,
      unit_price: unitPrice,
      quantity,
      string_tension_lbs: entry.string_tension_lbs ?? null,
      line_total: lineTotal,
    };
  });

  const subtotal = Number(
    items.reduce((sum, item) => sum + item.line_total, 0).toFixed(2)
  );
  const shippingFee =
    pricingInput.shipping_fee !== undefined
      ? Math.max(0, Number(pricingInput.shipping_fee) || 0)
      : subtotal >= FREE_SHIPPING_THRESHOLD
      ? 0
      : 99;
  const taxAmount = Math.max(0, Number(pricingInput.tax_amount) || 0);
  const discountAmount = Math.max(0, Number(pricingInput.discount_amount) || 0);
  const totalAmount = Number(
    Math.max(0, subtotal + shippingFee + taxAmount - discountAmount).toFixed(2)
  );

  return {
    items,
    pricing: {
      subtotal,
      shipping_fee: shippingFee,
      tax_amount: taxAmount,
      discount_amount: discountAmount,
      total_amount: totalAmount,
    },
  };
};

export const normalizeShippingAddress = (addr = {}) => {
  const fullName = String(addr.full_name || "").trim();
  const phone = String(addr.phone || "").trim();
  const addressLine1 = String(addr.address_line1 || "").trim();
  const city = String(addr.city || "").trim();
  const state = String(addr.state || "").trim();
  const postalCode = String(
    addr.postal_code || addr.pincode || addr.zip_code || ""
  ).trim();

  if (!fullName || !phone || !addressLine1 || !city || !state || !postalCode) {
    throw new AppError(
      "Complete shipping address (full_name, phone, address_line1, city, state, postal_code) is required.",
      400
    );
  }

  return {
    full_name: fullName,
    phone,
    address_line1: addressLine1,
    address_line2: String(addr.address_line2 || "").trim(),
    city,
    state,
    postal_code: postalCode,
    country: String(addr.country || "India").trim(),
    label: String(addr.label || "HOME").trim(),
  };
};

export const deductStockForOrder = async (order, session) => {
  if (order.stock_deducted) {
    return;
  }

  for (const item of order.items) {
    const updated = await Product.findOneAndUpdate(
      {
        _id: item.product_id,
        is_active: { $ne: false },
        is_published: { $ne: false },
        is_deleted: { $ne: true },
        [STOCK_FIELD]: { $gte: item.quantity },
      },
      {
        $inc: { [STOCK_FIELD]: -item.quantity },
      },
      { ...(session ? { session } : {}), new: true }
    );

    if (!updated) {
      throw new AppError(`Insufficient stock for "${item.name}".`, 409);
    }
  }

  order.stock_deducted = true;
};

export const isDuplicateKeyError = (err) =>
  err?.code === 11000 || err?.cause?.code === 11000;