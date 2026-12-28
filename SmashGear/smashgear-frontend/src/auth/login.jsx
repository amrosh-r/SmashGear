import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { GoogleLogin } from "@react-oauth/google";
import axiosClient from "../api/axiosClient";
import { useAuth } from "../context/authContext";
import "../style/pagescss/login.css";

const Login = () => {
  const [form, setForm] = useState({ email: "", password: "" });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const { saveSession } = useAuth();
  const navigate = useNavigate();

  const redirectByRole = (userObj) => {
    if (String(userObj?.role || "").toUpperCase() === "ADMIN") {
      navigate("/admin/dashboard", { replace: true });
    } else {
      navigate("/", { replace: true });
    }
  };

  const handleChange = (e) => {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
    setError("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (!form.email.trim() || !form.password) {
      setError("Please enter both email address and password.");
      return;
    }

    setSubmitting(true);
    try {
      const { data } = await axiosClient.post("/auth/login", {
        email: form.email.trim(),
        password: form.password,
      });

      saveSession(data.token, data.user);
      redirectByRole(data.user);
    } catch (err) {
      setError(
        err.response?.data?.message || "Invalid credentials. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSuccess = async (credentialResponse) => {
    setError("");
    if (!credentialResponse?.credential) {
      setError("Google sign-in token was missing.");
      return;
    }

    setSubmitting(true);
    try {
      const { data } = await axiosClient.post("/auth/google", {
        credential: credentialResponse.credential,
      });

      saveSession(data.token, data.user);
      redirectByRole(data.user);
    } catch (err) {
      setError(err.response?.data?.message || "Google sign-in failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-shell w-full min-h-screen bg-obsidian flex flex-col lg:flex-row overflow-x-hidden">
      <section className="relative w-full lg:w-1/2 min-h-[420px] lg:min-h-screen flex flex-col justify-between p-8 sm:p-12 lg:p-16 overflow-hidden border-b lg:border-b-0 lg:border-r border-card-border/70">
        <div className="absolute inset-0 z-0">
          <img
            src="/images/smashgear-court.svg"
            alt="SmashGear Badminton Court"
            className="w-full h-full object-cover object-center scale-105 brightness-95 contrast-110"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-obsidian via-obsidian/70 to-obsidian/35" />
          <div className="absolute inset-0 bg-gradient-to-r from-obsidian/80 via-obsidian/30 to-obsidian/85" />
        </div>

        <header className="relative z-10 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-full bg-surface/90 border border-lime/50 flex items-center justify-center shadow-lg backdrop-blur-md">
              <span className="material-symbols-outlined text-lime text-xl">
                sports_tennis
              </span>
            </div>
            <div>
              <div className="text-2xl font-extrabold tracking-tight text-white leading-none flex items-center gap-1.5">
                SmashGear
                <span className="w-2 h-2 rounded-full bg-lime inline-block animate-pulse" />
              </div>
              <div className="text-[9px] font-bold tracking-[0.22em] text-neutral-400 uppercase mt-1">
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

        <div className="relative z-10 max-w-xl mt-auto pt-12">
          <div className="flex flex-wrap items-center gap-2.5 mb-6">
            {["RACKETS", "GRIPS", "SHOES", "ACCESSORIES"].map((tag, idx) => (
              <span
                key={tag}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold bg-surface-card/80 backdrop-blur-md text-white border border-card-border/80"
              >
                {idx % 3 === 0 && (
                  <span className="w-1.5 h-1.5 rounded-full bg-lime" />
                )}
                {tag}
              </span>
            ))}
          </div>

          <h1 className="text-4xl sm:text-5xl font-extrabold text-white tracking-tight leading-[1.12] mb-4">
            Welcome back to the court.
          </h1>
          <p className="text-base sm:text-lg text-neutral-300 leading-relaxed mb-8 font-body">
            Access your booked gear, tailored court services, and private badminton community.
          </p>

          <div className="w-full h-px bg-gradient-to-r from-card-border via-neutral-700/50 to-transparent mb-5" />

          <div className="flex items-center justify-between text-xs tracking-wider text-neutral-400 uppercase font-mono">
            <span className="flex items-center gap-2">
              <span className="text-lime text-sm leading-none">◆</span>
              SMASHGEAR ARENA · COURT IX
            </span>
            <span className="text-neutral-500 font-semibold text-[11px] tracking-widest">
              PRIVATE ACCESS ONLY
            </span>
          </div>
        </div>
      </section>

      <section className="w-full lg:w-1/2 bg-obsidian flex flex-col items-center justify-center p-6 sm:p-12 lg:p-16 relative">
        <div className="w-full max-w-[460px] flex flex-col relative z-10">
          <div className="auth-card w-full bg-surface-card border border-card-border rounded-[20px] p-8 sm:p-9 shadow-2xl shadow-black/80">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-surface border border-neutral-700/60 text-neutral-300 text-xs font-semibold mb-6">
              <span className="material-symbols-outlined text-[15px] text-lime">
                verified_user
              </span>
              <span>Secure Portal</span>
            </div>

            <h2 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight mb-2">
              Sign in to SmashGear
            </h2>
            <p className="text-sm text-neutral-400 mb-6 font-body">
              Enter your credentials to continue to your account.
            </p>

            {error && (
              <div className="mb-5 p-3.5 rounded-xl bg-red-950/60 border border-red-500/40 text-red-200 text-xs font-medium">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-5" noValidate>
              <div>
                <label
                  htmlFor="email"
                  className="block text-[11px] font-bold tracking-widest text-neutral-300 uppercase mb-2"
                >
                  EMAIL ADDRESS
                </label>
                <input
                  type="email"
                  id="email"
                  name="email"
                  value={form.email}
                  onChange={handleChange}
                  placeholder="you@example.com"
                  className="w-full bg-white text-neutral-900 placeholder:text-neutral-400 font-medium px-4 py-3.5 rounded-xl border border-neutral-300 focus:outline-none focus:ring-2 focus:ring-lime transition-all text-sm"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label
                    htmlFor="password"
                    className="block text-[11px] font-bold tracking-widest text-neutral-300 uppercase"
                  >
                    PASSWORD
                  </label>
                  <Link
                    to="/forgot-password"
                    className="text-xs font-medium text-neutral-400 hover:text-lime transition-colors"
                  >
                    Forgot password?
                  </Link>
                </div>

                <div className="relative flex items-center">
                  <input
                    type={showPassword ? "text" : "password"}
                    id="password"
                    name="password"
                    value={form.password}
                    onChange={handleChange}
                    placeholder="••••••••••••"
                    className="w-full bg-white text-neutral-900 placeholder:text-neutral-400 font-medium px-4 py-3.5 pr-11 rounded-xl border border-neutral-300 focus:outline-none focus:ring-2 focus:ring-lime transition-all text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label="Toggle password visibility"
                    className="absolute right-3.5 text-neutral-500 hover:text-neutral-900 p-1"
                  >
                    <span className="material-symbols-outlined text-[18px]">
                      {showPassword ? "visibility_off" : "visibility"}
                    </span>
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full mt-2 bg-lime hover:bg-lime-hover disabled:opacity-60 text-black font-extrabold py-3.5 px-6 rounded-full transition-all flex items-center justify-center gap-2 text-sm shadow-[0_0_25px_-4px_rgba(149,225,22,0.45)] hover:shadow-[0_0_32px_0px_rgba(149,225,22,0.65)]"
              >
                <span>{submitting ? "Signing in..." : "Sign in"}</span>
                <span className="text-base font-bold">→</span>
              </button>
            </form>

            <div className="my-5 flex items-center gap-3">
              <div className="h-px flex-1 bg-card-border/80" />
              <span className="text-[10px] font-mono uppercase tracking-widest text-neutral-500">
                OR
              </span>
              <div className="h-px flex-1 bg-card-border/80" />
            </div>

            <div className="flex justify-center">
              <GoogleLogin
                onSuccess={handleGoogleSuccess}
                onError={() =>
                  setError("Google sign-in was cancelled or failed.")
                }
                theme="filled_black"
                shape="pill"
                text="signin_with"
                width="380"
              />
            </div>

            <div className="mt-6 flex items-center justify-center gap-1.5 text-[10px] font-bold tracking-widest text-neutral-400 uppercase">
              <span className="material-symbols-outlined text-[14px]">lock</span>
              <span>END-TO-END ENCRYPTED ACCESS</span>
            </div>

            <div className="mt-6 pt-5 border-t border-card-border/60 text-center text-xs text-neutral-400">
              Don&apos;t have an account?
              <Link
                to="/signup"
                className="text-lime font-bold ml-1.5 hover:underline inline-flex items-center gap-0.5"
              >
                Sign up →
              </Link>
            </div>
          </div>

          <div className="text-center mt-6 text-xs text-neutral-400">
            Need to change password?
            <Link
              to="/forgot-password"
              className="text-white hover:text-lime underline font-medium ml-1.5 transition-colors"
            >
              Reset Password
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
};

export default Login;