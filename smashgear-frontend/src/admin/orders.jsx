import React, { useState, useEffect, useCallback, useMemo } from "react";
import { Link } from "react-router-dom";
import axiosClient from "../api/axiosClient";

const PAGE_SIZE = 20;

const STEPS = [
  { key: "PLACED", label: "Placed" },
  { key: "CONFIRMED", label: "Confirmed" },
  { key: "SHIPPED", label: "Shipped" },
  { key: "OUT_FOR_DELIVERY", label: "Out for Delivery" },
  { key: "DELIVERED", label: "Delivered" },
];

const STEP_INDEX = {
  PLACED: 0,
  CONFIRMED: 1,
  SHIPPED: 2,
  OUT_FOR_DELIVERY: 3,
  DELIVERED: 4,
};

const COURIERS = ["Delhivery", "BlueDart", "DTDC", "India Post", "Ekart"];

const STATUS_TABS = [
  { key: "", label: "All" },
  { key: "PLACED", label: "Placed" },
  { key: "CONFIRMED", label: "Confirmed" },
  { key: "SHIPPED", label: "Shipped" },
  { key: "OUT_FOR_DELIVERY", label: "Out for Delivery" },
  { key: "DELIVERED", label: "Delivered" },
  { key: "RETURNED", label: "Returned" },
  { key: "CANCELLED", label: "Cancelled" },
];

const SORT_OPTIONS = [
  { value: "-created_at", label: "Newest first" },
  { value: "created_at", label: "Oldest first" },
  { value: "-total_amount", label: "Value: High → Low" },
  { value: "total_amount", label: "Value: Low → High" },
];

const ALLOWED_NEXT = {
  PLACED: ["PLACED", "CONFIRMED", "CANCELLED"],
  CONFIRMED: ["CONFIRMED", "SHIPPED", "CANCELLED"],
  SHIPPED: ["SHIPPED", "OUT_FOR_DELIVERY"],
  OUT_FOR_DELIVERY: ["OUT_FOR_DELIVERY", "DELIVERED"],
  DELIVERED: ["DELIVERED", "RETURNED"],
  RETURNED: ["RETURNED"],
  CANCELLED: ["CANCELLED"],
};

