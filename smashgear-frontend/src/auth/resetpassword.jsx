import React, { useState, useEffect, useCallback } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import axiosClient from "../api/axiosClient";
import "../style/pagescss/resetpassword.css";

const COURT_BG = "/images/smashgear-court.svg";

const STRONG_PASSWORD_REGEX =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&#])[A-Za-z\d@$!%*?&#]{8,}$/;

const formatSeconds = (totalSec) => {
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
};

const ResetPassword = () => {
  const location = useLocation();
  const navigate = useNavigate();

  const email =
    location.state?.email || sessionStorage.getItem("pending_reset_email") || "";
  const initialExpiresAt = location.state?.expiresAt || null;
  const initialResend = Number(location.state?.resendAfterSec ?? 60);

  const [otp, setOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [expiryLeft, setExpiryLeft] = useState(0);
  const [resendLeft, setResendLeft] = useState(initialResend);
  const [error, setError] = useState("");
  const [info, setInfo] = useState(location.state?.infoMessage || "");
  const [loading, setLoading] = useState(false);

  const applyTimers = useCallback((expiresAt, resendSec) => {
    const now = Date.now();
    const expMs = expiresAt
      ? new Date(expiresAt).getTime()
      : now + 2 * 60 * 1000;
    setExpiryLeft(Math.max(0, Math.floor((expMs - now) / 1000)));
    setResendLeft(Number(resendSec ?? 60));
  }, []);

  useEffect(() => {
    if (!email) {
      navigate("/forgot-password", { replace: true });
      return;
    }
    sessionStorage.setItem("pending_reset_email", email);
    applyTimers(initialExpiresAt, initialResend);
  }, [email, initialExpiresAt, initialResend, applyTimers, navigate]);

  useEffect(() => {
    if (expiryLeft <= 0 && resendLeft <= 0) return;
    const t = setInterval(() => {
      setExpiryLeft((prev) => (prev > 0 ? prev - 1 : 0));
      setResendLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(t);
  }, [expiryLeft, resendLeft]);

  const handleResendOtp = async () => {
    if (resendLeft > 0 || !email) return;
    setError("");
    setInfo("");
    setLoading(true);
    try {
      const { data } = await axiosClient.post("/auth/forgot-password", {
        email: email.trim(),
      });
      applyTimers(
        data?.data?.expires_at || null,
        Number(data?.data?.resend_after_sec ?? 60)
      );
      setOtp("");
      setInfo(data.message || "A fresh reset OTP has been sent.");
    } catch (err) {
      setError(err.response?.data?.message || "Could not resend OTP.");
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setError("");
    setInfo("");

    if (!/^\d{6}$/.test(otp.trim())) {
      setError("Enter the 6-digit OTP.");
      return;
    }
    if (!STRONG_PASSWORD_REGEX.test(newPassword)) {
      setError(
        "Password must be at least 8 characters and include 1 uppercase letter, 1 lowercase letter, 1 number, and 1 special character (@$!%*?&#)."
      );
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setLoading(true);
    try {
      const { data } = await axiosClient.post("/auth/reset-password", {
        email: email.trim(),
        otp: otp.trim(),
        new_password: newPassword,
      });

      sessionStorage.removeItem("pending_reset_email");
      setInfo(data.message || "Password reset complete. Redirecting to login...");
      setTimeout(() => navigate("/login", { replace: true }), 1100);
    } catch (err) {
      setError(err.response?.data?.message || "Could not reset password.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-shell w-full min-h-screen bg-obsidian flex flex-col lg:flex-row overflow-x-hidden">
      <section className="relative w-full lg:w-1/2 min-h-[380px] lg:min-h-screen flex flex-col justify-between p-8 sm:p-12 lg:p-16 overflow-hidden border-b lg:border-b-0 lg:border-r border-card-border/70">
        <div className="absolute inset-0 z-0">
          <img
            src={COURT_BG}
            alt="SmashGear court backdrop"
            className="w-full h-full object-cover object-center scale-105 brightness-90"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-obsidian via-obsidian/75 to-obsidian/45" />
          <div className="absolute inset-0 bg-gradient-to-r from-obsidian/90 via-obsidian/50 to-transparent" />
        </div>

        <header className="relative z-10 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-surface-card/90 border border-lime/50 flex items-center justify-center">
              <span className="material-symbols-outlined text-lime text-xl">
                sports_tennis
              </span>
            </div>
            <div>
              <div className="text-xl font-extrabold text-white tracking-tight flex items-center gap-1.5">
                SmashGear
                <span className="w-1.5 h-1.5 rounded-full bg-lime" />
              </div>
              <div className="text-[9px] font-bold tracking-[0.2em] text-neutral-400 uppercase">
                PREMIUM COURT GEAR
              </div>
            </div>
          </Link>

          <Link
            to="/login"
            className="text-xs font-bold uppercase tracking-wider text-neutral-300 hover:text-lime transition-colors"
          >
            ← Sign In
          </Link>
        </header>

        <div className="relative z-10 max-w-lg mt-auto pt-12">
          <h1 className="text-4xl sm:text-5xl font-extrabold text-white tracking-tight leading-[1.12] mb-4">
            Set a new password.
          </h1>
          <p className="text-sm sm:text-base text-neutral-400 leading-relaxed font-body">
            Enter the 6-digit code sent to <span className="text-white font-semibold">{email}</span> and choose a strong password.
          </p>
        </div>
      </section>

      <section className="w-full lg:w-1/2 bg-obsidian flex items-center justify-center p-6 sm:p-12 lg:p-16">
        <div className="auth-card w-full max-w-[460px] bg-surface-card border border-card-border rounded-[20px] p-7 sm:p-9 shadow-2xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-obsidian border border-card-border text-xs font-semibold text-neutral-300 mb-6">
            <span className="material-symbols-outlined text-[15px] text-lime">lock_reset</span>
            <span>Reset Password</span>
          </div>

          <h2 className="text-2xl font-extrabold text-white tracking-tight mb-1.5">
            Verify OTP &amp; Reset
          </h2>
          <p className="text-sm text-neutral-400 mb-6 font-body">
            Enter the OTP sent to {email} and choose a new password.
          </p>

          {error && (
            <div className="mb-4 p-3 rounded-xl bg-red-950/60 border border-red-500/40 text-red-200 text-xs font-medium">
              {error}
            </div>
          )}
          {info && (
            <div className="mb-4 p-3 rounded-xl bg-lime/10 border border-lime/40 text-lime-bright text-xs font-medium">
              {info}
            </div>
          )}

          <form onSubmit={handleResetPassword} className="space-y-4" noValidate>
            <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-obsidian border border-card-border text-xs font-mono">
              <span className="text-neutral-400">TOKEN EXPIRY</span>
              <span
                className={
                  expiryLeft > 0
                    ? "text-lime-bright font-bold"
                    : "text-red-400 font-bold"
                }
              >
                {expiryLeft > 0 ? formatSeconds(expiryLeft) : "EXPIRED"}
              </span>
            </div>

            <div>
              <label className="block text-[11px] font-bold tracking-widest text-neutral-300 uppercase mb-1.5">
                6-DIGIT OTP
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={otp}
                onChange={(e) => {
                  setOtp(e.target.value.replace(/\D/g, ""));
                  setError("");
                }}
                placeholder="000000"
                className="w-full bg-obsidian text-white font-mono text-center tracking-[0.3em] text-lg px-4 py-3 rounded-xl border border-card-border focus:outline-none focus:border-lime"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold tracking-widest text-neutral-300 uppercase mb-1.5">
                NEW PASSWORD
              </label>
              <div className="relative flex items-center">
                <input
                  type={showNewPassword ? "text" : "password"}
                  value={newPassword}
                  onChange={(e) => {
                    setNewPassword(e.target.value);
                    setError("");
                  }}
                  placeholder="Min 8 chars, A-Z, a-z, 0-9 & symbol"
                  className="w-full bg-white text-neutral-900 placeholder:text-neutral-400 font-medium px-4 py-3 pr-11 rounded-xl border border-neutral-300 focus:outline-none focus:ring-2 focus:ring-lime text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword((prev) => !prev)}
                  aria-label="Toggle new password visibility"
                  className="absolute right-3.5 text-neutral-500 hover:text-neutral-900 p-1"
                >
                  <span className="material-symbols-outlined text-[18px]">
                    {showNewPassword ? "visibility_off" : "visibility"}
                  </span>
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold tracking-widest text-neutral-300 uppercase mb-1.5">
                CONFIRM NEW PASSWORD
              </label>
              <div className="relative flex items-center">
                <input
                  type={showConfirmPassword ? "text" : "password"}
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    setError("");
                  }}
                  placeholder="Re-enter new password"
                  className="w-full bg-white text-neutral-900 placeholder:text-neutral-400 font-medium px-4 py-3 pr-11 rounded-xl border border-neutral-300 focus:outline-none focus:ring-2 focus:ring-lime text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  aria-label="Toggle confirm password visibility"
                  className="absolute right-3.5 text-neutral-500 hover:text-neutral-900 p-1"
                >
                  <span className="material-symbols-outlined text-[18px]">
                    {showConfirmPassword ? "visibility_off" : "visibility"}
                  </span>
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || expiryLeft === 0}
              className="w-full bg-lime hover:bg-lime-hover disabled:opacity-60 text-black font-extrabold py-3.5 px-6 rounded-full transition-all text-sm shadow-[0_0_25px_-4px_rgba(149,225,22,0.45)]"
            >
              {loading ? "Resetting..." : "Reset Password →"}
            </button>

            <button
              type="button"
              onClick={handleResendOtp}
              disabled={loading || resendLeft > 0}
              className="w-full py-2.5 rounded-full border border-card-border text-xs font-bold text-neutral-300 hover:text-lime disabled:text-neutral-500"
            >
              {resendLeft > 0 ? `Resend OTP in ${resendLeft}s` : "Resend OTP"}
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-card-border/60 text-center text-xs text-neutral-400">
            <Link to="/forgot-password" className="text-lime font-bold hover:underline">
              ← Change email
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
};

export default ResetPassword;