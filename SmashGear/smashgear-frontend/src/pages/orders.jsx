import React, { useState, useEffect, useCallback } from "react";
import { Link } from "react-router-dom";
import axiosClient from "../api/axiosClient";
import OrderReturnBox from "../components/OrderReturnBox";

const formatRupees = (val = 0) =>
  `₹${Number(val || 0).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;

const parseBlobErrorMessage = async (error, fallback) => {
  const data = error?.response?.data;
  if (data instanceof Blob) {
    try {
      const text = await data.text();
      const parsed = JSON.parse(text);
      return parsed?.message || text || fallback;
    } catch {
      return fallback;
    }
  }
  return data?.message || error?.message || fallback;
};

const resolveOrderTotal = (order) => {
  if (typeof order?.pricing?.total_amount === "number") {
    return order.pricing.total_amount;
  }
  if (typeof order?.total_amount === "number") {
    return order.total_amount;
  }
  if (typeof order?.total === "number") {
    return order.total;
  }
  if (typeof order?.total_amount_paise === "number") {
    return order.total_amount_paise / 100;
  }
  if (Array.isArray(order?.items) && order.items.length > 0) {
    return order.items.reduce((sum, item) => {
      const qty = Number(item.quantity || 1);
      const line =
        typeof item.line_total === "number"
          ? item.line_total
          : Number(item.unit_price || item.price || 0) * qty;
      return sum + line;
    }, 0);
  }
  return 0;
};

const CANCEL_REASONS = [
  "Ordered by mistake",
  "Found a better price",
  "Need to change delivery address",
  "Need to change size / specs",
  "Taking too long to ship",
  "Other",
];

const STATUS_FILTERS = [
  { key: "", label: "All" },
  { key: "PLACED", label: "Placed" },
  { key: "CONFIRMED", label: "Confirmed" },
  { key: "SHIPPED", label: "Shipped" },
  { key: "OUT_FOR_DELIVERY", label: "Out for Delivery" },
  { key: "DELIVERED", label: "Delivered" },
  { key: "RETURNED", label: "Returned" },
  { key: "CANCELLED", label: "Cancelled" },
];

const TRACKING_STEPS = [
  { key: "PLACED", label: "Placed" },
  { key: "CONFIRMED", label: "Confirmed" },
  { key: "SHIPPED", label: "Shipped" },
  { key: "OUT_FOR_DELIVERY", label: "Out for Delivery" },
  { key: "DELIVERED", label: "Delivered" },
];

const CANCEL_WINDOW_MS = 2 * 24 * 60 * 60 * 1000;

const canCustomerCancel = (order) => {
  const status = String(order?.order_status || order?.status || "").toUpperCase();
  if (!["PLACED", "CONFIRMED"].includes(status)) return false;

  const createdMs = new Date(order?.created_at || order?.createdAt || 0).getTime();
  if (!createdMs || Number.isNaN(createdMs)) return true;
  return Date.now() - createdMs <= CANCEL_WINDOW_MS;
};

const OrderTimeline = ({ order }) => {
  const status = String(
    order?.order_status || order?.status || "PLACED"
  ).toUpperCase();

  const history = Array.isArray(order?.status_history)
    ? order.status_history
    : [];

  const getStepDate = (stepKey) => {
    const match = history.find(
      (h) => String(h.status || "").toUpperCase() === stepKey
    );
    if (!match?.changed_at) return "";
    return new Date(match.changed_at).toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
    });
  };

  if (status === "CANCELLED") {
    return (
      <div className="px-4 py-3 rounded-xl bg-red-950/40 border border-red-500/30 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2.5 text-red-200 font-semibold">
          <span className="w-2.5 h-2.5 rounded-full bg-red-400" />
          <span>Order Cancelled</span>
          {order.cancelled_reason && (
            <span className="text-red-300/80 font-normal">
              — {order.cancelled_reason}
            </span>
          )}
        </div>
        {getStepDate("CANCELLED") && (
          <span className="font-mono text-[11px] text-red-300/80">
            {getStepDate("CANCELLED")}
          </span>
        )}
      </div>
    );
  }

  if (status === "RETURNED") {
    const reqType = String(order?.return_request?.type || "RETURN").toUpperCase();
    return (
      <div className="px-4 py-3 rounded-xl bg-amber-950/40 border border-amber-500/30 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2.5 text-amber-200 font-semibold">
          <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
          <span>
            {reqType === "REPLACEMENT"
              ? "Order Replacement Completed"
              : "Order Returned & Refund Credited"}
          </span>
        </div>
        {getStepDate("RETURNED") && (
          <span className="font-mono text-[11px] text-amber-300/80">
            {getStepDate("RETURNED")}
          </span>
        )}
      </div>
    );
  }

  const currentIdx = Math.max(
    0,
    TRACKING_STEPS.findIndex((s) => s.key === status)
  );

  return (
    <div className="px-4 py-4 rounded-xl bg-obsidian border border-card-border/70">
      <div className="grid grid-cols-5 gap-1.5 relative">
        {TRACKING_STEPS.map((step, idx) => {
          const isCompleted = idx < currentIdx || status === "DELIVERED";
          const isCurrent = idx === currentIdx && status !== "DELIVERED";
          const stepDate = getStepDate(step.key);

          return (
            <div
              key={step.key}
              className="flex flex-col items-center text-center relative"
            >
              {idx < TRACKING_STEPS.length - 1 && (
                <div
                  className={`absolute top-3 left-1/2 w-full h-[2px] z-0 ${
                    idx < currentIdx ? "bg-lime" : "bg-card-border"
                  }`}
                />
              )}

              <div
                className={`relative z-10 w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-extrabold border transition-colors ${
                  isCompleted
                    ? "bg-lime text-on-lime border-lime"
                    : isCurrent
                    ? "bg-lime/20 text-lime-bright border-lime ring-4 ring-lime/15"
                    : "bg-surface-card text-neutral-500 border-card-border"
                }`}
              >
                {isCompleted ? "✓" : idx + 1}
              </div>

              <span
                className={`mt-2 text-[10px] sm:text-[11px] font-semibold leading-tight ${
                  isCompleted || isCurrent ? "text-white" : "text-neutral-500"
                }`}
              >
                {step.label}
              </span>

              {stepDate && (
                <span className="mt-0.5 font-mono text-[9px] text-lime-bright/80">
                  {stepDate}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

const Orders = () => {
  const [orders, setOrders] = useState([]);
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [downloadingId, setDownloadingId] = useState("");

  const [cancelTargetOrder, setCancelTargetOrder] = useState(null);
  const [cancelReasonType, setCancelReasonType] = useState(CANCEL_REASONS[0]);
  const [cancelCustomReason, setCancelCustomReason] = useState("");
  const [cancellingId, setCancellingId] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const loadMyOrders = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = {};
      if (debouncedSearch) params.search = debouncedSearch;
      if (statusFilter) params.status = statusFilter;

      const { data } = await axiosClient.get("/orders/my", { params });
      const root = data?.data || data || {};
      const list = Array.isArray(root.orders)
        ? root.orders
        : Array.isArray(root.items)
        ? root.items
        : Array.isArray(root)
        ? root
        : [];
      setOrders(list);
    } catch (err) {
      setError(err.response?.data?.message || "Failed to load your orders.");
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, statusFilter]);

  useEffect(() => {
    loadMyOrders();
  }, [loadMyOrders]);

  const openCancelModal = (order) => {
    setCancelTargetOrder(order);
    setCancelReasonType(CANCEL_REASONS[0]);
    setCancelCustomReason("");
    setError("");
  };

  const handleConfirmCancel = async (e) => {
    e.preventDefault();
    if (!cancelTargetOrder?._id) return;

    const finalReason =
      cancelReasonType === "Other"
        ? cancelCustomReason.trim()
        : cancelReasonType;

    if (!finalReason) {
      setError("Please enter a reason for cancellation.");
      return;
    }

    setError("");
    setNotice("");
    setCancellingId(cancelTargetOrder._id);
    try {
      const { data } = await axiosClient.patch(
        `/orders/${cancelTargetOrder._id}/cancel`,
        { reason: finalReason }
      );
      setNotice(data?.message || "Order cancelled successfully.");
      setCancelTargetOrder(null);
      await loadMyOrders();
    } catch (err) {
      setError(err.response?.data?.message || "Could not cancel order.");
    } finally {
      setCancellingId("");
    }
  };

  const handleDownloadInvoice = async (order) => {
    const orderId = order?._id || order?.id;
    if (!orderId) return;
    setError("");
    setDownloadingId(orderId);
    try {
      const { data } = await axiosClient.get(`/orders/${orderId}/invoice`, {
        responseType: "blob",
      });
      const pdfBlob =
        data instanceof Blob
          ? data
          : new Blob([data], { type: "application/pdf" });
      const url = URL.createObjectURL(pdfBlob);
      const link = document.createElement("a");
      const orderNo = order.order_number || orderId;
      link.href = url;
      link.download = `SmashGear-Invoice-${orderNo}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      const message = await parseBlobErrorMessage(
        err,
        "Failed to download PDF invoice."
      );
      setError(message);
    } finally {
      setDownloadingId("");
    }
  };

  const hasActiveFilters = Boolean(debouncedSearch || statusFilter);

  return (
    <div className="bg-obsidian text-white pt-2 pb-16">
      <div className="max-w-[1200px] mx-auto px-5 lg:px-12 py-4 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-widest text-lime-bright">
              Order History
            </p>
            <h1 className="text-3xl font-extrabold tracking-tight leading-tight mt-0.5">
              My Orders ({orders.length})
            </h1>
          </div>

          <Link
            to="/shop"
            className="px-4 py-2 rounded-full bg-surface-card hover:bg-surface-high border border-card-border text-xs font-bold uppercase tracking-wider text-neutral-200 shrink-0"
          >
            + Shop More Gear
          </Link>
        </div>

        {/* Search & Status Filter Chips */}
        <div className="p-4 rounded-2xl bg-surface-card border border-card-border space-y-3.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[220px]">
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search by order ID (SG-...), product name, or brand..."
                className="w-full bg-obsidian text-white text-xs sm:text-sm pl-4 pr-16 py-2.5 rounded-full border border-card-border focus:outline-none focus:border-lime"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => setSearchInput("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-mono text-neutral-400 hover:text-white"
                >
                  Clear
                </button>
              )}
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput("");
                  setDebouncedSearch("");
                  setStatusFilter("");
                }}
                className="px-3.5 py-2 rounded-full bg-obsidian border border-card-border text-[11px] font-mono text-neutral-300 hover:text-lime-bright hover:border-lime/50 shrink-0"
              >
                Reset Filters
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {STATUS_FILTERS.map((chip) => {
              const active = statusFilter === chip.key;
              return (
                <button
                  key={chip.key || "ALL"}
                  type="button"
                  onClick={() => setStatusFilter(chip.key)}
                  className={`px-3.5 py-1.5 rounded-full border font-mono text-[11px] font-bold uppercase tracking-wider transition-colors ${
                    active
                      ? "bg-lime text-on-lime border-lime"
                      : "bg-obsidian text-neutral-300 border-card-border hover:border-lime/60 hover:text-white"
                  }`}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>
        </div>

        {error && (
          <div className="p-3.5 rounded-xl bg-red-950/60 border border-red-500/40 text-red-200 text-xs">
            {error}
          </div>
        )}
        {notice && (
          <div className="p-3.5 rounded-xl bg-lime/10 border border-lime/40 text-lime-bright text-xs">
            {notice}
          </div>
        )}

        {loading ? (
          <div className="py-12 text-center font-mono text-xs text-neutral-400">
            LOADING YOUR ORDERS...
          </div>
        ) : orders.length === 0 ? (
          <div className="p-12 rounded-2xl bg-surface-card border border-card-border text-center space-y-3">
            <p className="text-neutral-400">
              {hasActiveFilters
                ? "No orders match your current search or status filter."
                : "You haven't placed any orders yet."}
            </p>
            {hasActiveFilters ? (
              <button
                type="button"
                onClick={() => {
                  setSearchInput("");
                  setDebouncedSearch("");
                  setStatusFilter("");
                }}
                className="inline-block px-6 py-2.5 rounded-full bg-surface-high hover:bg-neutral-700 text-white font-bold text-xs uppercase tracking-wider"
              >
                Show All Orders
              </button>
            ) : (
              <Link
                to="/shop"
                className="inline-block px-6 py-2.5 rounded-full bg-lime text-on-lime font-extrabold text-xs uppercase tracking-wider"
              >
                Browse Gear →
              </Link>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {orders.map((order) => {
              const status = String(
                order.order_status || order.status || "PLACED"
              ).toUpperCase();
              const paymentStatus = String(
                order.payment_status || "PENDING"
              ).toUpperCase();
              const paymentMethod = String(
                order.payment_method || "COD"
              ).toUpperCase();
              const canCancel = canCustomerCancel(order);
              const isPreShip = ["PLACED", "CONFIRMED"].includes(status);
              const isShippedOrLater = ["SHIPPED", "OUT_FOR_DELIVERY"].includes(
                status
              );
              const isDownloading = downloadingId === order._id;

              const totalVal = resolveOrderTotal(order);
              const items = Array.isArray(order.items) ? order.items : [];
              const trackingNo = order?.tracking?.tracking_number || "";
              const carrierName = order?.tracking?.carrier || "";

              return (
                <div
                  key={order._id}
                  className="p-5 sm:p-6 rounded-2xl bg-surface-card border border-card-border space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-card-border/70">
                    <div>
                      <div className="text-[11px] font-mono text-neutral-400 uppercase">
                        Order ID:{" "}
                        <span className="text-white">
                          {order.order_number || order._id}
                        </span>
                      </div>
                      {(order.created_at || order.createdAt) && (
                        <div className="text-xs text-neutral-400 mt-0.5">
                          {new Date(
                            order.created_at || order.createdAt
                          ).toLocaleString("en-IN")}{" "}
                          ·{" "}
                          <span className="font-mono text-neutral-300">
                            {paymentMethod} ({paymentStatus})
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        disabled={isDownloading}
                        onClick={() => handleDownloadInvoice(order)}
                        className="px-3.5 py-1 rounded-full bg-surface-high hover:bg-neutral-700 border border-card-border text-xs font-bold uppercase tracking-wider text-lime-bright disabled:opacity-50"
                      >
                        {isDownloading ? "PDF..." : "PDF Invoice"}
                      </button>
                      <span
                        className={`px-3 py-1 rounded-full border font-mono text-xs font-bold ${
                          status === "CANCELLED"
                            ? "bg-red-950/60 border-red-500/40 text-red-200"
                            : status === "RETURNED"
                            ? "bg-amber-950/60 border-amber-500/40 text-amber-200"
                            : status === "DELIVERED"
                            ? "bg-lime/15 border-lime text-lime-bright"
                            : "bg-surface-high border-card-border text-lime-bright"
                        }`}
                      >
                        {status}
                      </span>
                      <span className="font-mono text-base font-extrabold text-white">
                        {formatRupees(totalVal)}
                      </span>
                    </div>
                  </div>

                  <OrderTimeline order={order} />

                  {trackingNo && (
                    <div className="px-4 py-2.5 rounded-xl bg-obsidian border border-card-border/70 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="font-mono text-neutral-300">
                        <span className="text-neutral-400">TRACKING:</span>{" "}
                        <span className="text-lime-bright font-bold">
                          {trackingNo}
                        </span>
                        {carrierName && (
                          <span className="ml-2 text-neutral-400">
                            ({carrierName})
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(trackingNo);
                          setNotice("Tracking number copied.");
                        }}
                        className="px-3 py-1 rounded-full bg-surface-high border border-card-border text-[11px] font-mono text-neutral-200 hover:text-lime-bright"
                      >
                        Copy ID
                      </button>
                    </div>
                  )}

                  {items.length > 0 && (
                    <div className="space-y-2">
                      {items.map((item, idx) => {
                        const qty = Number(item.quantity || 1);
                        const unitPrice =
                          typeof item.unit_price === "number"
                            ? item.unit_price
                            : typeof item.price === "number"
                            ? item.price
                            : typeof item.unit_price_paise === "number"
                            ? item.unit_price_paise / 100
                            : 0;
                        const lineTotal =
                          typeof item.line_total === "number"
                            ? item.line_total
                            : typeof item.line_total_paise === "number"
                            ? item.line_total_paise / 100
                            : unitPrice * qty;

                        return (
                          <div
                            key={item._id || idx}
                            className="flex items-center justify-between text-xs text-neutral-200 bg-obsidian px-3.5 py-2.5 rounded-xl border border-card-border/60"
                          >
                            <div>
                              <span className="font-semibold">
                                {item.name ||
                                  item.product_name ||
                                  item.product_id?.name ||
                                  "Court Gear"}
                              </span>{" "}
                              <span className="font-mono text-neutral-400">
                                × {qty}
                              </span>
                              {item.shoe_size && (
                                <span className="ml-2 font-mono text-[11px] text-lime-bright">
                                  (Size: {item.shoe_size})
                                </span>
                              )}
                              {item.string_tension_lbs && (
                                <span className="ml-2 font-mono text-[11px] text-lime-bright">
                                  ({item.string_tension_lbs} lbs)
                                </span>
                              )}
                            </div>
                            <span className="font-mono">
                              {formatRupees(lineTotal)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <OrderReturnBox order={order} onUpdated={loadMyOrders} />

                  {canCancel && (
                    <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
                      <button
                        type="button"
                        disabled={cancellingId === order._id}
                        onClick={() => openCancelModal(order)}
                        className="px-4 py-1.5 rounded-full border text-xs font-bold uppercase tracking-wider bg-red-950/60 hover:bg-red-900/70 border-red-500/40 text-red-200 disabled:opacity-60"
                      >
                        {cancellingId === order._id
                          ? "Cancelling..."
                          : "Cancel Order"}
                      </button>
                    </div>
                  )}

                  {!canCancel && (isShippedOrLater || isPreShip) && (
                    <div className="flex items-center justify-end pt-1">
                      <span className="text-[11px] font-mono text-neutral-400">
                        {isShippedOrLater
                          ? "Cannot cancel once shipped"
                          : "Cancellation window (2 days) expired"}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Cancel Reason Confirmation Modal */}
      {cancelTargetOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm px-4"
          onClick={() => !cancellingId && setCancelTargetOrder(null)}
        >
          <form
            onSubmit={handleConfirmCancel}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-surface-card border border-card-border p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-mono uppercase tracking-widest text-red-300">
                  Order {cancelTargetOrder.order_number || cancelTargetOrder._id}
                </p>
                <h3 className="text-lg font-extrabold text-white mt-0.5">
                  Cancel this order?
                </h3>
              </div>
              <button
                type="button"
                disabled={Boolean(cancellingId)}
                onClick={() => setCancelTargetOrder(null)}
                className="text-xs text-neutral-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-neutral-300 leading-relaxed">
              {["PAID", "REFUND_PENDING"].includes(
                String(cancelTargetOrder.payment_status || "").toUpperCase()
              )
                ? "Once cancelled, admin approval credits your refund to your Court Wallet."
                : "This will cancel your order."}
            </p>

            <div>
              <label className="block text-[10px] font-mono uppercase tracking-wider text-neutral-400 mb-1.5">
                Reason for Cancellation
              </label>
              <select
                value={cancelReasonType}
                onChange={(e) => setCancelReasonType(e.target.value)}
                className="w-full bg-obsidian text-white text-xs px-3.5 py-2.5 rounded-xl border border-card-border focus:outline-none focus:border-lime"
              >
                {CANCEL_REASONS.map((reason) => (
                  <option key={reason} value={reason}>
                    {reason}
                  </option>
                ))}
              </select>
            </div>

            {cancelReasonType === "Other" && (
              <div>
                <label className="block text-[10px] font-mono uppercase tracking-wider text-neutral-400 mb-1.5">
                  Tell us more
                </label>
                <textarea
                  rows={3}
                  required
                  maxLength={250}
                  value={cancelCustomReason}
                  onChange={(e) => setCancelCustomReason(e.target.value)}
                  placeholder="Write your cancellation reason..."
                  className="w-full bg-obsidian text-white text-xs p-3 rounded-xl border border-card-border focus:outline-none focus:border-lime"
                />
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={Boolean(cancellingId)}
                onClick={() => setCancelTargetOrder(null)}
                className="px-4 py-2 rounded-full bg-surface-high text-neutral-300 text-xs font-bold uppercase"
              >
                Keep Order
              </button>
              <button
                type="submit"
                disabled={Boolean(cancellingId)}
                className="px-5 py-2 rounded-full bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white font-extrabold text-xs uppercase"
              >
                {cancellingId ? "Cancelling..." : "Confirm Cancel"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default Orders;