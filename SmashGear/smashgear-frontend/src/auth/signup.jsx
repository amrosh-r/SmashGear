import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { GoogleLogin } from "@react-oauth/google";
import axiosClient from "../api/axiosClient";
import { useAuth } from "../context/authContext";
import "../style/pagescss/signup.css";

const SIGNUP_BG =
  "https://lh3.googleusercontent.com/aida-public/AB6AXuDk6luc48HhmtSoLMPxdip6OyEA5MnZK_kWEF3NWehQuc9rAGdz6H1-BnImUrZ2I64x6fHqkp1jd2cGuRKBOkIy1Mm-aIMF4lpNm7ol-9TZQnbeQOX9DNne9FnI7Sz32b6kj-khCaT1FoZ5wp0qLz5CU0a9jIsVttaRui5i3mXwJoU8gf0Kr2SuX3pXxFiUhyljCp7kARODEGCUgV8WSmt0thqttOqXoDR_1eXLSKc";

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

const STRONG_PASSWORD_REGEX =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&#])[A-Za-z\d@$!%*?&#]{8,}$/;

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

const Signup = () => {
  const [form, setForm] = useState({
    full_name: "",
    email: "",
    phone: "",
    password: "",
    confirmPassword: "",
  });
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const { saveSession } = useAuth();
  const navigate = useNavigate();

  const handleChange = (e) => {
    const { name, value } = e.target;
    const nextValue =
      name === "phone" ? value.replace(/\D/g, "").slice(0, 10) : value;
    setForm((prev) => ({ ...prev, [name]: nextValue }));
    setError("");
  };

  const validateRegister = () => {
    if (form.full_name.trim().length < 2) {
      return "Full name must be at least 2 characters.";
    }

    const emailErr = validateStrictEmail(form.email);
    if (emailErr) {
      return emailErr;
    }

    if (!/^[6-9][0-9]{9}$/.test(form.phone.trim())) {
      return "Enter a valid 10-digit Indian mobile number.";
    }
    if (!STRONG_PASSWORD_REGEX.test(form.password)) {
      return "Password must be at least 8 characters and include 1 uppercase letter, 1 lowercase letter, 1 number, and 1 special character (@$!%*?&#).";
    }
    if (!form.confirmPassword) {
      return "Please confirm your password.";
    }
    if (form.password !== form.confirmPassword) {
      return "Passwords do not match.";
    }
    return "";
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    setError("");

    const validationErr = validateRegister();
    if (validationErr) {
      setError(validationErr);
      return;
    }

    setLoading(true);
    try {
      const normalizedEmail = form.email.trim().toLowerCase();
      const { data } = await axiosClient.post("/auth/register", {
        full_name: form.full_name.trim(),
        email: normalizedEmail,
        phone: form.phone.trim(),
        password: form.password,
      });

      navigate("/otp", {
        state: {
          email: normalizedEmail,
          otpMeta: data.data,
          infoMessage:
            data.message || "6-digit security token sent to your email.",
        },
      });
    } catch (err) {
      const detail = err.response?.data?.errors?.[0]?.message;
      setError(detail || err.response?.data?.message || "Registration failed.");
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSuccess = async (credentialResponse) => {
    setError("");
    if (!credentialResponse?.credential) {
      setError("Google sign-in token was missing.");
      return;
    }

    setLoading(true);
    try {
      const { data } = await axiosClient.post("/auth/google", {
        credential: credentialResponse.credential,
      });

      saveSession(data.token, data.user);
      if (String(data.user?.role || "").toUpperCase() === "ADMIN") {
        navigate("/admin/users", { replace: true });
      } else {
        navigate("/", { replace: true });
      }
    } catch (err) {
      setError(err.response?.data?.message || "Google sign-in failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-shell w-full min-h-screen bg-obsidian flex flex-col lg:flex-row overflow-x-hidden">
      <section className="relative w-full lg:w-1/2 min-h-[420px] lg:min-h-screen flex flex-col justify-between p-8 sm:p-12 lg:p-16 overflow-hidden border-b lg:border-b-0 lg:border-r border-card-border/70">
        <div className="absolute inset-0 z-0">
          <img
            src={SIGNUP_BG}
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
          <div className="flex flex-wrap gap-2 mb-5">
            {["RACKETS", "GRIPS", "SHOES", "ACCESSORIES"].map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-card/80 border border-card-border text-[11px] font-semibold text-neutral-200"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-lime" />
                {tag}
              </span>
            ))}
          </div>

          <h1 className="text-4xl sm:text-5xl font-extrabold text-white tracking-tight leading-[1.12]">
            Gear up for the court.
          </h1>
          <p className="mt-4 text-sm sm:text-base text-neutral-400 leading-relaxed font-body">
            Create your account to access pro-grade gear, tailored court services, and our badminton community.
          </p>

          <div className="mt-8 pt-4 border-t border-card-border/60 flex items-center justify-between text-[11px] font-mono text-neutral-400 uppercase">
            <span className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-lime inline-block" />
              SMASHGEAR ARENA · COURT IX
            </span>
            <span>PRIVATE ACCESS ONLY</span>
          </div>
        </div>
      </section>

      <section className="w-full lg:w-1/2 bg-obsidian flex items-center justify-center p-6 sm:p-10 lg:p-16 relative">
        <div className="auth-card w-full max-w-[460px] bg-surface-card border border-card-border rounded-[20px] p-7 sm:p-9 shadow-2xl relative z-10">
          <div className="flex items-center justify-between mb-6">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-obsidian border border-card-border text-xs font-semibold text-neutral-300">
              <span className="material-symbols-outlined text-[15px] text-lime">
                verified_user
              </span>
              <span>Secure Terminal</span>
            </div>
            <span className="text-xs font-mono text-neutral-400">Step 1 of 2</span>
          </div>

          <h2 className="text-2xl font-extrabold text-white tracking-tight mb-1.5">
            Create Account
          </h2>
          <p className="text-sm text-neutral-400 mb-6 font-body">
            Fill in your details to receive a 6-digit OTP.
          </p>

          {error && (
            <div className="mb-4 p-3 rounded-xl bg-red-950/60 border border-red-500/40 text-red-200 text-xs font-medium">
              {error}
            </div>
          )}

          <form onSubmit={handleRegister} className="space-y-4" noValidate>
            <div>
              <label className="block text-[11px] font-bold tracking-widest text-neutral-300 uppercase mb-1.5">
                FULL NAME
              </label>
              <input
                type="text"
                name="full_name"
                value={form.full_name}
                onChange={handleChange}
                placeholder="Your full name"
                className="w-full bg-white text-neutral-900 placeholder:text-neutral-400 font-medium px-4 py-3 rounded-xl border border-neutral-300 focus:outline-none focus:ring-2 focus:ring-lime text-sm"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold tracking-widest text-neutral-300 uppercase mb-1.5">
                EMAIL ADDRESS
              </label>
              <input
                type="email"
                name="email"
                value={form.email}
                onChange={handleChange}
                placeholder="you@example.com"
                className="w-full bg-white text-neutral-900 placeholder:text-neutral-400 font-medium px-4 py-3 rounded-xl border border-neutral-300 focus:outline-none focus:ring-2 focus:ring-lime text-sm"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold tracking-widest text-neutral-300 uppercase mb-1.5">
                PHONE NUMBER (10-DIGIT)
              </label>
              <input
                type="tel"
                inputMode="numeric"
                name="phone"
                maxLength={10}
                value={form.phone}
                onChange={handleChange}
                placeholder="9876543210"
                className="w-full bg-white text-neutral-900 placeholder:text-neutral-400 font-medium px-4 py-3 rounded-xl border border-neutral-300 focus:outline-none focus:ring-2 focus:ring-lime text-sm"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold tracking-widest text-neutral-300 uppercase mb-1.5">
                PASSWORD
              </label>
              <div className="relative flex items-center">
                <input
                  type={showPassword ? "text" : "password"}
                  name="password"
                  value={form.password}
                  onChange={handleChange}
                  placeholder="Min 8 chars, A-Z, a-z, 0-9 & symbol"
                  className="w-full bg-white text-neutral-900 placeholder:text-neutral-400 font-medium px-4 py-3 pr-11 rounded-xl border border-neutral-300 focus:outline-none focus:ring-2 focus:ring-lime text-sm"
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

            <div>
              <label className="block text-[11px] font-bold tracking-widest text-neutral-300 uppercase mb-1.5">
                CONFIRM PASSWORD
              </label>
              <div className="relative flex items-center">
                <input
                  type={showConfirmPassword ? "text" : "password"}
                  name="confirmPassword"
                  value={form.confirmPassword}
                  onChange={handleChange}
                  placeholder="Re-enter your password"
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
              disabled={loading}
              className="w-full mt-2 bg-lime hover:bg-lime-hover disabled:opacity-60 text-black font-extrabold py-3.5 px-6 rounded-full transition-all text-sm shadow-[0_0_25px_-4px_rgba(149,225,22,0.45)]"
            >
              {loading ? "Sending OTP..." : "Continue to OTP →"}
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
              text="signup_with"
              width="380"
            />
          </div>

          <div className="mt-6 pt-5 border-t border-card-border/60 text-center text-xs text-neutral-400">
            Already have an account?
            <Link to="/login" className="text-lime font-bold ml-1.5 hover:underline">
              Sign in →
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
};

export default Signup;