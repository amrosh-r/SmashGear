import mongoose from "mongoose";
import Product from "../models/Product.js";
import Category from "../models/Category.js";
import Brand from "../models/Brand.js";
import { AppError } from "../utils/AppError.js";

const toSlug = (text = "") =>
  String(text)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const parsePublishedFlag = (val, fallback = true) => {
  if (typeof val === "boolean") return val;
  if (typeof val === "string") {
    const normalized = val.trim().toLowerCase();
    if (["true", "published", "publish", "active", "1"].includes(normalized)) {
      return true;
    }
    if (
      ["false", "unpublished", "unpublish", "draft", "inactive", "0"].includes(
        normalized
      )
    ) {
      return false;
    }
  }
  return fallback;
};

// GET /api/products (Public / Admin)
export const getProducts = async (req, res, next) => {
  try {
    const {
      q,
      search,
      category,
      category_id,
      brand,
      brand_id,
      featured,
      in_stock,
      include_unpublished,
      sort = "newest",
      page = 1,
      limit = 20,
    } = req.query;

    const isAdmin = String(req.user?.role || "").toUpperCase() === "ADMIN";
    const filter = { is_deleted: { $ne: true } };

    if (!isAdmin || String(include_unpublished).toLowerCase() !== "true") {
      filter.is_active = { $ne: false };
      filter.is_published = { $ne: false };
    }

    const searchText = String(q || search || "").trim();
    if (searchText) {
      const regex = new RegExp(
        searchText.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
        "i"
      );
      filter.$or = [{ name: regex }, { brand: regex }, { description: regex }];
    }

    const catParam = category_id || category;
    if (catParam) {
      if (mongoose.Types.ObjectId.isValid(catParam)) {
        filter.category_id = catParam;
      } else {
        const catDoc = await Category.findOne({
          slug: String(catParam).trim().toLowerCase(),
          is_deleted: { $ne: true },
        });
        if (!catDoc) {
          return res.status(200).json({
            success: true,
            total: 0,
            page: 1,
            pages: 1,
            products: [],
          });
        }
        filter.category_id = catDoc._id;
      }
    }

    const brandParam = brand_id || brand;
    if (brandParam) {
      if (mongoose.Types.ObjectId.isValid(brandParam)) {
        filter.brand_id = brandParam;
      } else {
        const brandDoc = await Brand.findOne({
          slug: String(brandParam).trim().toLowerCase(),
          is_deleted: { $ne: true },
        });
        if (brandDoc) {
          filter.brand_id = brandDoc._id;
        } else {
          filter.brand = new RegExp(
            `^${String(brandParam).trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`,
            "i"
          );
        }
      }
    }

    if (featured !== undefined && String(featured).toLowerCase() === "true") {
      filter.is_featured = true;
    }

    if (in_stock !== undefined && String(in_stock).toLowerCase() === "true") {
      filter.stock = { $gt: 0 };
    }

    const sortMap = {
      newest: { created_at: -1, createdAt: -1 },
      oldest: { created_at: 1, createdAt: 1 },
      price_asc: { price: 1 },
      price_desc: { price: -1 },
      name_asc: { name: 1 },
    };
    const sortStage = sortMap[sort] || sortMap.newest;

    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(100, Math.max(1, Number(limit) || 20));
    const skip = (pageNum - 1) * limitNum;

    const [products, total] = await Promise.all([
      Product.find(filter)
        .populate("category_id", "name slug")
        .populate("brand_id", "name slug")
        .sort(sortStage)
        .skip(skip)
        .limit(limitNum),
      Product.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      total,
      page: pageNum,
      pages: Math.max(1, Math.ceil(total / limitNum)),
      products,
    });
  } catch (err) {
    next(err);
  }
};

