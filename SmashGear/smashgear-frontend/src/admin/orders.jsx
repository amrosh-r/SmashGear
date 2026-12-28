import React, { useState, useEffect, useCallback } from "react";
import axiosClient from "../api/axiosClient";

const PAGE_SIZE = 20;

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
  if (typeof order?.total_amount === "number") return order.total_amount;
  if (typeof order?.total_amount_paise === "number") {
    return order.total_amount_paise / 100;
  }
  return 0;
};

const STATUS_FILTERS = [
  { key: "", label: "All Statuses" },
  { key: "PLACED", label: "Placed" },
  { key: "CONFIRMED", label: "Confirmed" },
  { key: "SHIPPED", label: "Shipped" },
  { key: "OUT_FOR_DELIVERY", label: "Out for Delivery" },
  { key: "DELIVERED", label: "Delivered" },
  { key: "RETURNED", label: "Returned" },
  { key: "CANCELLED", label: "Cancelled" },
];

const SORT_OPTIONS = [
  { value: "-created_at", label: "Newest First" },
  { value: "created_at", label: "Oldest First" },
  { value: "-total_amount", label: "Amount: High → Low" },
  { value: "total_amount", label: "Amount: Low → High" },
];

const ALLOWED_NEXT_STATUSES = {
  PLACED: ["PLACED", "CONFIRMED", "CANCELLED"],
  CONFIRMED: ["CONFIRMED", "SHIPPED", "CANCELLED"],
  SHIPPED: ["SHIPPED", "OUT_FOR_DELIVERY"],
  OUT_FOR_DELIVERY: ["OUT_FOR_DELIVERY", "DELIVERED"],
  DELIVERED: ["DELIVERED", "RETURNED"],
  RETURNED: ["RETURNED"],
  CANCELLED: ["CANCELLED"],
};

const STATUS_BADGE_CLASSES = {
  DELIVERED: "bg-lime/15 border-lime/40 text-lime-bright",
  RETURNED: "bg-amber-500/15 border-amber-400/35 text-amber-200",
  CANCELLED: "bg-red-950/75 border-red-500/40 text-red-200",
  SHIPPED: "bg-sky-500/15 border-sky-400/35 text-sky-200",
  OUT_FOR_DELIVERY: "bg-indigo-500/15 border-indigo-400/35 text-indigo-200",
  CONFIRMED: "bg-emerald-500/15 border-emerald-400/35 text-emerald-200",
  PLACED: "bg-surface-high border-card-border text-neutral-200",
};

