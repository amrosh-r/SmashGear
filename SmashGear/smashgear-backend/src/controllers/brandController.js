// controllers/brandController.js
import mongoose from "mongoose";
import Brand from "../models/Brand.js";
import { AppError } from "../utils/AppError.js";

const toSlug = (text) =>
  String(text || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

export const getBrands = async (req, res, next) => {
  try {
    const {
      search = "",
      page = 1,
      limit = 10,
      includeDeleted = "false",
      onlyActive = "false",
    } = req.query;

    const filter = {};
    if (String(includeDeleted) !== "true") {
      filter.is_deleted = false;
    }
    if (String(onlyActive) === "true") {
      filter.is_active = true;
      filter.is_deleted = false;
    }
    if (String(search).trim()) {
      const rx = new RegExp(String(search).trim(), "i");
      filter.$or = [{ name: rx }, { description: rx }];
    }

    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(100, Math.max(1, Number(limit) || 10));
    const skip = (pageNum - 1) * limitNum;

    const [brands, total] = await Promise.all([
      Brand.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limitNum),
      Brand.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      total,
      page: pageNum,
      pages: Math.ceil(total / limitNum),
      brands,
    });
  } catch (err) {
    next(err);
  }
};

export const createBrand = async (req, res, next) => {
  try {
    const name = String(req.body.name || "").trim();
    const slug = toSlug(req.body.slug || name);
    const description = String(req.body.description || "").trim();
    const logo_url = String(req.body.logo_url || "").trim();
    const is_active =
      typeof req.body.is_active === "boolean" ? req.body.is_active : true;

    const existing = await Brand.findOne({ slug, is_deleted: false });
    if (existing) {
      throw new AppError("A brand with this name already exists.", 409);
    }

    const brand = await Brand.create({
      name,
      slug: `${slug}-${Date.now().toString(36).slice(-4)}`,
      description,
      logo_url,
      is_active,
    });

    return res.status(201).json({
      success: true,
      message: "Brand created successfully.",
      brand,
    });
  } catch (err) {
    next(err);
  }
};

export const updateBrand = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError("Invalid brand ID.", 400);
    }

    const brand = await Brand.findById(id);
    if (!brand || brand.is_deleted) {
      throw new AppError("Brand not found.", 404);
    }

    if (req.body.name !== undefined) {
      brand.name = String(req.body.name).trim();
    }
    if (req.body.description !== undefined) {
      brand.description = String(req.body.description).trim();
    }
    if (req.body.logo_url !== undefined) {
      brand.logo_url = String(req.body.logo_url).trim();
    }
    if (typeof req.body.is_active === "boolean") {
      brand.is_active = req.body.is_active;
    }

    await brand.save();
    return res.status(200).json({
      success: true,
      message: "Brand updated successfully.",
      brand,
    });
  } catch (err) {
    next(err);
  }
};

export const softDeleteBrand = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError("Invalid brand ID.", 400);
    }

    const brand = await Brand.findById(id);
    if (!brand || brand.is_deleted) {
      throw new AppError("Brand not found.", 404);
    }

    brand.is_deleted = true;
    brand.is_active = false;
    brand.deleted_at = new Date();
    await brand.save();

    return res.status(200).json({
      success: true,
      message: "Brand soft-deleted successfully.",
    });
  } catch (err) {
    next(err);
  }
};