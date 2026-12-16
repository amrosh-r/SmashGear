import mongoose from "mongoose";
import Cart from "../models/Cart.js";
import Product from "../models/Product.js";
import Wishlist from "../models/Wishlist.js";
import { AppError } from "../utils/AppError.js";

const MAX_QTY_PER_ITEM = 10;

const isProductPurchasable = (product) =>
  Boolean(
    product &&
      !product.is_deleted &&
      product.is_published !== false &&
      product.is_active !== false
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

const buildCartResponse = async (userId) => {
  let cart = await Cart.findOne({ user_id: userId }).populate({
    path: "items.product_id",
    select:
      "name slug brand price discount_price stock images specs is_shoe shoe_sizes is_active is_published is_deleted",
  });

  if (!cart) {
    return {
      items: [],
      item_count: 0,
      mrp_total: 0,
      discount_total: 0,
      subtotal: 0,
      max_qty_per_item: MAX_QTY_PER_ITEM,
      has_invalid_items: false,
      can_checkout: false,
    };
  }

  let itemCount = 0;
  let mrpTotal = 0;
  let subtotal = 0;
  let hasInvalidItems = false;

  const formattedItems = cart.items.map((item) => {
    const product = item.product_id;
    const available = isProductPurchasable(product);
    const stock = available ? Math.max(0, Number(product?.stock || 0)) : 0;
    const maxAllowed = Math.min(MAX_QTY_PER_ITEM, stock);
    const requiresShoeSize = available && isShoeProductDoc(product);
    const itemShoeSize = normalizeShoeSize(item.shoe_size);
    const missingSize = requiresShoeSize && !itemShoeSize;

    const inStock =
      available &&
      !missingSize &&
      stock >= item.quantity &&
      item.quantity <= MAX_QTY_PER_ITEM;

    if (!available || !inStock || item.quantity < 1) {
      hasInvalidItems = true;
    }

    const basePrice = Number(product?.price || 0);
    const rawDiscount =
      product?.discount_price !== null &&
      product?.discount_price !== undefined &&
      Number(product.discount_price) < basePrice
        ? Number(product.discount_price)
        : null;
    const effectivePrice = rawDiscount !== null ? rawDiscount : basePrice;

    const lineMrp = basePrice * item.quantity;
    const lineTotal = effectivePrice * item.quantity;

    if (available && inStock) {
      itemCount += item.quantity;
      mrpTotal += lineMrp;
      subtotal += lineTotal;
    }

    let statusMessage = "";
    if (!available) {
      statusMessage = "Product is currently unavailable or removed.";
    } else if (missingSize) {
      statusMessage = "Shoe size selection is required for this item.";
    } else if (stock < 1) {
      statusMessage = "Out of stock.";
    } else if (item.quantity > stock) {
      statusMessage = `Only ${stock} unit(s) available in stock.`;
    } else if (item.quantity > MAX_QTY_PER_ITEM) {
      statusMessage = `Maximum ${MAX_QTY_PER_ITEM} units allowed per item.`;
    }

    return {
      item_id: item._id,
      product: product
        ? {
            id: product._id,
            name: product.name,
            slug: product.slug,
            brand: product.brand,
            price: basePrice,
            discount_price: rawDiscount,
            effective_price: effectivePrice,
            stock,
            image: product.images?.[0] || "",
            specs: product.specs,
            is_shoe: requiresShoeSize,
            shoe_sizes: Array.isArray(product.shoe_sizes)
              ? product.shoe_sizes
              : [],
            is_available: available,
          }
        : null,
      quantity: item.quantity,
      max_allowed_qty: maxAllowed,
      shoe_size: itemShoeSize,
      string_tension_lbs: item.string_tension_lbs,
      line_total: lineTotal,
      in_stock: inStock,
      is_valid: available && inStock && item.quantity >= 1,
      status_message: statusMessage,
    };
  });

  return {
    items: formattedItems,
    item_count: itemCount,
    mrp_total: mrpTotal,
    discount_total: Math.max(0, mrpTotal - subtotal),
    subtotal,
    max_qty_per_item: MAX_QTY_PER_ITEM,
    has_invalid_items: hasInvalidItems,
    can_checkout: formattedItems.length > 0 && !hasInvalidItems,
  };
};

// GET /api/cart
export const getCart = async (req, res, next) => {
  try {
    const cartSummary = await buildCartResponse(req.user._id);
    return res.status(200).json({
      success: true,
      cart: cartSummary,
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/cart/items
export const addToCart = async (req, res, next) => {
  try {
    const {
      product_id,
      quantity = 1,
      shoe_size = null,
      string_tension_lbs = null,
    } = req.body;

    if (!mongoose.Types.ObjectId.isValid(product_id)) {
      throw new AppError("Invalid product ID.", 400);
    }

    const qtyToAdd = Math.floor(Number(quantity));
    if (Number.isNaN(qtyToAdd) || qtyToAdd < 1) {
      throw new AppError("Quantity must be at least 1.", 400);
    }
    if (qtyToAdd > MAX_QTY_PER_ITEM) {
      throw new AppError(
        `Maximum ${MAX_QTY_PER_ITEM} units allowed per item.`,
        400
      );
    }

    const product = await Product.findById(product_id);
    if (!isProductPurchasable(product)) {
      throw new AppError("Product not found or currently unavailable.", 404);
    }

    if (Number(product.stock || 0) < 1) {
      throw new AppError("This product is currently out of stock.", 400);
    }

    const requiresShoeSize = isShoeProductDoc(product);
    const cleanShoeSize = normalizeShoeSize(shoe_size);
    if (requiresShoeSize && !cleanShoeSize) {
      throw new AppError(
        "Please select a shoe size before adding to cart.",
        400
      );
    }

    const cleanTension =
      string_tension_lbs !== null &&
      string_tension_lbs !== undefined &&
      string_tension_lbs !== ""
        ? Number(string_tension_lbs)
        : null;

    if (cleanTension !== null && product.specs?.max_tension_lbs) {
      if (cleanTension > Number(product.specs.max_tension_lbs)) {
        throw new AppError(
          `Requested tension exceeds this racket's max tension (${product.specs.max_tension_lbs} lbs).`,
          400
        );
      }
    }

    let cart = await Cart.findOne({ user_id: req.user._id });
    if (!cart) {
      cart = new Cart({ user_id: req.user._id, items: [] });
    }

    const existingIndex = cart.items.findIndex(
      (item) =>
        item.product_id.toString() === product_id &&
        (normalizeShoeSize(item.shoe_size) || null) === cleanShoeSize &&
        (item.string_tension_lbs ?? null) === cleanTension
    );

    if (existingIndex > -1) {
      const updatedQty = cart.items[existingIndex].quantity + qtyToAdd;
      if (updatedQty > MAX_QTY_PER_ITEM) {
        throw new AppError(
          `Maximum ${MAX_QTY_PER_ITEM} units allowed per item.`,
          400
        );
      }
      if (updatedQty > Number(product.stock || 0)) {
        throw new AppError(
          `Only ${product.stock} unit(s) available in stock.`,
          400
        );
      }
      cart.items[existingIndex].quantity = updatedQty;
    } else {
      if (qtyToAdd > Number(product.stock || 0)) {
        throw new AppError(
          `Only ${product.stock} unit(s) available in stock.`,
          400
        );
      }
      cart.items.push({
        product_id,
        quantity: qtyToAdd,
        shoe_size: cleanShoeSize,
        string_tension_lbs: cleanTension,
      });
    }

    await cart.save();

    await Wishlist.updateOne(
      { user_id: req.user._id },
      { $pull: { products: product_id } }
    );

    const cartSummary = await buildCartResponse(req.user._id);

    return res.status(200).json({
      success: true,
      message: "Item added to cart.",
      cart: cartSummary,
    });
  } catch (err) {
    next(err);
  }
};

// PATCH /api/cart/items/:itemId
export const updateCartItem = async (req, res, next) => {
  try {
    const { itemId } = req.params;
    const { quantity, shoe_size, string_tension_lbs } = req.body;

    if (!mongoose.Types.ObjectId.isValid(itemId)) {
      throw new AppError("Invalid cart item ID.", 400);
    }

    const cart = await Cart.findOne({ user_id: req.user._id });
    if (!cart) {
      throw new AppError("Cart not found.", 404);
    }

    const item = cart.items.id(itemId);
    if (!item) {
      throw new AppError("Item not found in cart.", 404);
    }

    const product = await Product.findById(item.product_id);
    if (!isProductPurchasable(product)) {
      throw new AppError("Product is no longer available.", 404);
    }

    if (quantity !== undefined) {
      const nextQty = Math.floor(Number(quantity));
      if (Number.isNaN(nextQty)) {
        throw new AppError("Invalid quantity value.", 400);
      }
      if (nextQty <= 0) {
        item.deleteOne();
      } else {
        if (nextQty > MAX_QTY_PER_ITEM) {
          throw new AppError(
            `Maximum ${MAX_QTY_PER_ITEM} units allowed per item.`,
            400
          );
        }
        if (nextQty > Number(product.stock || 0)) {
          throw new AppError(
            `Only ${product.stock} unit(s) available in stock.`,
            400
          );
        }
        item.quantity = nextQty;
      }
    }

    if (shoe_size !== undefined && item.parent()) {
      const cleanShoeSize = normalizeShoeSize(shoe_size);
      if (isShoeProductDoc(product) && !cleanShoeSize) {
        throw new AppError("Shoe size cannot be empty for this product.", 400);
      }
      item.shoe_size = cleanShoeSize;
    }

    if (string_tension_lbs !== undefined && item.parent()) {
      if (
        string_tension_lbs !== null &&
        string_tension_lbs !== "" &&
        product.specs?.max_tension_lbs &&
        Number(string_tension_lbs) > Number(product.specs.max_tension_lbs)
      ) {
        throw new AppError(
          `Requested tension exceeds this racket's max tension (${product.specs.max_tension_lbs} lbs).`,
          400
        );
      }
      item.string_tension_lbs =
        string_tension_lbs === null || string_tension_lbs === ""
          ? null
          : Number(string_tension_lbs);
    }

    await cart.save();
    const cartSummary = await buildCartResponse(req.user._id);

    return res.status(200).json({
      success: true,
      message: "Cart updated.",
      cart: cartSummary,
    });
  } catch (err) {
    next(err);
  }
};

// DELETE /api/cart/items/:itemId
export const removeCartItem = async (req, res, next) => {
  try {
    const { itemId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(itemId)) {
      throw new AppError("Invalid cart item ID.", 400);
    }

    const cart = await Cart.findOne({ user_id: req.user._id });
    if (!cart) {
      throw new AppError("Cart not found.", 404);
    }

    const item = cart.items.id(itemId);
    if (!item) {
      throw new AppError("Item not found in cart.", 404);
    }

    item.deleteOne();
    await cart.save();

    const cartSummary = await buildCartResponse(req.user._id);

    return res.status(200).json({
      success: true,
      message: "Item removed from cart.",
      cart: cartSummary,
    });
  } catch (err) {
    next(err);
  }
};

// DELETE /api/cart
export const clearCart = async (req, res, next) => {
  try {
    await Cart.findOneAndUpdate(
      { user_id: req.user._id },
      { $set: { items: [] } }
    );

    const cartSummary = await buildCartResponse(req.user._id);

    return res.status(200).json({
      success: true,
      message: "Cart cleared.",
      cart: cartSummary,
    });
  } catch (err) {
    next(err);
  }
};