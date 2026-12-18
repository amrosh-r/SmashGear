import React, { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import axiosClient from "../api/axiosClient";
import { useAuth } from "../context/authContext";
import "../style/pagescss/editProfile.css";

const DISPOSABLE_DOMAINS = new Set([
  "mailinator.com",
  "guerrillamail.com",
  "10minutemail.com",
  "tempmail.com",
  "yopmail.com",
  "throwaway.email",
  "fakeinbox.com",
  "trashmail.com",
]);

const STRICT_EMAIL_REGEX =
  /^(?!.*\.\.)[a-zA-Z0-9](?:[a-zA-Z0-9._%+-]{1,62}[a-zA-Z0-9])?@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z]{2,})+$/;

const validateStrictEmail = (rawEmail = "") => {
  const email = String(rawEmail).trim().toLowerCase();
  if (!email) return "Email address is required.";
  if (!STRICT_EMAIL_REGEX.test(email)) {
    return "Enter a valid email address (e.g. name@example.com).";
  }
  const [localPart, domain] = email.split("@");
  if (/^\d+$/.test(localPart)) {
    return "Email username cannot contain only numbers.";
  }
  if (localPart.length < 3 || !/[a-z]/.test(localPart)) {
    return "Enter a realistic email address with at least 3 characters before @.";
  }
  if (DISPOSABLE_DOMAINS.has(domain)) {
    return "Temporary or disposable email addresses are not allowed.";
  }
  return "";
};

