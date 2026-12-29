import mongoose from "mongoose";

const productSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Product name is required"],
      trim: true,
      maxlength: 140,
    },
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    category_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Category",
      required: [true, "Category is required"],
      index: true,
    },
    brand_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Brand",
      default: null,
      index: true,
    },
    brand: {
      type: String,
      trim: true,
      default: "",
      index: true,
    },
    description: {
      type: String,
      trim: true,
      default: "",
      maxlength: 1500,
    },
    price: {
      type: Number,
      required: [true, "Price is required"],
      min: [0, "Price cannot be negative"],
    },
    discount_price: {
      type: Number,
      min: [0, "Discount price cannot be negative"],
      default: null,
    },
    stock: {
      type: Number,
      required: true,
      min: [0, "Stock cannot be negative"],
      default: 0,
    },
    images: {
      type: [String],
      default: [],
    },
    specs: {
      weight_class: {
        type: String,
        trim: true,
        enum: ["", "3U", "4U", "5U", "6U", "N/A"],
        default: "",
      },
      grip_size: {
        type: String,
        trim: true,
        enum: ["", "G4", "G5", "G6", "N/A"],
        default: "",
      },
      balance: {
        type: String,
        trim: true,
        enum: ["", "Head Heavy", "Even Balance", "Head Light", "N/A"],
        default: "",
      },
      flex: {
        type: String,
        trim: true,
        enum: ["", "Extra Stiff", "Stiff", "Medium", "Flexible", "N/A"],
        default: "",
      },
      max_tension_lbs: {
        type: Number,
        min: 15,
        max: 45,
        default: null,
      },
      material: {
        type: String,
        trim: true,
        default: "",
      },
      size_label: {
        type: String,
        trim: true,
        default: "",
      },
    },
    is_featured: {
      type: Boolean,
      default: false,
    },
    is_published: {
      type: Boolean,
      default: true,
      index: true,
    },
    is_active: {
      type: Boolean,
      default: true,
      index: true,
    },
    is_deleted: {
      type: Boolean,
      default: false,
      index: true,
    },
    deleted_at: {
      type: Date,
      default: null,
    },
    average_rating: {
      type: Number,
      default: 0,
      min: 0,
      max: 5,
    },
    review_count: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
  }
);

productSchema.index({ name: "text", brand: "text", description: "text" });

export default mongoose.model("Product", productSchema);