import Wishlist from "../models/Wishlist.js";
import Product from "../models/Product.js";

const buildWishlistView = async (userId) => {
  const doc = await Wishlist.findOne({ user_id: userId }).populate({
    path: "products",
    populate: [
      { path: "category_id", select: "name is_active is_deleted" },
      { path: "brand_id", select: "name is_active is_deleted" },
    ],
  });

  if (!doc) {
    return { items: [], products: [], count: 0 };
  }

  const productList = Array.isArray(doc.products) ? doc.products : [];

  const items = productList
    .filter(Boolean)
    .map((prod) => {
      const cat = prod.category_id;
      const br = prod.brand_id;

      const isAvailable =
        !prod.is_deleted &&
        prod.is_published !== false &&
        (!cat || (!cat.is_deleted && cat.is_active !== false)) &&
        (!br || (!br.is_deleted && br.is_active !== false));

      const effectivePrice =
        prod.discount_price !== null &&
        prod.discount_price !== undefined &&
        Number(prod.discount_price) < Number(prod.price)
          ? Number(prod.discount_price)
          : Number(prod.price);

      return {
        _id: prod._id,
        name: prod.name,
        price: Number(prod.price),
        discount_price: prod.discount_price ?? null,
        effectivePrice,
        stock: Number(prod.stock || 0),
        images: Array.isArray(prod.images) ? prod.images : [],
        category: cat ? { _id: cat._id, name: cat.name } : null,
        brand: br
          ? { _id: br._id, name: br.name }
          : prod.brand
          ? { name: prod.brand }
          : null,
        isAvailable,
      };
    });

  return { items, products: items, count: items.length };
};

export const getWishlist = async (req, res, next) => {
  try {
    if (!req.user?._id) {
      return res.status(401).json({ message: "Unauthorized" });
    }
    const view = await buildWishlistView(req.user._id);
    return res.status(200).json(view);
  } catch (err) {
    console.error("getWishlist error:", err);
    return next(err);
  }
};

export const toggleWishlistItem = async (req, res, next) => {
  try {
    if (!req.user?._id) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    const { product_id } = req.body;
    if (!product_id) {
      return res.status(400).json({ message: "product_id is required." });
    }

    const product = await Product.findOne({
      _id: product_id,
      is_deleted: false,
      is_published: true,
    });
    if (!product) {
      return res
        .status(404)
        .json({ message: "Product not found or unavailable." });
    }

    let doc = await Wishlist.findOne({ user_id: req.user._id });
    if (!doc) {
      doc = await Wishlist.create({
        user_id: req.user._id,
        products: [product._id],
      });
      const view = await buildWishlistView(req.user._id);
      return res.status(200).json({
        message: "Added to wishlist.",
        wishlisted: true,
        added: true,
        ...view,
      });
    }

    doc.products = Array.isArray(doc.products) ? doc.products : [];

    const exists = doc.products.some(
      (id) => String(id) === String(product._id)
    );

    if (exists) {
      doc.products = doc.products.filter(
        (id) => String(id) !== String(product._id)
      );
    } else {
      doc.products.push(product._id);
    }

    await doc.save();
    const view = await buildWishlistView(req.user._id);
    return res.status(200).json({
      message: exists ? "Removed from wishlist." : "Added to wishlist.",
      wishlisted: !exists,
      added: !exists,
      ...view,
    });
  } catch (err) {
    console.error("toggleWishlistItem error:", err);
    return next(err);
  }
};

export const removeWishlistItem = async (req, res, next) => {
  try {
    if (!req.user?._id) {
      return res.status(401).json({ message: "Unauthorized" });
    }
    const { productId } = req.params;
    const doc = await Wishlist.findOne({ user_id: req.user._id });
    if (doc) {
      doc.products = (Array.isArray(doc.products) ? doc.products : []).filter(
        (id) => String(id) !== String(productId)
      );
      await doc.save();
    }
    const view = await buildWishlistView(req.user._id);
    return res
      .status(200)
      .json({ message: "Removed from wishlist.", ...view });
  } catch (err) {
    console.error("removeWishlistItem error:", err);
    return next(err);
  }
};