// GET /api/products/:idOrSlug (Public / Admin)
export const getProductByIdOrSlug = async (req, res, next) => {
  try {
    const idOrSlug = req.params.idOrSlug ?? req.params.id;
    const isAdmin = String(req.user?.role || "").toUpperCase() === "ADMIN";

    const query = mongoose.Types.ObjectId.isValid(idOrSlug)
      ? { _id: idOrSlug }
      : { slug: String(idOrSlug || "").trim() };

    query.is_deleted = { $ne: true };

    if (!isAdmin) {
      query.is_active = { $ne: false };
      query.is_published = { $ne: false };
    }

    const product = await Product.findOne(query)
      .populate("category_id", "name slug")
      .populate("brand_id", "name slug");

    if (!product) {
      throw new AppError("Product not found.", 404);
    }

    return res.status(200).json({
      success: true,
      product,
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/products (Admin)
export const createProduct = async (req, res, next) => {
  try {
    const {
      name,
      category_id,
      brand_id,
      brand,
      description,
      price,
      discount_price,
      stock,
      images,
      specs,
      is_featured,
      is_published,
      status,
    } = req.body;

    const trimmedName = String(name || "").trim();
    if (trimmedName.length < 2) {
      throw new AppError("Product name must be at least 2 characters.", 400);
    }

    if (!mongoose.Types.ObjectId.isValid(category_id)) {
      throw new AppError("Invalid category ID.", 400);
    }

    const categoryExists = await Category.findOne({
      _id: category_id,
      is_deleted: { $ne: true },
    });
    if (!categoryExists) {
      throw new AppError("Category not found.", 404);
    }

    let resolvedBrandId = null;
    let resolvedBrandName = String(brand || "").trim();

    if (brand_id && mongoose.Types.ObjectId.isValid(brand_id)) {
      const brandDoc = await Brand.findOne({
        _id: brand_id,
        is_deleted: { $ne: true },
      });
      if (!brandDoc) {
        throw new AppError("Selected brand not found.", 404);
      }
      resolvedBrandId = brandDoc._id;
      resolvedBrandName = resolvedBrandName || brandDoc.name;
    }

    if (!resolvedBrandName) {
      throw new AppError("Brand is required.", 400);
    }

    const numPrice = Number(price);
    if (Number.isNaN(numPrice) || numPrice < 0) {
      throw new AppError("Valid non-negative price is required.", 400);
    }

    const numDiscount =
      discount_price === "" || discount_price === null || discount_price === undefined
        ? null
        : Number(discount_price);

    if (
      numDiscount !== null &&
      (Number.isNaN(numDiscount) || numDiscount < 0 || numDiscount >= numPrice)
    ) {
      throw new AppError("Discount price must be less than regular price.", 400);
    }

    const numStock =
      stock !== undefined && stock !== "" ? Math.floor(Number(stock)) : 0;
    if (Number.isNaN(numStock) || numStock < 0) {
      throw new AppError("Stock must be a non-negative integer.", 400);
    }

    const publishedState =
      is_published !== undefined
        ? parsePublishedFlag(is_published, true)
        : parsePublishedFlag(status, true);

    const baseSlug = toSlug(trimmedName);
    const existingSlug = await Product.findOne({ slug: baseSlug });
    const slug = existingSlug
      ? `${baseSlug}-${Date.now().toString(36).slice(-4)}`
      : baseSlug;

    const product = await Product.create({
      name: trimmedName,
      slug,
      category_id,
      brand_id: resolvedBrandId,
      brand: resolvedBrandName,
      description: description !== undefined ? String(description).trim() : "",
      price: numPrice,
      discount_price: numDiscount,
      stock: numStock,
      images: Array.isArray(images) ? images.slice(0, 8) : [],
      specs: specs || {},
      is_featured: Boolean(is_featured),
      is_published: publishedState,
      is_active: true,
      is_deleted: false,
    });

    const populated = await Product.findById(product._id)
      .populate("category_id", "name slug")
      .populate("brand_id", "name slug");

    return res.status(201).json({
      success: true,
      message: "Product created successfully.",
      product: populated,
    });
  } catch (err) {
    next(err);
  }
};

// PATCH /api/products/:id (Admin)
export const updateProduct = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError("Invalid product ID.", 400);
    }

    const product = await Product.findById(id);
    if (!product || product.is_deleted) {
      throw new AppError("Product not found.", 404);
    }

    if (req.body.name !== undefined) {
      const trimmedName = String(req.body.name).trim();
      if (trimmedName.length < 2) {
        throw new AppError("Product name must be at least 2 characters.", 400);
      }
      product.name = trimmedName;
    }

    if (req.body.category_id !== undefined) {
      if (!mongoose.Types.ObjectId.isValid(req.body.category_id)) {
        throw new AppError("Invalid category ID.", 400);
      }
      const cat = await Category.findOne({
        _id: req.body.category_id,
        is_deleted: { $ne: true },
      });
      if (!cat) throw new AppError("Category not found.", 404);
      product.category_id = cat._id;
    }

    if (req.body.brand_id !== undefined) {
      if (req.body.brand_id === "" || req.body.brand_id === null) {
        product.brand_id = null;
      } else {
        if (!mongoose.Types.ObjectId.isValid(req.body.brand_id)) {
          throw new AppError("Invalid brand ID.", 400);
        }
        const br = await Brand.findOne({
          _id: req.body.brand_id,
          is_deleted: { $ne: true },
        });
        if (!br) throw new AppError("Brand not found.", 404);
        product.brand_id = br._id;
        if (req.body.brand === undefined) product.brand = br.name;
      }
    }

    if (req.body.brand !== undefined) {
      product.brand = String(req.body.brand).trim();
    }

    if (req.body.description !== undefined) {
      product.description = String(req.body.description).trim();
    }

    if (req.body.price !== undefined) {
      const nextPrice = Number(req.body.price);
      if (Number.isNaN(nextPrice) || nextPrice < 0) {
        throw new AppError("Price must be a non-negative number.", 400);
      }
      product.price = nextPrice;
      if (
        product.discount_price !== null &&
        product.discount_price !== undefined &&
        Number(product.discount_price) >= nextPrice
      ) {
        product.discount_price = null;
      }
    }

    if (req.body.discount_price !== undefined) {
      if (req.body.discount_price === "" || req.body.discount_price === null) {
        product.discount_price = null;
      } else {
        const nextDisc = Number(req.body.discount_price);
        if (Number.isNaN(nextDisc) || nextDisc < 0 || nextDisc >= product.price) {
          throw new AppError(
            "Discount price must be less than product price.",
            400
          );
        }
        product.discount_price = nextDisc;
      }
    }

    if (req.body.stock !== undefined) {
      const nextStock = Math.floor(Number(req.body.stock));
      if (Number.isNaN(nextStock) || nextStock < 0) {
        throw new AppError("Stock must be a non-negative integer.", 400);
      }
      product.stock = nextStock;
    }

    if (req.body.images !== undefined && Array.isArray(req.body.images)) {
      product.images = req.body.images.slice(0, 8);
    }

    if (typeof req.body.is_featured === "boolean") {
      product.is_featured = req.body.is_featured;
    }

    if (req.body.is_published !== undefined) {
      product.is_published = parsePublishedFlag(
        req.body.is_published,
        product.is_published
      );
    } else if (req.body.status !== undefined) {
      product.is_published = parsePublishedFlag(
        req.body.status,
        product.is_published
      );
    }

    if (typeof req.body.is_active === "boolean") {
      product.is_active = req.body.is_active;
    }

    if (req.body.specs && typeof req.body.specs === "object") {
      product.specs = {
        ...(product.specs?.toObject ? product.specs.toObject() : product.specs),
        ...req.body.specs,
      };
    }

    await product.save();

    const populated = await Product.findById(product._id)
      .populate("category_id", "name slug")
      .populate("brand_id", "name slug");

    return res.status(200).json({
      success: true,
      message: "Product updated successfully.",
      product: populated,
    });
  } catch (err) {
    next(err);
  }
};

// DELETE /api/products/:id (Admin - Soft Delete)
export const deleteProduct = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError("Invalid product ID.", 400);
    }

    const product = await Product.findById(id);
    if (!product || product.is_deleted) {
      throw new AppError("Product not found.", 404);
    }

    product.is_deleted = true;
    product.is_active = false;
    product.is_published = false;
    await product.save();

    return res.status(200).json({
      success: true,
      message: "Product soft-deleted successfully.",
    });
  } catch (err) {
    next(err);
  }
};