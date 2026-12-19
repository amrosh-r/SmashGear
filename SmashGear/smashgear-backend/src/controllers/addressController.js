import mongoose from "mongoose";
import Address from "../models/Address.js";
import { AppError } from "../utils/AppError.js";

const parseBoolean = (val, fallback = false) => {
  if (typeof val === "boolean") return val;
  if (typeof val === "string") {
    const normalized = val.trim().toLowerCase();
    if (normalized === "true") return true;
    if (normalized === "false") return false;
  }
  return fallback;
};

// GET /api/addresses
export const getAddresses = async (req, res, next) => {
  try {
    const addresses = await Address.find({ user_id: req.user._id }).sort({
      is_default: -1,
      created_at: -1,
    });

    return res.status(200).json({
      success: true,
      count: addresses.length,
      addresses,
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/addresses
export const addAddress = async (req, res, next) => {
  try {
    const userId = req.user._id;
    const {
      label,
      full_name,
      phone,
      address_line1,
      address_line2,
      landmark,
      city,
      state,
      pincode,
      is_default,
    } = req.body;

    const wantsDefault = parseBoolean(is_default, false);
    const existingCount = await Address.countDocuments({ user_id: userId });
    const shouldBeDefault = existingCount === 0 || wantsDefault;

    if (shouldBeDefault && existingCount > 0) {
      await Address.updateMany(
        { user_id: userId },
        { $set: { is_default: false } }
      );
    }

    const address = await Address.create({
      user_id: userId,
      label: label || "HOME",
      full_name,
      phone,
      address_line1,
      address_line2,
      landmark,
      city,
      state,
      pincode,
      is_default: shouldBeDefault,
    });

    return res.status(201).json({
      success: true,
      message: "Address added successfully.",
      address,
    });
  } catch (err) {
    next(err);
  }
};

// PATCH /api/addresses/:id
export const updateAddress = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError("Invalid address ID.", 400);
    }

    const address = await Address.findOne({ _id: id, user_id: req.user._id });
    if (!address) {
      throw new AppError("Address not found.", 404);
    }

    const allowedFields = [
      "label",
      "full_name",
      "phone",
      "address_line1",
      "address_line2",
      "landmark",
      "city",
      "state",
      "pincode",
    ];

    allowedFields.forEach((field) => {
      if (req.body[field] !== undefined) {
        address[field] = req.body[field];
      }
    });

    if (req.body.is_default !== undefined) {
      const wantsDefault = parseBoolean(req.body.is_default, address.is_default);
      if (wantsDefault && !address.is_default) {
        await Address.updateMany(
          { user_id: req.user._id, _id: { $ne: address._id } },
          { $set: { is_default: false } }
        );
        address.is_default = true;
      } else if (!wantsDefault && address.is_default) {
        const replacement = await Address.findOne({
          user_id: req.user._id,
          _id: { $ne: address._id },
        }).sort({ created_at: -1 });

        if (replacement) {
          address.is_default = false;
          replacement.is_default = true;
          await replacement.save();
        }
      }
    }

    await address.save();

    return res.status(200).json({
      success: true,
      message: "Address updated successfully.",
      address,
    });
  } catch (err) {
    next(err);
  }
};

// PATCH /api/addresses/:id/default
export const setDefaultAddress = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError("Invalid address ID.", 400);
    }

    const address = await Address.findOne({ _id: id, user_id: req.user._id });
    if (!address) {
      throw new AppError("Address not found.", 404);
    }

    await Address.updateMany(
      { user_id: req.user._id, _id: { $ne: address._id } },
      { $set: { is_default: false } }
    );

    address.is_default = true;
    await address.save();

    return res.status(200).json({
      success: true,
      message: "Default address updated.",
      address,
    });
  } catch (err) {
    next(err);
  }
};

// DELETE /api/addresses/:id
export const deleteAddress = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError("Invalid address ID.", 400);
    }

    const address = await Address.findOneAndDelete({
      _id: id,
      user_id: req.user._id,
    });

    if (!address) {
      throw new AppError("Address not found.", 404);
    }

    if (address.is_default) {
      const nextDefault = await Address.findOne({ user_id: req.user._id }).sort({
        created_at: -1,
      });
      if (nextDefault) {
        nextDefault.is_default = true;
        await nextDefault.save();
      }
    }

    return res.status(200).json({
      success: true,
      message: "Address deleted successfully.",
    });
  } catch (err) {
    next(err);
  }
};