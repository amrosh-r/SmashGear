// controllers/categoryController.js
import mongoose from "mongoose";
import Category from "../models/Category.js";
import { AppError } from "../utils/AppError.js";

const toSlug = (text) =>
  String(text || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

export const getCategories = async (req, res, next) => {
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

    const [categories, total] = await Promise.all([
      Category.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limitNum),
      Category.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      total,
      page: pageNum,
      pages: Math.ceil(total / limitNum),
      categories,
    });
  } catch (err) {
    next(err);
  }
};

export const createCategory = async (req, res, next) => {
  try {
    const name = String(req.body.name || "").trim();
    const slug = toSlug(req.body.slug || name);
    const description = String(req.body.description || "").trim();
    const image_url = String(req.body.image_url || "").trim();
    const is_active =
      typeof req.body.is_active === "boolean" ? req.body.is_active : true;

    const existing = await Category.findOne({ slug, is_deleted: false });
    if (existing) {
      throw new AppError("A category with this name already exists.", 409);
    }

    const category = await Category.create({
      name,
      slug: `${slug}-${Date.now().toString(36).slice(-4)}`,
      description,
      image_url,
      is_active,
    });

    return res.status(201).json({
      success: true,
      message: "Category created successfully.",
      category,
    });
  } catch (err) {
    next(err);
  }
};

export const updateCategory = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError("Invalid category ID.", 400);
    }

    const category = await Category.findById(id);
    if (!category || category.is_deleted) {
      throw new AppError("Category not found.", 404);
    }

    if (req.body.name !== undefined) {
      category.name = String(req.body.name).trim();
    }
    if (req.body.description !== undefined) {
      category.description = String(req.body.description).trim();
    }
    if (req.body.image_url !== undefined) {
      category.image_url = String(req.body.image_url).trim();
    }
    if (typeof req.body.is_active === "boolean") {
      category.is_active = req.body.is_active;
    }

    await category.save();
    return res.status(200).json({
      success: true,
      message: "Category updated successfully.",
      category,
    });
  } catch (err) {
    next(err);
  }
};

export const softDeleteCategory = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError("Invalid category ID.", 400);
    }

    const category = await Category.findById(id);
    if (!category || category.is_deleted) {
      throw new AppError("Category not found.", 404);
    }

    category.is_deleted = true;
    category.is_active = false;
    category.deleted_at = new Date();
    await category.save();

    return res.status(200).json({
      success: true,
      message: "Category soft-deleted successfully.",
    });
  } catch (err) {
    next(err);
  }
};