const EditProfile = () => {
  const { user, refreshUser } = useAuth();

  const [profileForm, setProfileForm] = useState({
    full_name: "",
    phone: "",
    profile_image_url: "",
  });
  const [profileMsg, setProfileMsg] = useState("");
  const [profileErr, setProfileErr] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);

  const [passForm, setPassForm] = useState({
    current_password: "",
    new_password: "",
    confirm_password: "",
  });
  const [passMsg, setPassMsg] = useState("");
  const [passErr, setPassErr] = useState("");
  const [savingPass, setSavingPass] = useState(false);

  const [newEmail, setNewEmail] = useState("");
  const [emailOtp, setEmailOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [resendLeft, setResendLeft] = useState(0);
  const [emailMsg, setEmailMsg] = useState("");
  const [emailErr, setEmailErr] = useState("");
  const [emailLoading, setEmailLoading] = useState(false);

  useEffect(() => {
    let active = true;
    const loadCurrent = async () => {
      try {
        const { data } = await axiosClient.get("/users/profile");
        const p = data?.profile || data?.user || user;
        if (active && p) {
          setProfileForm({
            full_name: p.full_name || "",
            phone: p.phone || "",
            profile_image_url: p.profile_image_url || "",
          });
        }
      } catch {
        if (active && user) {
          setProfileForm({
            full_name: user.full_name || "",
            phone: user.phone || "",
            profile_image_url: user.profile_image_url || "",
          });
        }
      }
    };
    loadCurrent();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (resendLeft <= 0) return;
    const t = setInterval(() => {
      setResendLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(t);
  }, [resendLeft]);

  const handlePhotoFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setProfileErr("");
    setProfileMsg("");

    if (!file.type.startsWith("image/")) {
      setProfileErr("Please select a valid image file (JPG, PNG, WEBP).");
      e.target.value = "";
      return;
    }

    const maxBytes = 5 * 1024 * 1024;
    if (file.size > maxBytes) {
      setProfileErr("Image size must be under 5 MB.");
      e.target.value = "";
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSize = 400;
        let { width, height } = img;

        if (width > maxSize || height > maxSize) {
          if (width > height) {
            height = Math.round((height * maxSize) / width);
            width = maxSize;
          } else {
            width = Math.round((width * maxSize) / height);
            height = maxSize;
          }
        }

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);

        const compressedDataUrl = canvas.toDataURL("image/jpeg", 0.75);
        setProfileForm((p) => ({
          ...p,
          profile_image_url: compressedDataUrl,
        }));
      };
      img.onerror = () => {
        setProfileErr("Could not process the selected image.");
      };
      img.src = reader.result;
    };
    reader.onerror = () => {
      setProfileErr("Could not read selected image file.");
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleProfileSave = async (e) => {
    e.preventDefault();
    setProfileMsg("");
    setProfileErr("");

    if (profileForm.full_name.trim().length < 2) {
      setProfileErr("Full name must be at least 2 characters.");
      return;
    }
    if (profileForm.phone && !/^[6-9][0-9]{9}$/.test(profileForm.phone.trim())) {
      setProfileErr("Enter a valid 10-digit Indian mobile number.");
      return;
    }

    setSavingProfile(true);
    try {
      const { data } = await axiosClient.patch("/users/profile", {
        full_name: profileForm.full_name.trim(),
        phone: profileForm.phone.trim(),
        profile_image_url: profileForm.profile_image_url.trim(),
      });
      const updated = data?.profile || data?.user;
      if (updated) {
        setProfileForm({
          full_name: updated.full_name || profileForm.full_name.trim(),
          phone: updated.phone || profileForm.phone.trim(),
          profile_image_url:
            updated.profile_image_url ?? profileForm.profile_image_url.trim(),
        });
      }
      setProfileMsg(data.message || "Profile updated successfully.");
      await refreshUser();
    } catch (err) {
      const detail = err.response?.data?.errors?.[0]?.message;
      setProfileErr(
        detail || err.response?.data?.message || "Failed to update profile."
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    setPassMsg("");
    setPassErr("");

    if (!passForm.current_password) {
      setPassErr("Current password is required.");
      return;
    }
    if (passForm.new_password.length < 8) {
      setPassErr("New password must be at least 8 characters.");
      return;
    }
    if (passForm.new_password !== passForm.confirm_password) {
      setPassErr("New passwords do not match.");
      return;
    }

    setSavingPass(true);
    try {
      const { data } = await axiosClient.patch("/users/change-password", {
        current_password: passForm.current_password,
        new_password: passForm.new_password,
      });
      setPassMsg(data.message || "Password updated successfully.");
      setPassForm({
        current_password: "",
        new_password: "",
        confirm_password: "",
      });
    } catch (err) {
      const detail = err.response?.data?.errors?.[0]?.message;
      setPassErr(
        detail || err.response?.data?.message || "Failed to update password."
      );
    } finally {
      setSavingPass(false);
    }
  };

  const handleRequestEmailOtp = async (e) => {
    e.preventDefault();
    setEmailMsg("");
    setEmailErr("");

    const validationErr = validateStrictEmail(newEmail);
    if (validationErr) {
      setEmailErr(validationErr);
      return;
    }

    setEmailLoading(true);
    try {
      const { data } = await axiosClient.post("/users/request-email-change", {
        new_email: newEmail.trim().toLowerCase(),
      });
      setOtpSent(true);
      setResendLeft(Number(data?.data?.resend_after_sec ?? 60));
      setEmailMsg(data.message || "Verification OTP sent to your new email.");
    } catch (err) {
      const detail = err.response?.data?.errors?.[0]?.message;
      setEmailErr(
        detail || err.response?.data?.message || "Could not send email OTP."
      );
    } finally {
      setEmailLoading(false);
    }
  };

  const handleVerifyEmailOtp = async (e) => {
    e.preventDefault();
    setEmailMsg("");
    setEmailErr("");

    if (!/^\d{6}$/.test(emailOtp.trim())) {
      setEmailErr("Enter the 6-digit OTP.");
      return;
    }

    setEmailLoading(true);
    try {
      const { data } = await axiosClient.post("/users/verify-email-change", {
        new_email: newEmail.trim().toLowerCase(),
        otp: emailOtp.trim(),
      });
      setEmailMsg(data.message || "Email address verified and updated.");
      setOtpSent(false);
      setNewEmail("");
      setEmailOtp("");
      await refreshUser();
    } catch (err) {
      const detail = err.response?.data?.errors?.[0]?.message;
      setEmailErr(
        detail || err.response?.data?.message || "OTP verification failed."
      );
    } finally {
      setEmailLoading(false);
    }
  };

  const isDataUrl = profileForm.profile_image_url.startsWith("data:");

  return (
    <div className="edit-profile-page max-w-[780px] mx-auto px-5 lg:px-8 py-10 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2 h-2 rounded-full bg-lime-bright" />
            <span className="text-[11px] text-lime-bright tracking-widest uppercase font-bold">
              Security &amp; Identity
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
            Edit Profile Settings
          </h1>
        </div>

        <Link
          to="/profile"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-surface-card hover:bg-surface-high border border-card-border text-xs font-bold uppercase tracking-wider text-neutral-300 hover:text-white transition-colors self-start sm:self-auto"
        >
          <span>← Back to Profile</span>
        </Link>
      </div>

      <section className="p-6 sm:p-7 rounded-2xl bg-surface-card border border-card-border shadow-xl">
        <h2 className="text-lg font-extrabold text-white mb-4">
          Personal Details
        </h2>

        {profileErr && (
          <div className="mb-4 p-3 rounded-xl bg-red-950/60 border border-red-500/40 text-red-200 text-xs">
            {profileErr}
          </div>
        )}
        {profileMsg && (
          <div className="mb-4 p-3 rounded-xl bg-lime/10 border border-lime/40 text-lime-bright text-xs">
            {profileMsg}
          </div>
        )}

        <form onSubmit={handleProfileSave} className="space-y-4" noValidate>
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 p-4 rounded-xl bg-obsidian border border-card-border">
            {profileForm.profile_image_url ? (
              <img
                src={profileForm.profile_image_url}
                alt="Profile preview"
                className="w-20 h-20 rounded-full object-cover border-2 border-lime/60 shrink-0"
                onError={(e) => {
                  e.currentTarget.style.display = "none";
                }}
              />
            ) : (
              <div className="w-20 h-20 rounded-full bg-surface-high border border-card-border text-lime-bright font-extrabold text-2xl flex items-center justify-center shrink-0">
                {(profileForm.full_name || user?.full_name || "U")
                  .charAt(0)
                  .toUpperCase()}
              </div>
            )}

            <div className="space-y-2 flex-1 min-w-0">
              <div className="text-xs font-bold text-white">
                Profile Picture
              </div>
              <p className="text-[11px] text-neutral-400">
                Choose a photo from your device (auto-resized up to 5 MB) or paste an image URL below.
              </p>
              <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
                <label className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-surface-high hover:bg-lime hover:text-on-lime text-white border border-card-border text-xs font-bold uppercase tracking-wider cursor-pointer transition-all">
                  <span className="material-symbols-outlined text-[16px]">
                    upload
                  </span>
                  <span>Choose Photo</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoFileChange}
                    className="hidden"
                  />
                </label>

                {profileForm.profile_image_url && (
                  <button
                    type="button"
                    onClick={() =>
                      setProfileForm((p) => ({ ...p, profile_image_url: "" }))
                    }
                    className="px-3.5 py-2 rounded-full bg-red-950/50 hover:bg-red-900/70 text-red-300 border border-red-500/30 text-xs font-bold uppercase tracking-wider transition-colors"
                  >
                    Remove Photo
                  </button>
                )}
              </div>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold tracking-widest text-neutral-400 uppercase mb-1.5">
              FULL NAME
            </label>
            <input
              type="text"
              value={profileForm.full_name}
              onChange={(e) =>
                setProfileForm((p) => ({ ...p, full_name: e.target.value }))
              }
              className="w-full bg-obsidian text-white px-4 py-3 rounded-xl border border-card-border focus:outline-none focus:border-lime text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-bold tracking-widest text-neutral-400 uppercase mb-1.5">
                PHONE NUMBER
              </label>
              <input
                type="tel"
                inputMode="numeric"
                maxLength={10}
                value={profileForm.phone}
                onChange={(e) =>
                  setProfileForm((p) => ({
                    ...p,
                    phone: e.target.value.replace(/\D/g, "").slice(0, 10),
                  }))
                }
                placeholder="9876543210"
                className="w-full bg-obsidian text-white font-mono px-4 py-3 rounded-xl border border-card-border focus:outline-none focus:border-lime text-sm"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold tracking-widest text-neutral-400 uppercase mb-1.5">
                PROFILE IMAGE URL
              </label>
              <input
                type="text"
                value={isDataUrl ? "" : profileForm.profile_image_url}
                onChange={(e) =>
                  setProfileForm((p) => ({
                    ...p,
                    profile_image_url: e.target.value,
                  }))
                }
                placeholder={
                  isDataUrl
                    ? "Local photo selected (ready to save)"
                    : "https://example.com/avatar.jpg"
                }
                className="w-full bg-obsidian text-white px-4 py-3 rounded-xl border border-card-border focus:outline-none focus:border-lime text-sm"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={savingProfile}
            className="px-6 py-2.5 rounded-full bg-lime hover:bg-lime-bright text-on-lime font-extrabold text-xs uppercase tracking-wider shadow-[0_0_16px_rgba(149,225,22,0.3)] transition-all"
          >
            {savingProfile ? "Saving..." : "Save Profile Changes"}
          </button>
        </form>
      </section>

      <section className="p-6 sm:p-7 rounded-2xl bg-surface-card border border-card-border shadow-xl">
        <h2 className="text-lg font-extrabold text-white mb-4">
          Change Password
        </h2>

        {passErr && (
          <div className="mb-4 p-3 rounded-xl bg-red-950/60 border border-red-500/40 text-red-200 text-xs">
            {passErr}
          </div>
        )}
        {passMsg && (
          <div className="mb-4 p-3 rounded-xl bg-lime/10 border border-lime/40 text-lime-bright text-xs">
            {passMsg}
          </div>
        )}

        <form onSubmit={handlePasswordChange} className="space-y-4" noValidate>
          <div>
            <label className="block text-[11px] font-bold tracking-widest text-neutral-400 uppercase mb-1.5">
              CURRENT PASSWORD
            </label>
            <input
              type="password"
              value={passForm.current_password}
              onChange={(e) =>
                setPassForm((p) => ({ ...p, current_password: e.target.value }))
              }
              className="w-full bg-obsidian text-white px-4 py-3 rounded-xl border border-card-border focus:outline-none focus:border-lime text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-bold tracking-widest text-neutral-400 uppercase mb-1.5">
                NEW PASSWORD
              </label>
              <input
                type="password"
                value={passForm.new_password}
                onChange={(e) =>
                  setPassForm((p) => ({ ...p, new_password: e.target.value }))
                }
                placeholder="At least 8 characters"
                className="w-full bg-obsidian text-white px-4 py-3 rounded-xl border border-card-border focus:outline-none focus:border-lime text-sm"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold tracking-widest text-neutral-400 uppercase mb-1.5">
                CONFIRM NEW PASSWORD
              </label>
              <input
                type="password"
                value={passForm.confirm_password}
                onChange={(e) =>
                  setPassForm((p) => ({
                    ...p,
                    confirm_password: e.target.value,
                  }))
                }
                className="w-full bg-obsidian text-white px-4 py-3 rounded-xl border border-card-border focus:outline-none focus:border-lime text-sm"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={savingPass}
            className="px-6 py-2.5 rounded-full bg-lime hover:bg-lime-bright text-on-lime font-extrabold text-xs uppercase tracking-wider shadow-[0_0_16px_rgba(149,225,22,0.3)] transition-all"
          >
            {savingPass ? "Updating..." : "Update Password"}
          </button>
        </form>
      </section>

      <section className="p-6 sm:p-7 rounded-2xl bg-surface-card border border-card-border shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h2 className="text-lg font-extrabold text-white">
            Change Email Address
          </h2>
          <span className="text-xs font-mono text-neutral-400">
            Current: <strong className="text-neutral-200">{user?.email}</strong>
          </span>
        </div>

        {emailErr && (
          <div className="mb-4 p-3 rounded-xl bg-red-950/60 border border-red-500/40 text-red-200 text-xs">
            {emailErr}
          </div>
        )}
        {emailMsg && (
          <div className="mb-4 p-3 rounded-xl bg-lime/10 border border-lime/40 text-lime-bright text-xs">
            {emailMsg}
          </div>
        )}

        <form onSubmit={handleRequestEmailOtp} className="space-y-4" noValidate>
          <div>
            <label className="block text-[11px] font-bold tracking-widest text-neutral-400 uppercase mb-1.5">
              NEW EMAIL ADDRESS
            </label>
            <input
              type="email"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="newemail@example.com"
              className="w-full bg-obsidian text-white px-4 py-3 rounded-xl border border-card-border focus:outline-none focus:border-lime text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={emailLoading || (otpSent && resendLeft > 0)}
              className="px-6 py-2.5 rounded-full bg-surface-high hover:bg-lime hover:text-on-lime disabled:opacity-50 text-white border border-card-border font-extrabold text-xs uppercase tracking-wider transition-all"
            >
              {emailLoading
                ? "Sending..."
                : otpSent
                ? resendLeft > 0
                  ? `Resend OTP in ${resendLeft}s`
                  : "Resend OTP"
                : "Send Verification OTP"}
            </button>
          </div>
        </form>

        {otpSent && (
          <form
            onSubmit={handleVerifyEmailOtp}
            className="mt-5 pt-5 border-t border-card-border/70 space-y-4"
            noValidate
          >
            <div>
              <label className="block text-[11px] font-mono font-bold tracking-widest text-lime-bright uppercase mb-1.5">
                6-DIGIT VERIFICATION OTP
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={emailOtp}
                onChange={(e) => setEmailOtp(e.target.value.replace(/\D/g, ""))}
                placeholder="000000"
                className="w-full sm:w-56 bg-obsidian text-white font-mono text-center tracking-[0.3em] text-lg px-4 py-2.5 rounded-xl border border-card-border focus:outline-none focus:border-lime"
              />
            </div>

            <button
              type="submit"
              disabled={emailLoading}
              className="px-6 py-2.5 rounded-full bg-lime hover:bg-lime-bright text-on-lime font-extrabold text-xs uppercase tracking-wider shadow-[0_0_16px_rgba(149,225,22,0.3)] transition-all"
            >
              {emailLoading ? "Verifying..." : "Verify & Update Email"}
            </button>
          </form>
        )}
      </section>
    </div>
  );
};

export default EditProfile;