const formatRupees = (val = 0) =>
  `₹${Number(val || 0).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;

const formatShortDate = (d) => {
  if (!d) return "";
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return "";
  return dt.toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
};

const generateAwbCode = (carrier = "SGX") => {
  const prefix =
    String(carrier || "SGX")
      .replace(/[^A-Za-z]/g, "")
      .slice(0, 3)
      .toUpperCase() || "SGX";
  const stamp = new Date().toISOString().slice(2, 10).replace(/-/g, "");
  const rand = Math.floor(100000 + Math.random() * 900000);
  return `${prefix}${stamp}${rand}IN`;
};

const parseBlobErrorMessage = async (error, fallback) => {
  const data = error?.response?.data;
  if (data instanceof Blob) {
    try {
      const parsed = JSON.parse(await data.text());
      return parsed?.message || fallback;
    } catch {
      return fallback;
    }
  }
  return data?.message || error?.message || fallback;
};

const resolveOrderTotal = (order) => {
  if (typeof order?.pricing?.total_amount === "number") return order.pricing.total_amount;
  if (typeof order?.total_amount === "number") return order.total_amount;
  if (typeof order?.total_amount_paise === "number") return order.total_amount_paise / 100;
  return 0;
};

const OrderProgressLine = ({ order }) => {
  const status = String(order.order_status || "PLACED").toUpperCase();

  if (status === "CANCELLED") {
    return (
      <div className="rounded-xl bg-rose-950/35 border border-rose-500/30 px-4 py-3 flex items-center justify-between text-xs">
        <span className="font-semibold text-rose-200">Order Cancelled</span>
        <span className="font-mono text-[11px] text-rose-300/80">
          {order.cancelled_reason || "Fulfillment stopped"}
        </span>
      </div>
    );
  }

  if (status === "RETURNED") {
    const req = order.return_request || {};
    const isReplacement = String(req.type || "").toUpperCase() === "REPLACEMENT";
    const refunded =
      Boolean(order.wallet_refunded) ||
      String(order.payment_status || "").toUpperCase() === "REFUNDED";

    return (
      <div className="rounded-xl bg-amber-950/30 border border-amber-500/35 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 font-semibold text-amber-200">
          <span className="w-2 h-2 rounded-full bg-amber-400" />
          <span>
            {isReplacement
              ? "Replacement Completed"
              : refunded
              ? "Returned & Wallet Refunded"
              : "Order Returned"}
          </span>
        </div>
        <span className="font-mono text-[11px] text-amber-300/85">
          {formatShortDate(req.resolved_at || order.updated_at) || "Completed"}
        </span>
      </div>
    );
  }

  const currentIdx = STEP_INDEX[status] ?? 0;
  const historyMap = {};
  for (const h of order.status_history || []) {
    if (h?.status && !historyMap[h.status]) {
      historyMap[h.status] = h.changed_at;
    }
  }

  return (
    <div className="rounded-xl bg-obsidian/80 border border-card-border/80 px-4 py-3.5">
      <div className="relative flex items-center justify-between">
        <div className="absolute left-3 right-3 top-3 h-[2px] bg-white/10" />
        <div
          className="absolute left-3 top-3 h-[2px] bg-lime transition-all"
          style={{
            width: `${Math.min(
              100,
              Math.max(0, (currentIdx / (STEPS.length - 1)) * 100)
            )}%`,
          }}
        />
        {STEPS.map((st, idx) => {
          const done = idx <= currentIdx;
          const active = idx === currentIdx && status !== "DELIVERED";
          const stamp =
            historyMap[st.key] || (st.key === "PLACED" ? order.created_at : null);

          return (
            <div key={st.key} className="relative z-10 flex flex-col items-center gap-1.5">
              <div
                className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold border ${
                  done
                    ? "bg-lime text-on-lime border-lime"
                    : "bg-surface-card text-neutral-500 border-card-border"
                } ${active ? "ring-2 ring-lime/40" : ""}`}
              >
                {idx < currentIdx || status === "DELIVERED" ? "✓" : idx + 1}
              </div>
              <span
                className={`text-[10px] font-medium whitespace-nowrap ${
                  done ? "text-white" : "text-neutral-500"
                }`}
              >
                {st.label}
              </span>
              <span className="text-[9px] font-mono text-neutral-500 h-3">
                {done ? formatShortDate(stamp) : ""}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

