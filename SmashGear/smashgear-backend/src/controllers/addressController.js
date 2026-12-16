import mongoose from "mongoose";
import Address from "../models/Address.js";
import { AppError } from "../utils/AppError.js";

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

    const existingCount = await Address.countDocuments({ user_id: userId });
    const shouldBeDefault = existingCount === 0 || Boolean(is_default);

    if (shouldBeDefault && existingCount > 0) {
      await Address.updateMany({ user_id: userId }, { $set: { is_default: false } });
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

    if (req.body.is_default === true && !address.is_default) {
      await Address.updateMany(
        { user_id: req.user._id, _id: { $ne: address._id } },
        { $set: { is_default: false } }
      );
      address.is_default = true;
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

    // If the deleted address was default, promote the most recent remaining address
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