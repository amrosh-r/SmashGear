import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import axiosClient from "../api/axiosClient";
import "../style/pagescss/forgotpassword.css";

const COURT_BG = "/images/smashgear-court.svg";

const ForgotPassword = () => {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const handleSendOtp = async (e) => {
    e.preventDefault();
    setError("");

    const normalizedEmail = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(normalizedEmail)) {
      setError("Enter a valid email address.");
      return;
    }

    setLoading(true);
    try {
      const { data } = await axiosClient.post("/auth/forgot-password", {
        email: normalizedEmail,
      });

      sessionStorage.setItem("pending_reset_email", normalizedEmail);

      navigate("/reset-password", {
        state: {
          email: normalizedEmail,
          expiresAt: data?.data?.expires_at || null,
          resendAfterSec: Number(data?.data?.resend_after_sec ?? 60),
          infoMessage:
            data.message || "If an account exists, a reset OTP has been sent.",
        },
      });
    } catch (err) {
      setError(err.response?.data?.message || "Could not send reset OTP.");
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
            Recover court access.
          </h1>
          <p className="text-sm sm:text-base text-neutral-400 leading-relaxed font-body">
            Verify your registered email with a 6-digit security token and set a fresh password.
          </p>
        </div>
      </section>

      <section className="w-full lg:w-1/2 bg-obsidian flex items-center justify-center p-6 sm:p-12 lg:p-16">
        <div className="auth-card w-full max-w-[460px] bg-surface-card border border-card-border rounded-[20px] p-7 sm:p-9 shadow-2xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-obsidian border border-card-border text-xs font-semibold text-neutral-300 mb-6">
            <span className="material-symbols-outlined text-[15px] text-lime">key</span>
            <span>Credential Recovery</span>
          </div>

          <h2 className="text-2xl font-extrabold text-white tracking-tight mb-1.5">
            Forgot Password
          </h2>
          <p className="text-sm text-neutral-400 mb-6 font-body">
            Enter your email to receive a password reset OTP.
          </p>

          {error && (
            <div className="mb-4 p-3 rounded-xl bg-red-950/60 border border-red-500/40 text-red-200 text-xs font-medium">
              {error}
            </div>
          )}

          <form onSubmit={handleSendOtp} className="space-y-4" noValidate>
            <div>
              <label className="block text-[11px] font-bold tracking-widest text-neutral-300 uppercase mb-2">
                EMAIL ADDRESS
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setError("");
                }}
                placeholder="you@example.com"
                className="w-full bg-white text-neutral-900 placeholder:text-neutral-400 font-medium px-4 py-3.5 rounded-xl border border-neutral-300 focus:outline-none focus:ring-2 focus:ring-lime text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-lime hover:bg-lime-hover disabled:opacity-60 text-black font-extrabold py-3.5 px-6 rounded-full transition-all text-sm shadow-[0_0_25px_-4px_rgba(149,225,22,0.45)]"
            >
              {loading ? "Sending OTP..." : "Send Reset OTP →"}
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-card-border/60 text-center text-xs text-neutral-400">
            Remembered your password?
            <Link to="/login" className="text-lime font-bold ml-1.5 hover:underline">
              Back to Sign in →
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
};

export default ForgotPassword;