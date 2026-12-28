import React, { useState, useEffect, useCallback } from "react";
import axiosClient from "../api/axiosClient";

const formatRupees = (val = 0) =>
  `₹${Number(val || 0).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;

const formatDateTime = (d) => {
  if (!d) return "—";
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return "—";
  return dt.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const resolveTotal = (o) =>
  Number(
    o?.pricing?.total_amount ??
      o?.total_amount ??
      (o?.total_amount_paise ? o.total_amount_paise / 100 : 0)
  );

const ReturnsRefundsAdmin = () => {
  const [orders, setOrders] = useState([]);
  const [tab, setTab] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await axiosClient.get("/orders", {
        params: { limit: 100, include_failed: "false" },
      });
      const root = data?.data || data || {};
      const list = Array.isArray(root.orders) ? root.orders : [];
      const relevant = list.filter((o) => {
        const st = String(o.order_status || "").toUpperCase();
        const ps = String(o.payment_status || "").toUpperCase();
        const retSt = String(o.return_request?.status || "NONE").toUpperCase();
        return (
          st === "CANCELLED" ||
          st === "RETURNED" ||
          ps === "REFUND_PENDING" ||
          ps === "REFUNDED" ||
          retSt !== "NONE"
        );
      });
      setOrders(relevant);
    } catch (err) {
      setError(err.response?.data?.message || "Failed to load returns & refunds.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filtered = orders.filter((o) => {
    const st = String(o.order_status || "").toUpperCase();
    const ps = String(o.payment_status || "").toUpperCase();
    const retSt = String(o.return_request?.status || "NONE").toUpperCase();

    if (tab === "REFUND_QUEUE") {
      return st === "CANCELLED" || ps === "REFUND_PENDING" || ps === "REFUNDED";
    }
    if (tab === "RETURNS") {
      return retSt !== "NONE" || st === "RETURNED";
    }
    return true;
  });

  const handleRefundWallet = async (orderId) => {
    setBusyId(orderId);
    setError("");
    setNotice("");
    try {
      const { data } = await axiosClient.patch(`/orders/${orderId}/refund-wallet`);
      setNotice(data?.message || "Refund credited to customer Court Wallet.");
      await loadData();
    } catch (err) {
      setError(err.response?.data?.message || "Wallet refund failed.");
    } finally {
      setBusyId("");
    }
  };

  const handleReturnReview = async (orderId, action) => {
    setBusyId(orderId);
    setError("");
    setNotice("");
    try {
      const { data } = await axiosClient.patch(`/orders/${orderId}/return-review`, {
        action,
      });
      setNotice(data?.message || `Return ${action.toLowerCase()}d.`);
      await loadData();
    } catch (err) {
      setError(err.response?.data?.message || "Failed to review return.");
    } finally {
      setBusyId("");
    }
  };

  return (
    <div className="max-w-[1280px] mx-auto space-y-6 text-white pb-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-lime-bright">
            Post-Order Operations
          </p>
          <h1 className="text-2xl sm:text-3xl font-extrabold mt-0.5">
            Returns &amp; Refunds ({filtered.length})
          </h1>
        </div>

        <div className="flex flex-wrap gap-2">
          {[
            { id: "ALL", label: "All" },
            { id: "REFUND_QUEUE", label: "Refund Queue" },
            { id: "RETURNS", label: "Return Requests" },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-4 py-2 rounded-xl text-xs font-bold border ${
                tab === t.id
                  ? "bg-lime text-on-lime border-lime"
                  : "bg-surface-card text-neutral-300 border-card-border"
              }`}
            >
              {t.label}
            </button>
          ))}
          <button
            type="button"
            onClick={loadData}
            className="px-4 py-2 rounded-xl bg-surface-high border border-card-border text-xs font-bold uppercase"
          >
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-950/70 border border-rose-500/40 text-rose-200 text-xs flex justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => setError("")}>✕</button>
        </div>
      )}
      {notice && (
        <div className="p-3.5 rounded-xl bg-lime/10 border border-lime/40 text-lime-bright text-xs flex justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice("")}>✕</button>
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl bg-surface-card border border-card-border py-14 text-center font-mono text-xs text-neutral-400">
          LOADING RETURNS &amp; REFUNDS...
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl bg-surface-card border border-card-border py-14 text-center text-neutral-400 text-sm">
          No return or refund records found.
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((order) => {
            const st = String(order.order_status || "").toUpperCase();
            const ps = String(order.payment_status || "").toUpperCase();
            const ret = order.return_request || {};
            const retSt = String(ret.status || "NONE").toUpperCase();
            const isReplacement = String(ret.type || "").toUpperCase() === "REPLACEMENT";
            const alreadyRefunded = Boolean(order.wallet_refunded) || ps === "REFUNDED";
            const canRefund =
              ["CANCELLED", "RETURNED"].includes(st) &&
              !isReplacement &&
              !alreadyRefunded &&
              ["PAID", "REFUND_PENDING"].includes(ps);
            const busy = busyId === order._id;
            const addr = order.shipping_address || {};

            return (
              <div
                key={order._id}
                className="rounded-2xl bg-surface-card border border-card-border p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-mono text-sm font-bold text-white">
                        {order.order_number || order._id}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full font-mono text-[11px] bg-obsidian border border-card-border text-neutral-200">
                        {st}
                      </span>
                      {retSt !== "NONE" && (
                        <span className="px-2.5 py-0.5 rounded-full font-mono text-[11px] bg-amber-500/15 border border-amber-400/40 text-amber-200">
                          {isReplacement ? "REPLACEMENT" : "RETURN"} · {retSt}
                        </span>
                      )}
                      <span
                        className={`px-2.5 py-0.5 rounded-full font-mono text-[11px] border ${
                          alreadyRefunded
                            ? "bg-emerald-500/15 border-emerald-500/35 text-emerald-300"
                            : ps === "REFUND_PENDING"
                            ? "bg-amber-500/15 border-amber-500/35 text-amber-200"
                            : "bg-obsidian border-card-border text-neutral-400"
                        }`}
                      >
                        {order.payment_method} ({ps})
                      </span>
                    </div>
                    <div className="text-xs text-neutral-400">
                      {addr.full_name || "Customer"} · {addr.phone || "—"} ·{" "}
                      {addr.city || ""} · {order.cancelled_reason || ret.reason || "No note"}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-extrabold text-sm mr-2">
                      {formatRupees(resolveTotal(order))}
                    </span>

                    {retSt === "REQUESTED" && (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleReturnReview(order._id, "APPROVE")}
                          className="px-3.5 py-2 rounded-xl bg-lime text-on-lime text-xs font-extrabold"
                        >
                          Approve Return
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleReturnReview(order._id, "REJECT")}
                          className="px-3.5 py-2 rounded-xl bg-rose-950 text-rose-200 border border-rose-500/40 text-xs font-bold"
                        >
                          Reject
                        </button>
                      </>
                    )}

                    {retSt === "APPROVED" && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleReturnReview(order._id, "COMPLETE")}
                        className="px-3.5 py-2 rounded-xl bg-amber-400 text-black text-xs font-extrabold"
                      >
                        Complete Return
                      </button>
                    )}

                    {canRefund ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleRefundWallet(order._id)}
                        className="px-4 py-2 rounded-xl bg-lime hover:bg-lime-bright text-on-lime text-xs font-extrabold"
                      >
                        Refund Wallet
                      </button>
                    ) : (
                      alreadyRefunded &&
                      !isReplacement && (
                        <span className="px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 font-mono text-xs font-bold">
                          Refunded ✓
                        </span>
                      )
                    )}
                  </div>
                </div>

                {retSt !== "NONE" && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                    <div className="rounded-xl bg-obsidian px-3.5 py-2.5 border border-card-border">
                      <div className="font-bold text-amber-200">1. Requested</div>
                      <div className="font-mono text-[11px] text-neutral-400 mt-0.5">
                        {formatDateTime(ret.requested_at)}
                      </div>
                    </div>
                    <div className="rounded-xl bg-obsidian px-3.5 py-2.5 border border-card-border">
                      <div className="font-bold text-amber-200">2. Approved</div>
                      <div className="font-mono text-[11px] text-neutral-400 mt-0.5">
                        {["APPROVED", "COMPLETED"].includes(retSt)
                          ? formatDateTime(ret.resolved_at)
                          : "Pending"}
                      </div>
                    </div>
                    <div className="rounded-xl bg-obsidian px-3.5 py-2.5 border border-card-border">
                      <div className="font-bold text-emerald-300">
                        3. {isReplacement ? "Replaced" : "Returned & Refunded"}
                      </div>
                      <div className="font-mono text-[11px] text-neutral-400 mt-0.5">
                        {retSt === "COMPLETED"
                          ? alreadyRefunded
                            ? "Wallet Credited ✓"
                            : "Completed"
                          : "Awaiting"}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default ReturnsRefundsAdmin;