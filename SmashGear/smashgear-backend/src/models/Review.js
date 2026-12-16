import mongoose from "mongoose";
import Product from "./Product.js";

const reviewSchema = new mongoose.Schema(
  {
    product_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Product",
      required: true,
      index: true,
    },
    user_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    order_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Order",
      required: true,
    },
    rating: {
      type: Number,
      required: [true, "Rating is required"],
      min: [1, "Rating must be at least 1"],
      max: [5, "Rating cannot exceed 5"],
    },
    title: {
      type: String,
      trim: true,
      maxlength: 100,
      default: "",
    },
    comment: {
      type: String,
      required: [true, "Review comment is required"],
      trim: true,
      maxlength: 1000,
    },
    verified_purchase: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
  }
);

// Prevent duplicate reviews from the same user on the same product
reviewSchema.index({ product_id: 1, user_id: 1 }, { unique: true });

// Recalculate product rating stats
reviewSchema.statics.recalculateProductRating = async function (productId) {
  const stats = await this.aggregate([
    { $match: { product_id: new mongoose.Types.ObjectId(productId) } },
    {
      $group: {
        _id: "$product_id",
        review_count: { $sum: 1 },
        average_rating: { $avg: "$rating" },
      },
    },
  ]);

  if (stats.length > 0) {
    await Product.findByIdAndUpdate(productId, {
      review_count: stats[0].review_count,
      average_rating: Math.round(stats[0].average_rating * 10) / 10,
    });
  } else {
    await Product.findByIdAndUpdate(productId, {
      review_count: 0,
      average_rating: 0,
    });
  }
};

reviewSchema.post("save", async function () {
  await this.constructor.recalculateProductRating(this.product_id);
});

reviewSchema.post("findOneAndDelete", async function (doc) {
  if (doc) {
    await doc.constructor.recalculateProductRating(doc.product_id);
  }
});

export default mongoose.model("Review", reviewSchema);