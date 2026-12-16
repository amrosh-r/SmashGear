import crypto from "crypto";
import nodemailer from "nodemailer";
import { EmailOtp } from "../models/EmailOtp.js";
import { AppError } from "./AppError.js";

const getOtpConfig = () => ({
  cooldownSec: Number(process.env.OTP_RESEND_COOLDOWN_SEC || 60),
  expiryMinutes: Number(process.env.OTP_EXPIRY_MINUTES || 2),
  maxAttempts: Number(process.env.OTP_MAX_ATTEMPTS || 5),
});

const getTransporter = () => {
  const port = Number(process.env.SMTP_PORT || 587);
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
};

const generateSixDigitOtp = () => crypto.randomInt(100000, 999999).toString();

const hashOtp = (otp) =>
  crypto
    .createHmac("sha256", process.env.OTP_SECRET || "fallback_otp_secret")
    .update(String(otp || "").trim())
    .digest("hex");

const getPurposeCopy = (purpose, expiryMinutes) => {
  switch (purpose) {
    case "REGISTRATION":
      return {
        subject: "SmashGear — Verify your account OTP",
        title: "Verify Your SmashGear Account",
        body: `Use the OTP below (valid for ${expiryMinutes} minute(s)) to complete your registration:`,
      };
    case "PASSWORD_RESET":
      return {
        subject: "SmashGear — Password reset OTP",
        title: "Reset Your Password",
        body: `Use the OTP below (valid for ${expiryMinutes} minute(s)) to reset your password:`,
      };
    case "EMAIL_CHANGE":
      return {
        subject: "SmashGear — Confirm your new email OTP",
        title: "Confirm Your New Email Address",
        body: `Use the OTP below (valid for ${expiryMinutes} minute(s)) to verify this email change:`,
      };
    default:
      throw new AppError("Invalid OTP purpose", 400);
  }
};

export const sendOtpEmail = async ({ targetEmail, purpose, otp }) => {
  const { expiryMinutes } = getOtpConfig();

  if (
    !process.env.SMTP_HOST ||
    !process.env.SMTP_USER ||
    !process.env.SMTP_PASS
  ) {
    console.log(
      `[DEV OTP] [${purpose}] -> ${targetEmail}: ${otp} (expires in ${expiryMinutes}m)`
    );
    return;
  }

  const copy = getPurposeCopy(purpose, expiryMinutes);
  const transporter = getTransporter();

  try {
    await transporter.sendMail({
      from: process.env.SMTP_FROM || process.env.SMTP_USER,
      to: targetEmail,
      subject: copy.subject,
      html: `
        <div style="font-family: Arial, sans-serif; background:#0B0F13; color:#ffffff; padding:24px; border-radius:12px;">
          <h2 style="color:#95E116; margin-top:0;">${copy.title}</h2>
          <p style="color:#c9d1d9;">${copy.body}</p>
          <div style="font-size:28px; font-weight:bold; letter-spacing:6px; background:#14191F; padding:14px 20px; border-radius:8px; display:inline-block; color:#95E116; margin:12px 0;">
            ${otp}
          </div>
          <p style="color:#8b949e; font-size:13px;">This OTP expires in ${expiryMinutes} minute(s). Do not share it with anyone.</p>
        </div>
      `,
    });
  } catch (mailErr) {
    console.error("[OTP MAIL ERROR]:", mailErr.message);
    throw new AppError(
      "Failed to send OTP email. Check SMTP configuration.",
      500
    );
  }
};

export const createAndSendOtp = async ({
  userId = null,
  targetEmail,
  purpose,
}) => {
  const normalizedEmail = String(targetEmail || "").toLowerCase().trim();
  const { cooldownSec, expiryMinutes } = getOtpConfig();
  const now = new Date();

  const latestOtp = await EmailOtp.findOne({
    target_email: normalizedEmail,
    purpose,
  }).sort({ created_at: -1 });

  if (latestOtp) {
    const elapsedSec =
      (now.getTime() - new Date(latestOtp.created_at).getTime()) / 1000;
    if (elapsedSec < cooldownSec) {
      const waitSec = Math.ceil(cooldownSec - elapsedSec);
      throw new AppError(
        `Please wait ${waitSec}s before requesting another OTP.`,
        429
      );
    }
  }

  await EmailOtp.updateMany(
    {
      target_email: normalizedEmail,
      purpose,
      used_at: null,
      invalidated_at: null,
    },
    { $set: { invalidated_at: now } }
  );

  const plainOtp = generateSixDigitOtp();
  const expiresAt = new Date(now.getTime() + expiryMinutes * 60 * 1000);

  const otpDoc = await EmailOtp.create({
    user_id: userId,
    target_email: normalizedEmail,
    purpose,
    code_hash: hashOtp(plainOtp),
    expires_at: expiresAt,
  });

  await sendOtpEmail({
    targetEmail: normalizedEmail,
    purpose,
    otp: plainOtp,
  });

  return {
    otpId: otpDoc._id,
    expiresAt,
    resendAfterSec: cooldownSec,
  };
};

export const verifyOtpCode = async ({
  targetEmail,
  purpose,
  otp,
  consume = true,
}) => {
  const normalizedEmail = String(targetEmail || "").toLowerCase().trim();
  const { maxAttempts } = getOtpConfig();
  const now = new Date();

  const otpRecord = await EmailOtp.findOne({
    target_email: normalizedEmail,
    purpose,
    used_at: null,
    invalidated_at: null,
  }).sort({ created_at: -1 });

  if (!otpRecord) {
    throw new AppError("No active OTP found. Please request a new OTP.", 400);
  }

  if (new Date(otpRecord.expires_at) <= now) {
    otpRecord.invalidated_at = now;
    await otpRecord.save();
    throw new AppError("OTP has expired. Please request a new one.", 400);
  }

  if (otpRecord.attempts >= maxAttempts) {
    otpRecord.invalidated_at = now;
    await otpRecord.save();
    throw new AppError(
      "Maximum OTP attempts exceeded. Please request a new OTP.",
      429
    );
  }

  const incomingHash = hashOtp(otp);
  const storedBuf = Buffer.from(otpRecord.code_hash, "hex");
  const incomingBuf = Buffer.from(incomingHash, "hex");

  const isMatch =
    storedBuf.length === incomingBuf.length &&
    crypto.timingSafeEqual(storedBuf, incomingBuf);

  if (!isMatch) {
    otpRecord.attempts += 1;
    if (otpRecord.attempts >= maxAttempts) {
      otpRecord.invalidated_at = now;
    }
    await otpRecord.save();
    const remaining = Math.max(0, maxAttempts - otpRecord.attempts);
    throw new AppError(
      remaining > 0
        ? `Invalid OTP. ${remaining} attempt(s) remaining.`
        : "Invalid OTP. Maximum attempts reached; request a new OTP.",
      400
    );
  }

  if (consume) {
    otpRecord.used_at = now;
    await otpRecord.save();
  }

  return otpRecord;
};