import React, { useEffect, useState } from "react";
import axiosClient from "../api/axiosClient";

const getCouponStatus = (coupon) => {
  const isExpired = new Date() > new Date(coupon.expires_at);
  const isLimitReached =
    coupon.usage_limit_total !== null &&
    coupon.usage_limit_total !== undefined &&
    coupon.used_count >= coupon.usage_limit_total;

  if (!coupon.is_active) {
    return {
      label: "INACTIVE",
      cls: "bg-neutral-800 text-neutral-300 border-neutral-600",
    };
  }
  if (isExpired) {
    return {
      label: "EXPIRED",
      cls: "bg-red-950/70 text-red-300 border-red-700/60",
    };
  }
  if (isLimitReached) {
    return {
      label: "LIMIT REACHED",
      cls: "bg-amber-950/70 text-amber-300 border-amber-700/60",
    };
  }
  return {
    label: "ACTIVE",
    cls: "bg-emerald-950/70 text-emerald-300 border-emerald-600/60",
  };
};

const formatRupeesFromPaise = (paise) => {
  if (paise === null || paise === undefined) return "—";
  return `₹${(Number(paise) / 100).toLocaleString("en-IN")}`;
};

const initialForm = {
  code: "",
  description: "",
  discount_type: "PERCENTAGE",
  discount_value: "",
  max_discount_inr: "",
  min_order_inr: "0",
  usage_limit_total: "",
  usage_limit_per_user: "1",
  expires_at: "",
  is_active: true,
};