const buildPageNumbers = (currentPage, totalPages) => {
  if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1);
  const pages = new Set([1, totalPages, currentPage - 1, currentPage, currentPage + 1]);
  return Array.from(pages)
    .filter((p) => p >= 1 && p <= totalPages)
    .sort((a, b) => a - b);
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
  const [busyOrderId, setBusyOrderId] = useState("");
  const [downloadingId, setDownloadingId] = useState("");

  const [trackingOrder, setTrackingOrder] = useState(null);
  const [carrierInput, setCarrierInput] = useState("");
  const [trackingNumberInput, setTrackingNumberInput] = useState("");
  const [savingTracking, setSavingTracking] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      const next = searchInput.trim();
      setDebouncedSearch((prev) => {
        if (prev !== next) setPage(1);
        return next;
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const loadOrders = useCallback(
    async (overrideSearch) => {
      setLoading(true);
      setError("");
      try {
        const searchTerm =
          typeof overrideSearch === "string"
            ? overrideSearch.trim()
            : debouncedSearch;

        const params = {
          page,
          limit: PAGE_SIZE,
          sort: sortBy,
          include_failed: includeFailedOnline ? "true" : "false",
        };
        if (searchTerm) params.search = searchTerm;
        if (statusFilter) params.status = statusFilter;

        const { data } = await axiosClient.get("/orders", { params });
        const root = data?.data || data || {};
        const rawList = Array.isArray(root.orders) ? root.orders : [];
        const list = includeFailedOnline
          ? rawList
          : rawList.filter((ord) => {
              const pm = String(ord.payment_method || "COD").toUpperCase();
              const ps = String(ord.payment_status || "PENDING").toUpperCase();
              return !(pm === "ONLINE" && ps === "FAILED");
            });

        const respTotal = Number(root.total ?? list.length ?? 0);
        const respPages = Math.max(1, Number(root.pages ?? 1) || 1);
        setOrders(list);
        setTotalOrders(respTotal);
        setTotalPages(respPages);
        setPage((prev) =>
          Math.min(respPages, Math.max(1, Number(root.page ?? prev) || 1))
        );
      } catch (err) {
        setError(err.response?.data?.message || "Failed to load orders.");
      } finally {
        setLoading(false);
      }
    },
    [debouncedSearch, statusFilter, includeFailedOnline, sortBy, page]
  );

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    const next = searchInput.trim();
    setPage(1);
    setDebouncedSearch(next);
    loadOrders(next);
  };

  const openTrackingModal = (order) => {
    setTrackingOrder(order);
    setCarrierInput(order?.tracking?.carrier || "Delhivery");
    setTrackingNumberInput(order?.tracking?.tracking_number || "");
    setError("");
  };

  const handleSaveTracking = async (e) => {
    e.preventDefault();
    if (!trackingOrder?._id) return;

    const cleanTracking = trackingNumberInput.trim().toUpperCase();
    if (!cleanTracking) {
      setError("Tracking number is required.");
      return;
    }

    setSavingTracking(true);
    setError("");
    setNotice("");
    try {
      const { data } = await axiosClient.patch(
        `/orders/${trackingOrder._id}/tracking`,
        {
          carrier: carrierInput.trim(),
          tracking_number: cleanTracking,
        }
      );
      setNotice(data?.message || "Tracking details saved.");
      setTrackingOrder(null);
      await loadOrders();
    } catch (err) {
      setError(err.response?.data?.message || "Failed to save tracking.");
    } finally {
      setSavingTracking(false);
    }
  };

  const handleStatusChange = async (orderId, nextStatus) => {
    setError("");
    setNotice("");
    setBusyOrderId(orderId);
    try {
      await axiosClient.patch(`/orders/${orderId}/status`, {
        order_status: nextStatus,
      });
      setNotice(`Order status updated to ${nextStatus}.`);
      await loadOrders();
    } catch (err) {
      setError(err.response?.data?.message || "Failed to update order status.");
    } finally {
      setBusyOrderId("");
    }
  };

  const handleReturnReview = async (orderId, action) => {
    setError("");
    setNotice("");
    setBusyOrderId(orderId);
    try {
      await axiosClient.patch(`/orders/${orderId}/return-review`, { action });
      setNotice(`Return/replacement ${action.toLowerCase()}d.`);
      await loadOrders();
    } catch (err) {
      setError(err.response?.data?.message || "Failed to review request.");
    } finally {
      setBusyOrderId("");
    }
  };

  const handleRefundToWallet = async (orderId) => {
    setError("");
    setNotice("");
    setBusyOrderId(orderId);
    try {
      const { data } = await axiosClient.patch(`/orders/${orderId}/refund-wallet`);
      setNotice(data?.message || "Refund credited to customer Court Wallet.");
      await loadOrders();
    } catch (err) {
      setError(
        err.response?.data?.message || "Failed to credit wallet refund."
      );
    } finally {
      setBusyOrderId("");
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
        data instanceof Blob ? data : new Blob([data], { type: "application/pdf" });
      const url = URL.createObjectURL(pdfBlob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `SmashGear-Invoice-${order.order_number || orderId}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(
        await parseBlobErrorMessage(err, "Failed to download PDF invoice.")
      );
    } finally {
      setDownloadingId("");
    }
  };

  const hasActiveFilters = Boolean(
    debouncedSearch ||
      statusFilter ||
      includeFailedOnline ||
      sortBy !== "-created_at"
  );
  const rangeStart = totalOrders === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(totalOrders, page * PAGE_SIZE);
  const pageButtons = buildPageNumbers(page, totalPages);

  return (
    <div className="max-w-[1280px] mx-auto space-y-6 text-white pb-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-lime-bright">
            Fulfillment &amp; Orders
          </p>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight mt-0.5">
            Order Management ({totalOrders})
          </h1>
        </div>

        <form
          onSubmit={handleSearchSubmit}
          className="flex items-center gap-2.5 w-full sm:w-auto"
        >
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search orders, customer, phone..."
            className="w-full sm:w-72 bg-surface-card text-white text-xs sm:text-sm px-4 py-2.5 rounded-xl border border-card-border focus:outline-none focus:border-lime"
          />
          <button
            type="submit"
            className="px-5 py-2.5 rounded-xl bg-lime hover:bg-lime-bright text-on-lime font-extrabold text-xs uppercase tracking-wider shrink-0"
          >
            Search
          </button>
        </form>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="bg-surface-card text-neutral-200 text-xs font-medium px-3.5 py-2 rounded-xl border border-card-border focus:outline-none focus:border-lime"
          >
            {STATUS_FILTERS.map((chip) => (
              <option key={chip.key || "ALL"} value={chip.key}>
                {chip.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Sort orders"
            value={sortBy}
            onChange={(e) => {
              setSortBy(e.target.value);
              setPage(1);
            }}
            className="bg-surface-card text-neutral-200 text-xs font-medium px-3.5 py-2 rounded-xl border border-card-border focus:outline-none focus:border-lime"
          >
            {SORT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-surface-card border border-card-border text-xs text-neutral-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeFailedOnline}
              onChange={(e) => {
                setIncludeFailedOnline(e.target.checked);
                setPage(1);
              }}
              className="accent-[#95E116]"
            />
            <span>Failed Online</span>
          </label>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearchInput("");
                setDebouncedSearch("");
                setStatusFilter("");
                setIncludeFailedOnline(false);
                setSortBy("-created_at");
                setPage(1);
              }}
              className="px-3 py-2 rounded-xl bg-surface-card border border-card-border text-xs text-neutral-300 hover:text-lime-bright"
            >
              Reset
            </button>
          )}
        </div>

        {totalOrders > 0 && (
          <div className="text-xs font-mono text-neutral-400">
            Showing {rangeStart}–{rangeEnd} of {totalOrders}
          </div>
        )}
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-950/60 border border-red-500/40 text-red-200 text-xs flex items-center justify-between gap-3">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError("")}
            className="text-red-300 hover:text-white font-mono"
          >
            ✕
          </button>
        </div>
      )}
      {notice && (
        <div className="p-3.5 rounded-xl bg-lime/10 border border-lime/40 text-lime-bright text-xs flex items-center justify-between gap-3">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice("")}
            className="text-lime-bright hover:text-white font-mono"
          >
            ✕
          </button>
        </div>
      )}

      <div className="rounded-2xl bg-surface-card border border-card-border overflow-hidden">
        <div className="hidden lg:grid grid-cols-[1.6fr_1.1fr_0.8fr_0.75fr_0.95fr_1.5fr] gap-4 px-6 py-3.5 border-b border-card-border text-[11px] font-mono uppercase tracking-wider text-neutral-400">
          <div>Order &amp; Items</div>
          <div>Customer</div>
          <div>Payment</div>
          <div>Total</div>
          <div>Status</div>
          <div className="text-right">Actions</div>
        </div>

        {loading ? (
          <div className="py-16 text-center font-mono text-xs text-neutral-400">
            LOADING ORDERS...
          </div>
        ) : orders.length === 0 ? (
          <div className="py-14 text-center text-neutral-400 text-sm">
            No orders found.
          </div>
        ) : (
          <div className="divide-y divide-card-border/70">
            {orders.map((order) => {
              const status = String(
                order.order_status || "PLACED"
              ).toUpperCase();
              const allowedOptions = ALLOWED_NEXT_STATUSES[status] || [status];
              const paymentMethod = String(
                order.payment_method || "COD"
              ).toUpperCase();
              const paymentStatus = String(
                order.payment_status || "PENDING"
              ).toUpperCase();
              const isPaymentFailed =
                paymentMethod === "ONLINE" && paymentStatus === "FAILED";
              const returnReq = order.return_request || {};
              const returnStatus = returnReq.status || "NONE";
              const requestType = String(returnReq.type || "RETURN").toUpperCase();
              const isReplacementReturn =
                status === "RETURNED" && requestType === "REPLACEMENT";

              const canRefundWallet =
                paymentMethod === "ONLINE" &&
                ["CANCELLED", "RETURNED"].includes(status) &&
                !isReplacementReturn &&
                ["PAID", "REFUND_PENDING"].includes(paymentStatus) &&
                !order.wallet_refunded;

              const addr = order.shipping_address || {};
              const customer = order.user_id || {};
              const items = Array.isArray(order.items) ? order.items : [];
              const firstItem = items[0];
              const thumb = firstItem?.image || "";
              const isBusy = busyOrderId === order._id;
              const isDownloading = downloadingId === order._id;
              const isTerminal = status === "CANCELLED" || status === "RETURNED";
              const badgeClass =
                STATUS_BADGE_CLASSES[status] ||
                "bg-surface-high border-card-border text-neutral-200";
              const trackingNo = order?.tracking?.tracking_number || "";
              const carrierName = order?.tracking?.carrier || "";

              return (
                <div
                  key={order._id}
                  className="px-5 lg:px-6 py-4 space-y-3 hover:bg-obsidian/45 transition-colors"
                >
                  <div className="grid grid-cols-1 lg:grid-cols-[1.6fr_1.1fr_0.8fr_0.75fr_0.95fr_1.5fr] gap-3 lg:gap-4 items-center">
                    <div className="flex items-center gap-3.5 min-w-0">
                      {thumb ? (
                        <img
                          src={thumb}
                          alt={firstItem?.name || "Order item"}
                          className="w-12 h-12 rounded-xl object-cover bg-obsidian border border-card-border shrink-0"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-xl bg-obsidian border border-card-border flex items-center justify-center text-[10px] font-mono text-neutral-500 shrink-0">
                          SG
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="font-mono text-xs font-bold text-white truncate">
                          {order.order_number || order._id}
                        </div>
                        <div className="text-xs text-neutral-400 truncate mt-0.5">
                          {items.length > 0
                            ? `${firstItem.name} × ${firstItem.quantity}${
                                items.length > 1
                                  ? ` +${items.length - 1} more`
                                  : ""
                              }`
                            : "No items"}
                        </div>
                        {trackingNo && (
                          <div className="font-mono text-[10px] text-lime-bright/90 truncate mt-0.5">
                            {carrierName ? `${carrierName}: ` : ""}
                            {trackingNo}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="text-xs min-w-0">
                      <div className="font-semibold text-white truncate">
                        {addr.full_name || customer.full_name || "Customer"}
                      </div>
                      <div className="font-mono text-[11px] text-neutral-400 truncate">
                        {addr.phone || customer.phone || "—"}
                      </div>
                    </div>

                    <div className="text-xs">
                      <div className="font-mono text-neutral-200">
                        {paymentMethod}
                      </div>
                      <div className="font-mono text-[11px] text-neutral-400">
                        {paymentStatus}
                      </div>
                    </div>

                    <div className="font-mono text-sm font-extrabold text-white">
                      {formatRupees(resolveOrderTotal(order))}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <select
                        aria-label="Order status"
                        value={status}
                        disabled={isBusy || isTerminal || isPaymentFailed}
                        onChange={(e) =>
                          handleStatusChange(order._id, e.target.value)
                        }
                        className={`px-3 py-1 rounded-full border font-mono text-[11px] font-bold focus:outline-none disabled:opacity-70 ${badgeClass}`}
                      >
                        {allowedOptions.map((opt) => (
                          <option
                            key={opt}
                            value={opt}
                            className="bg-obsidian text-white"
                          >
                            {opt}
                          </option>
                        ))}
                      </select>
                      {order.wallet_refunded && (
                        <span className="px-2 py-0.5 rounded-full bg-lime/10 border border-lime/30 text-lime-bright font-mono text-[10px]">
                          Refunded
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center lg:justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => openTrackingModal(order)}
                        className="px-3 py-1.5 rounded-lg bg-obsidian hover:bg-surface-high border border-card-border text-xs font-semibold text-lime-bright"
                      >
                        {trackingNo ? "Edit Tracking" : "Tracking"}
                      </button>
                      {canRefundWallet && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleRefundToWallet(order._id)}
                          className="px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-amber-200 text-[11px] font-semibold disabled:opacity-50"
                        >
                          Refund Wallet
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isDownloading}
                        onClick={() => handleDownloadInvoice(order)}
                        className="px-3.5 py-1.5 rounded-lg bg-obsidian hover:bg-surface-high border border-card-border text-xs font-semibold text-neutral-200 disabled:opacity-50"
                      >
                        {isDownloading ? "PDF..." : "Invoice"}
                      </button>
                    </div>
                  </div>

                  {!isPaymentFailed && returnStatus === "REQUESTED" && (
                    <div className="px-4 py-2.5 rounded-xl bg-amber-500/10 border border-amber-400/30 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="text-amber-200">
                        <span className="font-mono font-bold uppercase">
                          {requestType} Requested:
                        </span>{" "}
                        {returnReq.reason || "No reason given"}
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleReturnReview(order._id, "APPROVE")}
                          className="px-3 py-1 rounded-lg bg-lime text-on-lime font-bold text-[11px]"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleReturnReview(order._id, "REJECT")}
                          className="px-3 py-1 rounded-lg bg-red-950/75 text-red-200 border border-red-500/40 font-semibold text-[11px]"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  )}

                  {!isPaymentFailed && returnStatus === "APPROVED" && (
                    <div className="px-4 py-2.5 rounded-xl bg-lime/10 border border-lime/30 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-mono text-lime-bright">
                        {requestType} approved — confirm receipt to complete.
                      </span>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleReturnReview(order._id, "COMPLETE")}
                        className="px-3 py-1 rounded-lg bg-lime text-on-lime font-bold text-[11px]"
                      >
                        {requestType === "REPLACEMENT"
                          ? "Complete Replacement"
                          : "Mark Returned"}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {totalOrders > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-4 text-xs font-mono text-neutral-400">
          <div>
            Page <span className="text-white font-bold">{page}</span> of{" "}
            <span className="text-white font-bold">{totalPages}</span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={page <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3.5 py-1.5 rounded-xl bg-surface-card border border-card-border text-neutral-200 disabled:opacity-40"
            >
              ← Prev
            </button>
            {pageButtons.map((p) => {
              const prevPage = pageButtons[pageButtons.indexOf(p) - 1];
              const showGap = prevPage && p - prevPage > 1;
              return (
                <React.Fragment key={p}>
                  {showGap && <span className="px-1.5 text-neutral-500">…</span>}
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => setPage(p)}
                    className={`w-8 h-8 rounded-xl border font-bold ${
                      p === page
                        ? "bg-lime text-on-lime border-lime"
                        : "bg-surface-card text-neutral-300 border-card-border"
                    }`}
                  >
                    {p}
                  </button>
                </React.Fragment>
              );
            })}
            <button
              type="button"
              disabled={page >= totalPages || loading}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-3.5 py-1.5 rounded-xl bg-surface-card border border-card-border text-neutral-200 disabled:opacity-40"
            >
              Next →
            </button>
          </div>
        </div>
      )}

      {trackingOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm px-4"
          onClick={() => !savingTracking && setTrackingOrder(null)}
        >
          <form
            onSubmit={handleSaveTracking}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-surface-card border border-card-border p-6 space-y-4"
          >
            <div>
              <p className="text-[10px] font-mono uppercase tracking-widest text-lime-bright">
                {trackingOrder.order_number || trackingOrder._id}
              </p>
              <h3 className="text-lg font-extrabold text-white mt-0.5">
                Shipment Tracking
              </h3>
            </div>

            <div>
              <label className="block text-[10px] font-mono uppercase tracking-wider text-neutral-400 mb-1">
                Courier Partner
              </label>
              <input
                type="text"
                value={carrierInput}
                onChange={(e) => setCarrierInput(e.target.value)}
                placeholder="e.g. Delhivery, BlueDart, India Post"
                className="w-full bg-obsidian text-white text-xs px-3.5 py-2.5 rounded-xl border border-card-border focus:outline-none focus:border-lime"
              />
            </div>

            <div>
              <label className="block text-[10px] font-mono uppercase tracking-wider text-neutral-400 mb-1">
                Tracking Number
              </label>
              <input
                type="text"
                required
                value={trackingNumberInput}
                onChange={(e) =>
                  setTrackingNumberInput(e.target.value.toUpperCase())
                }
                placeholder="e.g. SGTRK984721IN"
                className="w-full bg-obsidian text-white font-mono text-xs px-3.5 py-2.5 rounded-xl border border-card-border focus:outline-none focus:border-lime uppercase"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={savingTracking}
                onClick={() => setTrackingOrder(null)}
                className="px-4 py-2 rounded-xl bg-surface-high text-neutral-300 text-xs font-bold uppercase"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingTracking}
                className="px-5 py-2 rounded-xl bg-lime hover:bg-lime-bright text-on-lime font-extrabold text-xs uppercase disabled:opacity-50"
              >
                {savingTracking ? "Saving..." : "Save Tracking"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default OrdersAdmin;