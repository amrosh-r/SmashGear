import mongoose from "mongoose";
import User from "../models/User.js";
import Address from "../models/Address.js";
import { createAndSendOtp, verifyOtpCode } from "../utils/otpService.js";
import { AppError } from "../utils/AppError.js";

const formatUserProfile = (user) => ({
  id: user._id,
  full_name: user.full_name,
  email: user.email,
  phone: user.phone || "",
  profile_image_url: user.profile_image_url || "",
  wallet_balance_paise: Number(user.wallet_balance_paise ?? 0),
  role: user.role,
  is_verified: user.is_verified,
  is_blocked: Boolean(user.is_blocked),
  blocked_at: user.blocked_at || null,
  blocked_reason: user.blocked_reason || null,
  created_at: user.created_at,
});

// GET /api/users/profile
export const getUserProfile = async (req, res, next) => {
  try {
    const [user, defaultAddress] = await Promise.all([
      User.findById(req.user._id),
      Address.findOne({ user_id: req.user._id, is_default: true }),
    ]);

    if (!user) {
      throw new AppError("User not found.", 404);
    }

    return res.status(200).json({
      success: true,
      profile: formatUserProfile(user),
      default_address: defaultAddress || null,
    });
  } catch (err) {
    next(err);
  }
};

// PATCH /api/users/profile
export const updateUserProfile = async (req, res, next) => {
  try {
    const { full_name, phone, profile_image_url } = req.body;

    const user = await User.findById(req.user._id);
    if (!user) {
      throw new AppError("User not found.", 404);
    }

    if (full_name !== undefined) {
      user.full_name = String(full_name).trim();
    }
    if (phone !== undefined) {
      user.phone = String(phone).trim();
    }
    if (profile_image_url !== undefined) {
      user.profile_image_url = String(profile_image_url).trim();
    }

    await user.save();

    return res.status(200).json({
      success: true,
      message: "Profile updated successfully.",
      profile: formatUserProfile(user),
    });
  } catch (err) {
    next(err);
  }
};

// PATCH /api/users/change-password
export const changePassword = async (req, res, next) => {
  try {
    const { current_password, new_password } = req.body;

    if (current_password === new_password) {
      throw new AppError("New password must be different from your current password.", 400);
    }

    const user = await User.findById(req.user._id).select("+password_hash");
    if (!user) {
      throw new AppError("User not found.", 404);
    }

    const isMatch = await user.comparePassword(current_password);
    if (!isMatch) {
      throw new AppError("Current password is incorrect.", 401);
    }

    // Assigning plain text triggers User's pre('save') bcrypt hook
    user.password_hash = new_password;
    await user.save();

    return res.status(200).json({
      success: true,
      message: "Password changed successfully.",
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/users/request-email-change
export const requestEmailChange = async (req, res, next) => {
  try {
    const normalizedNewEmail = req.body.new_email.toLowerCase().trim();

    if (normalizedNewEmail === req.user.email) {
      throw new AppError("New email must be different from your current email.", 400);
    }

    const existingUser = await User.findOne({ email: normalizedNewEmail });
    if (existingUser) {
      throw new AppError("This email address is already in use.", 409);
    }

    const otpMeta = await createAndSendOtp({
      userId: req.user._id,
      targetEmail: normalizedNewEmail,
      purpose: "EMAIL_CHANGE",
    });

    return res.status(200).json({
      success: true,
      message: "Verification OTP sent to your new email address.",
      data: {
        new_email: normalizedNewEmail,
        expires_at: otpMeta.expiresAt,
        resend_after_sec: otpMeta.resendAfterSec,
      },
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/users/verify-email-change
export const verifyEmailChange = async (req, res, next) => {
  try {
    const normalizedNewEmail = req.body.new_email.toLowerCase().trim();
    const { otp } = req.body;

    const existingUser = await User.findOne({ email: normalizedNewEmail });
    if (existingUser) {
      throw new AppError("This email address is already in use.", 409);
    }

    await verifyOtpCode({
      targetEmail: normalizedNewEmail,
      purpose: "EMAIL_CHANGE",
      otp,
      consume: true,
    });

    const user = await User.findById(req.user._id);
    if (!user) {
      throw new AppError("User not found.", 404);
    }

    user.email = normalizedNewEmail;
    await user.save();

    return res.status(200).json({
      success: true,
      message: "Email address updated successfully.",
      profile: formatUserProfile(user),
    });
  } catch (err) {
    next(err);
  }
};

// ==========================================
// ADMIN USER MANAGEMENT ENDPOINTS
// ==========================================

// GET /api/users?search=&page=1&limit=10
export const getAllUsers = async (req, res, next) => {
  try {
    const { search = "", page = 1, limit = 10, role } = req.query;

    const filter = {};
    if (role && ["CUSTOMER", "ADMIN"].includes(role.toUpperCase())) {
      filter.role = role.toUpperCase();
    }

    if (search.trim()) {
      const regex = new RegExp(search.trim(), "i");
      filter.$or = [{ full_name: regex }, { email: regex }, { phone: regex }];
    }

    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(50, Math.max(1, Number(limit) || 10));
    const skip = (pageNum - 1) * limitNum;

    const [users, total] = await Promise.all([
      User.find(filter)
        .select("-password_hash")
        .sort({ created_at: -1 })
        .skip(skip)
        .limit(limitNum),
      User.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      total,
      page: pageNum,
      pages: Math.ceil(total / limitNum),
      users: users.map(formatUserProfile),
    });
  } catch (err) {
    next(err);
  }
};

// PATCH /api/users/:id/block
export const toggleBlockUser = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { is_blocked, reason } = req.body || {};

    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError("Invalid user ID.", 400);
    }

    if (id === req.user._id.toString()) {
      throw new AppError("You cannot block your own account.", 400);
    }

    const user = await User.findById(id);
    if (!user) {
      throw new AppError("User not found.", 404);
    }

    if (user.role === "ADMIN") {
      throw new AppError("Admin accounts cannot be blocked.", 403);
    }

    const nextBlocked =
      typeof is_blocked === "boolean" ? is_blocked : !user.is_blocked;

    user.is_blocked = nextBlocked;
    user.blocked_at = nextBlocked ? new Date() : null;
    user.blocked_reason = nextBlocked
      ? reason || "Blocked by administrator."
      : null;

    await user.save();

    return res.status(200).json({
      success: true,
      message: nextBlocked
        ? "User blocked successfully."
        : "User unblocked successfully.",
      user: formatUserProfile(user),
    });
  } catch (err) {
    next(err);
  }
};