const OrdersAdmin = () => {
  const [orders, setOrders] = useState([]);
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [includeFailedOnline, setIncludeFailedOnline] = useState(false);
  const [sortBy, setSortBy] = useState("-created_at");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalOrders, setTotalOrders] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState("");
  const [downloadingId, setDownloadingId] = useState("");

  const [drawerOrderId, setDrawerOrderId] = useState(null);
  const [carrierInput, setCarrierInput] = useState("Delhivery");
  const [awbInput, setAwbInput] = useState("");
  const [savingTracking, setSavingTracking] = useState(false);

  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState("");

  const drawerOrder = useMemo(
    () => orders.find((o) => o._id === drawerOrderId) || null,
    [orders, drawerOrderId]
  );

  useEffect(() => {
    const t = setTimeout(() => {
      const next = searchInput.trim();
      setDebouncedSearch((prev) => {
        if (prev !== next) setPage(1);
        return next;
      });
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = {
        page,
        limit: PAGE_SIZE,
        sort: sortBy,
        include_failed: includeFailedOnline ? "true" : "false",
      };
      if (debouncedSearch) params.search = debouncedSearch;
      if (statusFilter) params.status = statusFilter;

      const { data } = await axiosClient.get("/orders", { params });
      const root = data?.data || data || {};
      const rawList = Array.isArray(root.orders) ? root.orders : [];
      const list = includeFailedOnline
        ? rawList
        : rawList.filter(
            (ord) =>
              !(
                String(ord.payment_method || "").toUpperCase() === "ONLINE" &&
                String(ord.payment_status || "").toUpperCase() === "FAILED"
              )
          );

      const respPages = Math.max(1, Number(root.pages ?? 1) || 1);
      setOrders(list);
      setTotalOrders(Number(root.total ?? list.length ?? 0));
      setTotalPages(respPages);
      setPage((p) => Math.min(respPages, Math.max(1, Number(root.page ?? p) || 1)));
    } catch (err) {
      setError(err.response?.data?.message || "Failed to load orders.");
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, statusFilter, includeFailedOnline, sortBy, page]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  const patchOrder = (id, patch) => {
    setOrders((prev) => prev.map((o) => (o._id === id ? { ...o, ...patch } : o)));
  };

  const openDrawer = (order) => {
    setDrawerOrderId(order._id);
    const carrier = order?.tracking?.carrier || "Delhivery";
    setCarrierInput(carrier);
    setAwbInput(order?.tracking?.tracking_number || generateAwbCode(carrier));
  };

  const saveTracking = async (orderId, carrier, awb) => {
    setSavingTracking(true);
    setError("");
    setNotice("");
    try {
      const cleanAwb = String(awb || generateAwbCode(carrier))
        .trim()
        .toUpperCase();
      const { data } = await axiosClient.patch(`/orders/${orderId}/tracking`, {
        carrier: String(carrier || "Delhivery").trim(),
        tracking_number: cleanAwb,
      });
      patchOrder(orderId, {
        tracking: data?.order?.tracking || {
          carrier,
          tracking_number: cleanAwb,
          updated_at: new Date().toISOString(),
        },
      });
      setNotice(`Tracking saved: ${cleanAwb}`);
    } catch (err) {
      setError(err.response?.data?.message || "Failed to save tracking.");
    } finally {
      setSavingTracking(false);
    }
  };

  const executeStatusUpdate = async (order, nextStatus, note = "") => {
    setBusyId(order._id);
    setError("");
    setNotice("");
    try {
      const { data } = await axiosClient.patch(`/orders/${order._id}/status`, {
        order_status: nextStatus,
        ...(note ? { note } : {}),
      });
      const updated = data?.order || {};
      patchOrder(order._id, updated);
      setNotice(
        nextStatus === "SHIPPED" && updated?.tracking?.tracking_number
          ? `Shipped · AWB ${updated.tracking.tracking_number}`
          : `Updated to ${nextStatus}`
      );
    } catch (err) {
      setError(err.response?.data?.message || "Failed to update status.");
    } finally {
      setBusyId("");
    }
  };

  const handleStatusSelect = (order, nextStatus) => {
    if (nextStatus === "CANCELLED") {
      setCancelTarget(order);
      setCancelReason("");
      return;
    }
    executeStatusUpdate(order, nextStatus);
  };

  const handleConfirmCancel = async (e) => {
    e.preventDefault();
    if (!cancelTarget) return;
    const target = cancelTarget;
    const note = cancelReason.trim() || "Cancelled by admin.";
    setCancelTarget(null);
    await executeStatusUpdate(target, "CANCELLED", note);
  };

  const handleRefundWallet = async (orderId) => {
    setBusyId(orderId);
    setError("");
    setNotice("");
    try {
      const { data } = await axiosClient.patch(`/orders/${orderId}/refund-wallet`);
      patchOrder(orderId, {
        ...(data?.order || {}),
        payment_status: "REFUNDED",
        wallet_refunded: true,
      });
      setNotice(data?.message || "Refund credited to customer Court Wallet.");
    } catch (err) {
      setError(err.response?.data?.message || "Refund failed.");
    } finally {
      setBusyId("");
    }
  };

  const handleReturnAction = async (orderId, action) => {
    setBusyId(orderId);
    setError("");
    setNotice("");
    try {
      const { data } = await axiosClient.patch(`/orders/${orderId}/return-review`, {
        action,
      });
      patchOrder(orderId, data?.order || {});
      setNotice(`Return ${action.toLowerCase()}d.`);
    } catch (err) {
      setError(err.response?.data?.message || "Return action failed.");
    } finally {
      setBusyId("");
    }
  };

  const handleDownloadInvoice = async (order) => {
    const id = order?._id;
    if (!id) return;
    setDownloadingId(id);
    setError("");
    try {
      const { data } = await axiosClient.get(`/orders/${id}/invoice`, {
        responseType: "blob",
      });
      const blob =
        data instanceof Blob ? data : new Blob([data], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `SmashGear-Invoice-${order.order_number || id}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(await parseBlobErrorMessage(err, "Invoice download failed."));
    } finally {
      setDownloadingId("");
    }
  };

  const drawerStatus = String(drawerOrder?.order_status || "PLACED").toUpperCase();
  const drawerPs = String(drawerOrder?.payment_status || "PENDING").toUpperCase();
  const drawerTerminal = ["CANCELLED", "RETURNED"].includes(drawerStatus);
  const drawerReplacement =
    drawerStatus === "RETURNED" &&
    String(drawerOrder?.return_request?.type || "").toUpperCase() === "REPLACEMENT";
  const drawerRefunded = Boolean(drawerOrder?.wallet_refunded) || drawerPs === "REFUNDED";
  const drawerCanRefund =
    drawerOrder &&
    ["CANCELLED", "RETURNED"].includes(drawerStatus) &&
    !drawerReplacement &&
    !drawerRefunded;
  const drawerPricing = drawerOrder?.pricing || {};

  return (
    <div className="max-w-[1280px] mx-auto space-y-6 text-white pb-14">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-lime-bright">
            Order Management
          </p>
          <h1 className="text-2xl sm:text-3xl font-extrabold mt-0.5">
            Orders ({totalOrders})
          </h1>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search order ID, customer, phone..."
            className="w-full sm:w-72 bg-surface-card text-sm px-4 py-2.5 rounded-xl border border-card-border focus:outline-none focus:border-lime"
          />
          <button
            type="button"
            onClick={loadOrders}
            className="px-4 py-2.5 rounded-xl bg-surface-high hover:bg-neutral-700 border border-card-border text-xs font-bold uppercase"
          >
            Refresh
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {STATUS_TABS.map((t) => (
            <button
              key={t.key || "ALL"}
              type="button"
              onClick={() => {
                setStatusFilter(t.key);
                setPage(1);
              }}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border ${
                statusFilter === t.key
                  ? "bg-lime text-on-lime border-lime"
                  : "bg-surface-card text-neutral-300 border-card-border hover:text-white"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <select
            value={sortBy}
            onChange={(e) => {
              setSortBy(e.target.value);
              setPage(1);
            }}
            className="bg-surface-card text-xs px-3 py-2 rounded-xl border border-card-border"
          >
            {SORT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>

          <label className="inline-flex items-center gap-2 text-xs text-neutral-300 bg-surface-card px-3 py-2 rounded-xl border border-card-border cursor-pointer">
            <input
              type="checkbox"
              checked={includeFailedOnline}
              onChange={(e) => {
                setIncludeFailedOnline(e.target.checked);
                setPage(1);
              }}
              className="accent-[#95E116]"
            />
            Failed Online
          </label>
        </div>
      </div>

      {error && (
        <div className="px-4 py-3 rounded-xl bg-rose-950/70 border border-rose-500/40 text-rose-200 text-xs flex justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => setError("")}>✕</button>
        </div>
      )}
      {notice && (
        <div className="px-4 py-3 rounded-xl bg-lime/10 border border-lime/40 text-lime-bright text-xs flex justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice("")}>✕</button>
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl bg-surface-card border border-card-border py-16 text-center font-mono text-xs text-neutral-400">
          LOADING ORDERS...
        </div>
      ) : orders.length === 0 ? (
        <div className="rounded-2xl bg-surface-card border border-card-border py-14 text-center text-neutral-400 text-sm">
          No orders found.
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => {
            const status = String(order.order_status || "PLACED").toUpperCase();
            const pm = String(order.payment_method || "COD").toUpperCase();
            const ps = String(order.payment_status || "PENDING").toUpperCase();
            const isTerminal = ["CANCELLED", "RETURNED"].includes(status);
            const isReplacement =
              status === "RETURNED" &&
              String(order.return_request?.type || "").toUpperCase() === "REPLACEMENT";
            const isAlreadyRefunded = Boolean(order.wallet_refunded) || ps === "REFUNDED";
            const canRefund =
              ["CANCELLED", "RETURNED"].includes(status) &&
              !isReplacement &&
              !isAlreadyRefunded;

            const awb = order?.tracking?.tracking_number || "";
            const carrier = order?.tracking?.carrier || "";
            const addr = order.shipping_address || {};
            const cust = order.user_id || {};
            const items = Array.isArray(order.items) ? order.items : [];
            const busy = busyId === order._id;

            return (
              <div
                key={order._id}
                className="rounded-2xl bg-surface-card border border-card-border p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-mono text-sm font-bold text-white">
                        {order.order_number || order._id}
                      </span>
                      <span className="text-xs font-mono text-neutral-400">
                        {pm} ({ps})
                      </span>
                      {awb && (
                        <span className="px-2.5 py-0.5 rounded-full bg-lime/10 border border-lime/35 text-lime-bright font-mono text-[11px]">
                          {carrier ? `${carrier} · ` : ""}
                          {awb}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-neutral-400">
                      {addr.full_name || cust.full_name || "Customer"} ·{" "}
                      {addr.phone || cust.phone || "—"} · {addr.city || ""}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-base font-extrabold text-white mr-1">
                      {formatRupees(resolveOrderTotal(order))}
                    </span>

                    <select
                      value={status}
                      disabled={busy || isTerminal}
                      onChange={(e) => handleStatusSelect(order, e.target.value)}
                      className="bg-obsidian text-white font-mono text-xs font-bold px-3 py-2 rounded-xl border border-card-border focus:outline-none focus:border-lime disabled:opacity-60"
                    >
                      {(ALLOWED_NEXT[status] || [status]).map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>

                    {canRefund ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleRefundWallet(order._id)}
                        className="px-3.5 py-2 rounded-xl bg-lime hover:bg-lime-bright text-on-lime text-xs font-extrabold"
                      >
                        Refund Wallet
                      </button>
                    ) : (
                      isAlreadyRefunded &&
                      !isReplacement && (
                        <span className="px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 font-mono text-[11px] font-bold">
                          Refunded ✓
                        </span>
                      )
                    )}

                    <button
                      type="button"
                      onClick={() => openDrawer(order)}
                      className="px-3.5 py-2 rounded-xl bg-obsidian hover:bg-surface-high border border-card-border text-xs font-semibold text-lime-bright"
                    >
                      Details &amp; AWB
                    </button>

                    <button
                      type="button"
                      disabled={downloadingId === order._id}
                      onClick={() => handleDownloadInvoice(order)}
                      className="px-3.5 py-2 rounded-xl bg-obsidian hover:bg-surface-high border border-card-border text-xs font-semibold text-neutral-200"
                    >
                      {downloadingId === order._id ? "PDF…" : "Invoice"}
                    </button>
                  </div>
                </div>

                <OrderProgressLine order={order} />

                {items.length > 0 && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {items.map((it, idx) => (
                      <div
                        key={it._id || idx}
                        className="flex items-center justify-between text-xs bg-obsidian/60 px-3.5 py-2 rounded-xl border border-card-border/60"
                      >
                        <span className="truncate text-neutral-200">
                          {it.name} × {it.quantity}
                          {it.shoe_size ? ` (UK ${it.shoe_size})` : ""}
                          {it.string_tension_lbs ? ` (${it.string_tension_lbs} lbs)` : ""}
                        </span>
                        <span className="font-mono text-neutral-300 ml-2 shrink-0">
                          {formatRupees(
                            it.line_total ??
                              Number(it.unit_price || 0) * Number(it.quantity || 1)
                          )}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {order.return_request?.status === "REQUESTED" && (
                  <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs">
                    <span className="text-amber-200 font-mono">
                      {order.return_request.type || "RETURN"} REQUESTED:{" "}
                      {order.return_request.reason}
                    </span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleReturnAction(order._id, "APPROVE")}
                        className="px-3 py-1 rounded-lg bg-lime text-on-lime font-bold"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReturnAction(order._id, "REJECT")}
                        className="px-3 py-1 rounded-lg bg-rose-950 text-rose-200 border border-rose-500/40"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {totalOrders > 0 && (
        <div className="flex items-center justify-between text-xs font-mono text-neutral-400">
          <div>
            Page <span className="text-white font-bold">{page}</span> of{" "}
            <span className="text-white font-bold">{totalPages}</span>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3.5 py-1.5 rounded-xl bg-surface-card border border-card-border disabled:opacity-40"
            >
              Prev
            </button>
            <button
              type="button"
              disabled={page >= totalPages || loading}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-3.5 py-1.5 rounded-xl bg-surface-card border border-card-border disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {drawerOrder && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex justify-end"
          onClick={() => setDrawerOrderId(null)}
        >
          <aside
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg h-full bg-surface-card border-l border-card-border p-6 overflow-y-auto space-y-5"
          >
            <div className="flex items-start justify-between border-b border-card-border pb-4">
              <div>
                <div className="text-[11px] font-mono text-lime-bright">
                  {drawerOrder.order_number || drawerOrder._id}
                </div>
                <h2 className="text-xl font-extrabold">Order Details</h2>
                <div className="text-[11px] text-neutral-400 font-mono mt-0.5">
                  {String(drawerOrder.payment_method || "COD").toUpperCase()} ·{" "}
                  {drawerPs}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOrderId(null)}
                className="px-3 py-1 rounded-lg bg-obsidian border border-card-border text-xs"
              >
                Close
              </button>
            </div>

            <OrderProgressLine order={drawerOrder} />

            <div className="rounded-xl bg-obsidian border border-card-border p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono uppercase text-neutral-400">
                  Fulfillment &amp; Refund
                </span>
                {(drawerStatus === "CANCELLED" ||
                  drawerStatus === "RETURNED" ||
                  drawerOrder.return_request?.status === "REQUESTED") && (
                  <Link
                    to="/admin/returns-refunds"
                    className="text-[11px] font-mono text-lime-bright hover:underline"
                  >
                    Open Returns &amp; Refunds →
                  </Link>
                )}
              </div>

              <select
                value={drawerStatus}
                disabled={busyId === drawerOrder._id || drawerTerminal}
                onChange={(e) => handleStatusSelect(drawerOrder, e.target.value)}
                className="w-full bg-surface-card text-white font-mono text-xs font-bold px-3 py-2.5 rounded-xl border border-card-border focus:outline-none focus:border-lime disabled:opacity-60"
              >
                {(ALLOWED_NEXT[drawerStatus] || [drawerStatus]).map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>

              {drawerCanRefund ? (
                <button
                  type="button"
                  disabled={busyId === drawerOrder._id}
                  onClick={() => handleRefundWallet(drawerOrder._id)}
                  className="w-full py-2.5 rounded-xl bg-lime hover:bg-lime-bright text-on-lime font-extrabold text-xs uppercase"
                >
                  {busyId === drawerOrder._id ? "Processing…" : "Approve & Refund Wallet"}
                </button>
              ) : (
                drawerRefunded &&
                !drawerReplacement && (
                  <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/35 px-3 py-2 text-center font-mono text-xs font-bold text-emerald-300">
                    Refunded to Court Wallet ✓
                  </div>
                )
              )}
            </div>

            <div className="rounded-xl bg-obsidian border border-card-border p-4 space-y-2.5">
              <div className="text-xs font-mono uppercase text-neutral-400">
                Ordered Items ({drawerOrder.items?.length || 0})
              </div>
              {(drawerOrder.items || []).map((it, idx) => (
                <div
                  key={it._id || idx}
                  className="flex items-start justify-between gap-3 text-xs border-b border-card-border/50 pb-2 last:border-b-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-white">{it.name}</div>
                    <div className="text-[11px] font-mono text-neutral-400">
                      Qty {it.quantity}
                      {it.shoe_size ? ` · UK ${it.shoe_size}` : ""}
                      {it.string_tension_lbs ? ` · ${it.string_tension_lbs} lbs` : ""}
                    </div>
                  </div>
                  <span className="font-mono text-neutral-200 shrink-0">
                    {formatRupees(
                      it.line_total ??
                        Number(it.unit_price || 0) * Number(it.quantity || 1)
                    )}
                  </span>
                </div>
              ))}
            </div>

            <div className="rounded-xl bg-obsidian border border-card-border p-4 text-xs space-y-1.5">
              <div className="font-mono uppercase text-neutral-400 mb-1">
                Pricing Summary
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-400">Subtotal</span>
                <span className="font-mono">{formatRupees(drawerPricing.subtotal)}</span>
              </div>
              {(drawerPricing.discount_amount > 0 || drawerPricing.coupon_discount > 0) && (
                <div className="flex justify-between text-lime-bright">
                  <span>
                    Discount
                    {drawerOrder.coupon_code_snapshot
                      ? ` (${drawerOrder.coupon_code_snapshot})`
                      : ""}
                  </span>
                  <span className="font-mono">
                    -{formatRupees(drawerPricing.discount_amount ?? drawerPricing.coupon_discount)}
                  </span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-neutral-400">Shipping</span>
                <span className="font-mono">
                  {Number(drawerPricing.shipping_fee) === 0
                    ? "Free"
                    : formatRupees(drawerPricing.shipping_fee)}
                </span>
              </div>
              <div className="flex justify-between border-t border-card-border/70 pt-2 font-extrabold text-sm">
                <span>Total</span>
                <span className="font-mono">{formatRupees(resolveOrderTotal(drawerOrder))}</span>
              </div>
            </div>

            <div className="rounded-xl bg-obsidian border border-card-border p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono uppercase text-neutral-400">
                  Shipment Tracking
                </span>
                <button
                  type="button"
                  onClick={() => setAwbInput(generateAwbCode(carrierInput))}
                  className="text-[11px] font-mono text-lime-bright hover:underline"
                >
                  Auto-generate
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <select
                  value={carrierInput}
                  onChange={(e) => setCarrierInput(e.target.value)}
                  className="bg-surface-card text-xs px-3 py-2.5 rounded-xl border border-card-border"
                >
                  {COURIERS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={awbInput}
                  onChange={(e) => setAwbInput(e.target.value.toUpperCase())}
                  className="bg-surface-card font-mono text-xs px-3 py-2.5 rounded-xl border border-card-border uppercase"
                />
              </div>
              <button
                type="button"
                disabled={savingTracking}
                onClick={() => saveTracking(drawerOrder._id, carrierInput, awbInput)}
                className="w-full py-2.5 rounded-xl bg-lime hover:bg-lime-bright text-on-lime font-extrabold text-xs uppercase"
              >
                {savingTracking ? "Saving…" : "Save Tracking"}
              </button>
            </div>

            <div className="rounded-xl bg-obsidian border border-card-border p-4 text-xs space-y-1">
              <div className="font-mono uppercase text-neutral-400 mb-1">
                Shipping Address
              </div>
              <div className="font-semibold text-white">
                {drawerOrder.shipping_address?.full_name} ·{" "}
                {drawerOrder.shipping_address?.phone}
              </div>
              <div className="text-neutral-300">
                {drawerOrder.shipping_address?.address_line1},{" "}
                {drawerOrder.shipping_address?.city},{" "}
                {drawerOrder.shipping_address?.state} -{" "}
                {drawerOrder.shipping_address?.postal_code}
              </div>
            </div>
          </aside>
        </div>
      )}

      {cancelTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center px-4"
          onClick={() => setCancelTarget(null)}
        >
          <form
            onSubmit={handleConfirmCancel}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-surface-card border border-rose-500/40 p-6 space-y-4"
          >
            <div>
              <div className="text-[11px] font-mono text-rose-300">
                {cancelTarget.order_number}
              </div>
              <h3 className="text-lg font-extrabold mt-0.5">
                Accept &amp; Cancel Order
              </h3>
              <p className="text-xs text-neutral-300 mt-1">
                Stock will be restored immediately. Paid online orders move to Refund
                Queue for wallet credit.
              </p>
            </div>
            <input
              type="text"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Reason (optional)"
              className="w-full bg-obsidian text-xs px-3.5 py-2.5 rounded-xl border border-card-border"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="px-4 py-2 rounded-xl bg-surface-high text-xs font-bold"
              >
                Keep
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold"
              >
                Accept &amp; Cancel
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default OrdersAdmin;