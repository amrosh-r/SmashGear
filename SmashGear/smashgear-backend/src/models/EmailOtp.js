import mongoose from 'mongoose';

const emailOtpSchema = new mongoose.Schema(
  {
    user_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    target_email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    purpose: {
      type: String,
      enum: ['REGISTRATION', 'PASSWORD_RESET', 'EMAIL_CHANGE'],
      required: true,
    },
    code_hash: {
      type: String,
      required: true,
    },
    attempts: {
      type: Number,
      default: 0,
    },
    expires_at: {
      type: Date,
      required: true,
      index: { expireAfterSeconds: 0 },
    },
    used_at: {
      type: Date,
      default: null,
    },
    invalidated_at: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: {
      createdAt: 'created_at',
      updatedAt: 'updated_at',
    },
  }
);

emailOtpSchema.index({ target_email: 1, purpose: 1, created_at: -1 });

export const EmailOtp = mongoose.model('EmailOtp', emailOtpSchema);