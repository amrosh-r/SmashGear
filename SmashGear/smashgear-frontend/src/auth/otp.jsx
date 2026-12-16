import React, { useState, useEffect, useRef, useCallback } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import axiosClient from "../api/axiosClient";
import { useAuth } from "../context/authContext";
import "../style/pagescss/otp.css";

const OTP_BG = "/images/smashgear-court.svg";

const formatSeconds = (totalSec) => {
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
};

const Otp = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { saveSession } = useAuth();

  const email =
    location.state?.email || sessionStorage.getItem("pending_otp_email") || "";
  const initialMeta = location.state?.otpMeta;
  const initialInfo =
    location.state?.infoMessage ||
    (email ? `6-digit security token sent to ${email}.` : "");

  const [otpDigits, setOtpDigits] = useState(["", "", "", "", "", ""]);
  const [expiryLeft, setExpiryLeft] = useState(0);
  const [resendLeft, setResendLeft] = useState(0);
  const [error, setError] = useState("");
  const [info, setInfo] = useState(initialInfo);
  const [loading, setLoading] = useState(false);

  const digitRefs = useRef([]);
  const lastAutoSubmittedCodeRef = useRef("");

  const applyOtpMeta = useCallback((meta) => {
    const now = Date.now();
    const expMs = meta?.expires_at
      ? new Date(meta.expires_at).getTime()
      : now + 2 * 60 * 1000;
    setExpiryLeft(Math.max(0, Math.floor((expMs - now) / 1000)));
    setResendLeft(Number(meta?.resend_after_sec ?? 60));
  }, []);

  useEffect(() => {
    if (!email) {
      navigate("/signup", { replace: true });
      return;
    }
    sessionStorage.setItem("pending_otp_email", email);
    applyOtpMeta(initialMeta);
    setTimeout(() => digitRefs.current[0]?.focus(), 80);
  }, [email, initialMeta, applyOtpMeta, navigate]);

  useEffect(() => {
    if (expiryLeft <= 0 && resendLeft <= 0) return;
    const timer = setInterval(() => {
      setExpiryLeft((prev) => (prev > 0 ? prev - 1 : 0));
      setResendLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [expiryLeft, resendLeft]);

  const verifyCode = useCallback(
    async (code, { isAuto = false } = {}) => {
      if (!email) return;
      if (loading || expiryLeft === 0) return;

      if (!/^\d{6}$/.test(code)) {
        setError("Enter the complete 6-digit security token.");
        return;
      }

      if (isAuto && lastAutoSubmittedCodeRef.current === code) {
        return;
      }

      if (isAuto) {
        lastAutoSubmittedCodeRef.current = code;
      }

      setError("");
      setLoading(true);
      try {
        const { data } = await axiosClient.post("/auth/verify-registration-otp", {
          email: email.trim(),
          otp: code,
        });

        sessionStorage.removeItem("pending_otp_email");
        saveSession(data.token, data.user);
        if (String(data.user?.role || "").toUpperCase() === "ADMIN") {
          navigate("/admin/users", { replace: true });
        } else {
          navigate("/", { replace: true });
        }
      } catch (err) {
        setInfo("");
        setError(err.response?.data?.message || "OTP verification failed.");
      } finally {
        setLoading(false);
      }
    },
    [email, loading, expiryLeft, saveSession, navigate]
  );

  const triggerAutoLoginIfComplete = (digitsArray) => {
    const joined = digitsArray.join("");
    if (/^\d{6}$/.test(joined)) {
      verifyCode(joined, { isAuto: true });
    } else {
      lastAutoSubmittedCodeRef.current = "";
    }
  };

  const handleDigitChange = (idx, raw) => {
    const clean = raw.replace(/\D/g, "");
    setError("");

    if (clean.length > 1) {
      const pasted = clean.slice(0, 6).split("");
      const next = ["", "", "", "", "", ""];
      pasted.forEach((ch, i) => {
        next[i] = ch;
      });
      setOtpDigits(next);
      digitRefs.current[Math.min(pasted.length, 5)]?.focus();
      triggerAutoLoginIfComplete(next);
      return;
    }

    const next = [...otpDigits];
    next[idx] = clean;
    setOtpDigits(next);

    if (clean && idx < 5) {
      digitRefs.current[idx + 1]?.focus();
    }

    triggerAutoLoginIfComplete(next);
  };

  const handleDigitKeyDown = (idx, e) => {
    if (e.key === "Backspace" && !otpDigits[idx] && idx > 0) {
      digitRefs.current[idx - 1]?.focus();
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    await verifyCode(otpDigits.join(""), { isAuto: false });
  };

  const handleResendOtp = async () => {
    if (resendLeft > 0 || !email) return;
    setError("");
    setInfo("");
    lastAutoSubmittedCodeRef.current = "";
    setLoading(true);
    try {
      const { data } = await axiosClient.post("/auth/resend-otp", {
        email: email.trim(),
        purpose: "REGISTRATION",
      });
      applyOtpMeta(data.data);
      setOtpDigits(["", "", "", "", "", ""]);
      setInfo(data.message || "A fresh 6-digit OTP has been sent.");
      setTimeout(() => digitRefs.current[0]?.focus(), 80);
    } catch (err) {
      setError(err.response?.data?.message || "Could not resend OTP.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-shell w-full min-h-screen bg-obsidian flex flex-col lg:flex-row overflow-x-hidden">
      <section className="relative w-full lg:w-1/2 min-h-[420px] lg:min-h-screen flex flex-col justify-between p-8 sm:p-12 lg:p-16 overflow-hidden border-b lg:border-b-0 lg:border-r border-card-border/70">
        <div className="absolute inset-0 z-0">
          <img
            src={OTP_BG}
            alt="Dark badminton court arena"
            className="w-full h-full object-cover object-center scale-105 brightness-90"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-obsidian via-obsidian/80 to-obsidian/50" />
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
            to="/"
            className="text-xs font-bold uppercase tracking-wider text-neutral-300 hover:text-lime transition-colors"
          >
            ← Storefront
          </Link>
        </header>

        <div className="relative z-10 max-w-lg mt-auto pt-12">
          <h1 className="text-4xl sm:text-5xl font-extrabold text-white tracking-tight leading-[1.12]">
            Verify your court access.
          </h1>
          <p className="mt-4 text-sm sm:text-base text-neutral-400 leading-relaxed font-body">
            Enter all 6 digits to automatically verify your email, activate your account, and sign in.
          </p>
        </div>
      </section>

      <section className="w-full lg:w-1/2 bg-obsidian flex items-center justify-center p-6 sm:p-10 lg:p-16 relative">
        <div className="auth-card w-full max-w-[460px] bg-surface-card border border-card-border rounded-[20px] p-7 sm:p-9 shadow-2xl relative z-10">
          <div className="flex items-center justify-between mb-6">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-obsidian border border-card-border text-xs font-semibold text-neutral-300">
              <span className="material-symbols-outlined text-[15px] text-lime">
                verified_user
              </span>
              <span>Auto-Login OTP</span>
            </div>
            <span className="text-xs font-mono text-neutral-400">Step 2 of 2</span>
          </div>

          <h2 className="text-2xl font-extrabold text-white tracking-tight mb-1.5">
            Enter verification code
          </h2>

          <div className="mb-6 flex items-center flex-wrap gap-1.5 text-sm text-neutral-400">
            <span>We sent a 6-digit code to</span>
            <span className="text-white font-semibold">{email}</span>
            <Link
              to="/signup"
              className="text-xs text-lime hover:underline ml-1 font-semibold"
            >
              Change
            </Link>
          </div>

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

          <form onSubmit={handleVerifyOtp} className="space-y-6" noValidate>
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
              <label className="block text-[11px] font-mono uppercase tracking-wider text-neutral-400 mb-2.5">
                6-DIGIT SECURITY TOKEN (AUTO-VERIFIES ON 6TH DIGIT)
              </label>
              <div className="otp-grid grid grid-cols-6 gap-2">
                {otpDigits.map((digit, idx) => (
                  <input
                    key={idx}
                    ref={(el) => {
                      digitRefs.current[idx] = el;
                    }}
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={digit}
                    onChange={(e) => handleDigitChange(idx, e.target.value)}
                    onKeyDown={(e) => handleDigitKeyDown(idx, e)}
                    aria-label={`OTP digit ${idx + 1}`}
                    className="otp-box w-full h-13 sm:h-14 bg-obsidian border border-card-border rounded-xl text-center text-xl font-bold font-mono text-white focus:outline-none focus:border-lime focus:ring-1 focus:ring-lime"
                  />
                ))}
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || expiryLeft === 0}
              className="w-full bg-lime hover:bg-lime-hover disabled:opacity-50 text-black font-extrabold py-3.5 px-6 rounded-full transition-all text-sm shadow-[0_0_25px_-4px_rgba(149,225,22,0.45)]"
            >
              {loading ? "Verifying & Signing In..." : "Verify & Activate Account →"}
            </button>

            <div className="flex items-center justify-between text-xs pt-1">
              <button
                type="button"
                onClick={handleResendOtp}
                disabled={loading || resendLeft > 0}
                className="font-semibold text-lime hover:underline disabled:text-neutral-500 disabled:no-underline"
              >
                {resendLeft > 0 ? `Resend in ${resendLeft}s` : "Resend OTP"}
              </button>

              <Link to="/signup" className="text-neutral-400 hover:text-white underline">
                Back to sign up
              </Link>
            </div>
          </form>
        </div>
      </section>
    </div>
  );
};

export default Otp;