const CouponsAdmin = () => {
  const [coupons, setCoupons] = useState([]);
  const [form, setForm] = useState(initialForm);
  const [filter, setFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const fetchCoupons = async () => {
    setLoading(true);
    try {
      const { data } = await axiosClient.get("/coupons");
      setCoupons(data.coupons || []);
    } catch (err) {
      setError(
        err.response?.data?.message ||
          err.message ||
          "Failed to load coupons."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCoupons();
  }, []);

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setForm((prev) => ({
      ...prev,
      [name]:
        type === "checkbox"
          ? checked
          : name === "code"
          ? value.toUpperCase()
          : value,
    }));
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setError("");
    setSuccessMsg("");

    const discountValNum = Number(form.discount_value);
    if (!form.code.trim() || !discountValNum || discountValNum <= 0) {
      setError("Please enter a valid coupon code and discount value.");
      return;
    }

    if (
      form.discount_type === "PERCENTAGE" &&
      (discountValNum < 1 || discountValNum > 90)
    ) {
      setError("Percentage discount must be between 1 and 90.");
      return;
    }

    if (!form.expires_at) {
      setError("Please choose an expiry date & time.");
      return;
    }

    const payload = {
      code: form.code.trim().toUpperCase(),
      description: form.description.trim(),
      discount_type: form.discount_type,
      discount_value:
        form.discount_type === "FLAT"
          ? Math.round(discountValNum * 100)
          : Math.round(discountValNum),
      max_discount_paise:
        form.discount_type === "PERCENTAGE" && form.max_discount_inr !== ""
          ? Math.round(Number(form.max_discount_inr) * 100)
          : null,
      min_order_paise: Math.round(Number(form.min_order_inr || 0) * 100),
      usage_limit_total:
        form.usage_limit_total !== "" ? Number(form.usage_limit_total) : null,
      usage_limit_per_user: Number(form.usage_limit_per_user || 1),
      expires_at: new Date(form.expires_at).toISOString(),
      is_active: form.is_active,
    };

    setSubmitting(true);
    try {
      const { data } = await axiosClient.post("/coupons", payload);
      setSuccessMsg(data.message || "Coupon created.");
      setForm(initialForm);
      await fetchCoupons();
    } catch (err) {
      const status = err.response?.status ? ` (HTTP ${err.response.status})` : "";
      setError(
        (err.response?.data?.message || err.message || "Failed to create coupon.") +
          status
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStatus = async (coupon) => {
    setError("");
    setSuccessMsg("");
    try {
      const { data } = await axiosClient.patch(`/coupons/${coupon._id}/status`, {
        is_active: !coupon.is_active,
      });
      setSuccessMsg(data.message);
      setCoupons((prev) =>
        prev.map((item) => (item._id === coupon._id ? data.coupon : item))
      );
    } catch (err) {
      setError(err.response?.data?.message || "Failed to update status.");
    }
  };

  const handleDelete = async (id) => {
    setError("");
    setSuccessMsg("");
    try {
      await axiosClient.delete(`/coupons/${id}`);
      setSuccessMsg("Coupon deleted.");
      setCoupons((prev) => prev.filter((item) => item._id !== id));
    } catch (err) {
      setError(err.response?.data?.message || "Failed to delete coupon.");
    }
  };

  const filteredCoupons = coupons.filter((c) => {
    const st = getCouponStatus(c).label;
    if (filter === "ACTIVE") return st === "ACTIVE";
    if (filter === "INACTIVE") return st !== "ACTIVE";
    return true;
  });

  return (
    <div className="p-5 lg:p-8 space-y-8 text-white">
      {/* Only the date/time segment fields inside the input */}
      <style>{`
        .sg-datetime-input {
          color-scheme: dark;
        }
        .sg-datetime-input::-webkit-datetime-edit-fields-wrapper {
          display: inline-flex;
          align-items: center;
          gap: 3px;
        }
        .sg-datetime-input::-webkit-datetime-edit-month-field,
        .sg-datetime-input::-webkit-datetime-edit-day-field,
        .sg-datetime-input::-webkit-datetime-edit-year-field,
        .sg-datetime-input::-webkit-datetime-edit-hour-field,
        .sg-datetime-input::-webkit-datetime-edit-minute-field,
        .sg-datetime-input::-webkit-datetime-edit-ampm-field {
          color: #bef264;
          background-color: rgba(163, 230, 53, 0.14);
          border-radius: 5px;
          padding: 2px 5px;
          font-weight: 600;
        }
        .sg-datetime-input::-webkit-datetime-edit-month-field:focus,
        .sg-datetime-input::-webkit-datetime-edit-day-field:focus,
        .sg-datetime-input::-webkit-datetime-edit-year-field:focus,
        .sg-datetime-input::-webkit-datetime-edit-hour-field:focus,
        .sg-datetime-input::-webkit-datetime-edit-minute-field:focus,
        .sg-datetime-input::-webkit-datetime-edit-ampm-field:focus {
          background-color: #a3e635;
          color: #090d04;
          outline: none;
        }
        .sg-datetime-input::-webkit-datetime-edit-text {
          color: #a3a3a3;
          padding: 0 2px;
        }
      `}</style>

      <div>
        <h1 className="text-xl font-bold tracking-tight">Coupons Management</h1>
        <p className="text-xs text-neutral-400 mt-1">
          Create promo codes and view active vs. inactive/expired coupons.
        </p>
      </div>

      <form
        onSubmit={handleCreate}
        className="p-5 rounded-2xl bg-neutral-900 border border-neutral-800 space-y-4"
      >
        <h2 className="text-sm font-semibold uppercase tracking-wider text-neutral-200">
          Add New Coupon
        </h2>

        {error && (
          <div className="p-3 rounded-lg bg-red-950/60 border border-red-700/60 text-xs text-red-300">
            {error}
          </div>
        )}
        {successMsg && (
          <div className="p-3 rounded-lg bg-emerald-950/60 border border-emerald-700/60 text-xs text-emerald-300">
            {successMsg}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs text-neutral-400 mb-1">
              Coupon Code *
            </label>
            <input
              type="text"
              name="code"
              value={form.code}
              onChange={handleChange}
              placeholder="SMASH10"
              className="w-full rounded-xl bg-neutral-950 border border-neutral-800 px-3.5 py-2 text-sm font-mono uppercase"
              required
            />
          </div>

          <div>
            <label className="block text-xs text-neutral-400 mb-1">
              Discount Type *
            </label>
            <select
              name="discount_type"
              value={form.discount_type}
              onChange={handleChange}
              className="w-full rounded-xl bg-neutral-950 border border-neutral-800 px-3.5 py-2 text-sm"
            >
              <option value="PERCENTAGE">PERCENTAGE (%)</option>
              <option value="FLAT">FLAT (₹)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs text-neutral-400 mb-1">
              {form.discount_type === "PERCENTAGE"
                ? "Discount Percentage (1 - 90) *"
                : "Flat Discount Amount (₹) *"}
            </label>
            <input
              type="number"
              name="discount_value"
              min="1"
              max={form.discount_type === "PERCENTAGE" ? "90" : undefined}
              value={form.discount_value}
              onChange={handleChange}
              placeholder={form.discount_type === "PERCENTAGE" ? "10" : "250"}
              className="w-full rounded-xl bg-neutral-950 border border-neutral-800 px-3.5 py-2 text-sm"
              required
            />
          </div>

          {form.discount_type === "PERCENTAGE" && (
            <div>
              <label className="block text-xs text-neutral-400 mb-1">
                Max Discount Cap (₹, optional)
              </label>
              <input
                type="number"
                name="max_discount_inr"
                min="0"
                value={form.max_discount_inr}
                onChange={handleChange}
                placeholder="500"
                className="w-full rounded-xl bg-neutral-950 border border-neutral-800 px-3.5 py-2 text-sm"
              />
            </div>
          )}

          <div>
            <label className="block text-xs text-neutral-400 mb-1">
              Min Order Amount (₹)
            </label>
            <input
              type="number"
              name="min_order_inr"
              min="0"
              value={form.min_order_inr}
              onChange={handleChange}
              placeholder="999"
              className="w-full rounded-xl bg-neutral-950 border border-neutral-800 px-3.5 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs text-neutral-400 mb-1">
              Expires At *
            </label>
            <input
              type="datetime-local"
              name="expires_at"
              value={form.expires_at}
              onChange={handleChange}
              className="sg-datetime-input w-full rounded-xl bg-neutral-950 border border-neutral-800 px-3.5 py-2 text-sm"
              required
            />
          </div>

          <div>
            <label className="block text-xs text-neutral-400 mb-1">
              Total Usage Limit (empty = unlimited)
            </label>
            <input
              type="number"
              name="usage_limit_total"
              min="1"
              value={form.usage_limit_total}
              onChange={handleChange}
              placeholder="100"
              className="w-full rounded-xl bg-neutral-950 border border-neutral-800 px-3.5 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs text-neutral-400 mb-1">
              Usage Limit Per User
            </label>
            <input
              type="number"
              name="usage_limit_per_user"
              min="1"
              value={form.usage_limit_per_user}
              onChange={handleChange}
              placeholder="1"
              className="w-full rounded-xl bg-neutral-950 border border-neutral-800 px-3.5 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs text-neutral-400 mb-1">
              Description
            </label>
            <input
              type="text"
              name="description"
              value={form.description}
              onChange={handleChange}
              placeholder="Badminton gear launch offer"
              className="w-full rounded-xl bg-neutral-950 border border-neutral-800 px-3.5 py-2 text-sm"
            />
          </div>
        </div>

        <div className="flex items-center justify-between pt-2">
          <label className="inline-flex items-center gap-2 text-xs text-neutral-300 cursor-pointer">
            <input
              type="checkbox"
              name="is_active"
              checked={form.is_active}
              onChange={handleChange}
              className="rounded"
            />
            Active immediately
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="px-5 py-2.5 rounded-xl bg-lime-400 hover:bg-lime-300 disabled:opacity-60 text-black font-bold text-xs uppercase tracking-wider"
          >
            {submitting ? "Creating..." : "Create Coupon"}
          </button>
        </div>
      </form>

      <div className="p-5 rounded-2xl bg-neutral-900 border border-neutral-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-neutral-200">
            All Coupons ({filteredCoupons.length})
          </h2>

          <div className="flex gap-2 text-xs">
            {["ALL", "ACTIVE", "INACTIVE"].map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`px-3 py-1.5 rounded-lg border ${
                  filter === tab
                    ? "bg-white text-black border-white font-semibold"
                    : "bg-neutral-950 text-neutral-400 border-neutral-800 hover:text-white"
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <p className="text-xs text-neutral-400">Loading coupons...</p>
        ) : filteredCoupons.length === 0 ? (
          <p className="text-xs text-neutral-400">No coupons found.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-neutral-800 text-neutral-400">
                  <th className="py-2.5 pr-4">Code</th>
                  <th className="py-2.5 pr-4">Discount</th>
                  <th className="py-2.5 pr-4">Min Order</th>
                  <th className="py-2.5 pr-4">Usage</th>
                  <th className="py-2.5 pr-4">Expires</th>
                  <th className="py-2.5 pr-4">Status</th>
                  <th className="py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-800/70">
                {filteredCoupons.map((coupon) => {
                  const status = getCouponStatus(coupon);
                  return (
                    <tr key={coupon._id}>
                      <td className="py-3 pr-4 font-mono font-bold text-white">
                        {coupon.code}
                      </td>
                      <td className="py-3 pr-4">
                        {coupon.discount_type === "PERCENTAGE"
                          ? `${coupon.discount_value}%${
                              coupon.max_discount_paise
                                ? ` (max ${formatRupeesFromPaise(
                                    coupon.max_discount_paise
                                  )})`
                                : ""
                            }`
                          : formatRupeesFromPaise(coupon.discount_value)}
                      </td>
                      <td className="py-3 pr-4">
                        {formatRupeesFromPaise(coupon.min_order_paise)}
                      </td>
                      <td className="py-3 pr-4">
                        {coupon.used_count} / {coupon.usage_limit_total ?? "∞"}{" "}
                        (per user: {coupon.usage_limit_per_user})
                      </td>
                      <td className="py-3 pr-4">
                        {new Date(coupon.expires_at).toLocaleString("en-IN")}
                      </td>
                      <td className="py-3 pr-4">
                        <span
                          className={`inline-block px-2.5 py-1 rounded-full border text-[11px] font-semibold ${status.cls}`}
                        >
                          {status.label}
                        </span>
                      </td>
                      <td className="py-3 text-right space-x-2">
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(coupon)}
                          className="px-2.5 py-1 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-white"
                        >
                          {coupon.is_active ? "Deactivate" : "Activate"}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(coupon._id)}
                          className="px-2.5 py-1 rounded-lg bg-red-950/70 hover:bg-red-900 text-red-200"
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default CouponsAdmin;