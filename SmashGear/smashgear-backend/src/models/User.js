import mongoose from "mongoose";
import bcrypt from "bcryptjs";

const userSchema = new mongoose.Schema(
  {
    full_name: {
      type: String,
      required: true,
      trim: true,
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },

    phone: {
      type: String,
      required: function () {
        return !this.google_id;
      },
      validate: {
        validator: function (v) {
          if (!v && this.google_id) return true;
          return /^[6-9][0-9]{9}$/.test(String(v || "").trim());
        },
        message: "Enter a valid 10-digit Indian mobile number.",
      },
    },

    password_hash: {
      type: String,
      required: function () {
        return !this.google_id;
      },
    },

    google_id: {
      type: String,
      unique: true,
      sparse: true,
    },

    profile_image_url: {
      type: String,
      trim: true,
      default: "",
    },

    role: {
      type: String,
      enum: ["CUSTOMER", "ADMIN"],
      default: "CUSTOMER",
    },

    is_verified: {
      type: Boolean,
      default: false,
    },

    is_blocked: {
      type: Boolean,
      default: false,
    },

    blocked_at: {
      type: Date,
      default: null,
    },

    blocked_reason: {
      type: String,
      default: null,
    },

    wallet_balance_paise: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: {
      createdAt: "created_at",
      updatedAt: "updated_at",
    },
  }
);

userSchema.pre("save", async function () {
  if (!this.isModified("password_hash") || !this.password_hash) {
    return;
  }

  const saltRounds = Number(process.env.BCRYPT_SALT_ROUNDS || 10);
  this.password_hash = await bcrypt.hash(this.password_hash, saltRounds);
});

userSchema.methods.comparePassword = async function (candidatePassword) {
  if (!this.password_hash) return false;
  return bcrypt.compare(candidatePassword, this.password_hash);
};

const User = mongoose.model("User", userSchema);

export default User;