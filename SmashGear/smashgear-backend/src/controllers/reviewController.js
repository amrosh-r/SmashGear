import mongoose from "mongoose";
import Review from "../models/Review.js";
import Product from "../models/Product.js";
import Order from "../models/Order.js";
import { AppError } from "../utils/AppError.js";

// POST /api/reviews
export const createOrUpdateReview = async (req, res, next) => {
  try {
    const { product_id, rating, title = "", comment } = req.body;

    if (!mongoose.Types.ObjectId.isValid(product_id)) {
      throw new AppError("Invalid product ID.", 400);
    }

    const product = await Product.findOne({ _id: product_id, is_active: true });
    if (!product) {
      throw new AppError("Product not found.", 404);
    }

    // Verify customer received this product in a DELIVERED order
    const deliveredOrder = await Order.findOne({
      user_id: req.user._id,
      order_status: "DELIVERED",
      "items.product_id": product_id,
    }).sort({ delivered_at: -1 });

    if (!deliveredOrder) {
      throw new AppError(
        "Only customers who have received this product can submit a review.",
        403
      );
    }

    let review = await Review.findOne({
      product_id,
      user_id: req.user._id,
    });

    const isUpdate = Boolean(review);

    if (review) {
      review.rating = Number(rating);
      review.title = title;
      review.comment = comment;
      review.order_id = deliveredOrder._id;
      await review.save();
    } else {
      review = await Review.create({
        product_id,
        user_id: req.user._id,
        order_id: deliveredOrder._id,
        rating: Number(rating),
        title,
        comment,
        verified_purchase: true,
      });
    }

    const updatedProduct = await Product.findById(product_id).select(
      "average_rating review_count"
    );

    return res.status(isUpdate ? 200 : 201).json({
      success: true,
      message: isUpdate
        ? "Review updated successfully."
        : "Review submitted successfully.",
      review,
      product_rating: {
        average_rating: updatedProduct.average_rating,
        review_count: updatedProduct.review_count,
      },
    });
  } catch (err) {
    next(err);
  }
};

// GET /api/reviews/product/:productId
export const getProductReviews = async (req, res, next) => {
  try {
    const { productId } = req.params;
    const { page = 1, limit = 10 } = req.query;

    if (!mongoose.Types.ObjectId.isValid(productId)) {
      throw new AppError("Invalid product ID.", 400);
    }

    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(50, Math.max(1, Number(limit) || 10));
    const skip = (pageNum - 1) * limitNum;

    const [reviews, total, product] = await Promise.all([
      Review.find({ product_id: productId })
        .populate("user_id", "full_name")
        .sort({ created_at: -1 })
        .skip(skip)
        .limit(limitNum),
      Review.countDocuments({ product_id: productId }),
      Product.findById(productId).select("name average_rating review_count"),
    ]);

    if (!product) {
      throw new AppError("Product not found.", 404);
    }

    return res.status(200).json({
      success: true,
      product: {
        id: product._id,
        name: product.name,
        average_rating: product.average_rating,
        review_count: product.review_count,
      },
      total,
      page: pageNum,
      pages: Math.ceil(total / limitNum),
      reviews,
    });
  } catch (err) {
    next(err);
  }
};

// DELETE /api/reviews/:id
export const deleteReview = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError("Invalid review ID.", 400);
    }

    const review = await Review.findById(id);
    if (!review) {
      throw new AppError("Review not found.", 404);
    }

    const isOwner = review.user_id.toString() === req.user._id.toString();
    if (!isOwner && req.user.role !== "ADMIN") {
      throw new AppError("You do not have permission to delete this review.", 403);
    }

    await Review.findOneAndDelete({ _id: id });

    return res.status(200).json({
      success: true,
      message: "Review deleted successfully.",
    });
  } catch (err) {
    next(err);
  }
};