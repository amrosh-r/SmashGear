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
  { value: "-created_at", label: "Newest First" },
  { value: "created_at", label: "Oldest First" },
  { value: "-total_amount", label: "Amount: High → Low" },
  { value: "total_amount", label: "Amount: Low → High" },
];

const ORDER_STATUS_OPTIONS = [
  "PLACED",
  "CONFIRMED",
  "SHIPPED",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "RETURNED",
  "CANCELLED",
];

const buildPageNumbers = (currentPage, totalPages) => {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const pages = new Set([
    1,
    totalPages,
    currentPage - 1,
    currentPage,
    currentPage + 1,
  ]);
  return Array.from(pages)
    .filter((p) => p >= 1 && p <= totalPages)
    .sort((a, b) => a - b);
};

const OrdersAdmin = () => {
  const [orders, setOrders] = useState([]);
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [sortBy, setSortBy] = useState("-created_at");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalOrders, setTotalOrders] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyOrderId, setBusyOrderId] = useState("");
  const [downloadingId, setDownloadingId] = useState("");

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

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = { page, limit: PAGE_SIZE, sort: sortBy };
      if (debouncedSearch) params.search = debouncedSearch;
      if (statusFilter) params.status = statusFilter;

      const { data } = await axiosClient.get("/orders", { params });
      const root = data?.data || data || {};
      const list = Array.isArray(root.orders)
        ? root.orders
        : Array.isArray(root)
        ? root
        : [];
      const respTotal = Number(root.total ?? list.length ?? 0);
      const respPages = Math.max(1, Number(root.pages ?? 1) || 1);
      const respPage = Math.min(
        respPages,
        Math.max(1, Number(root.page ?? page) || 1)
      );

      setOrders(list);
      setTotalOrders(respTotal);
      setTotalPages(respPages);
      setPage(respPage);
    } catch (err) {
      setError(err.response?.data?.message || "Failed to load orders.");
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, statusFilter, sortBy, page]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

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
      setNotice(`Return request ${action.toLowerCase()}d.`);
      await loadOrders();
    } catch (err) {
      setError(err.response?.data?.message || "Failed to review return.");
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

  const resetFilters = () => {
    setSearchInput("");
    setDebouncedSearch("");
    setStatusFilter("");
    setSortBy("-created_at");
    setPage(1);
  };

  const hasActiveFilters = Boolean(
    debouncedSearch || statusFilter || sortBy !== "-created_at"
  );
  const rangeStart = totalOrders === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(totalOrders, page * PAGE_SIZE);
  const pageButtons = buildPageNumbers(page, totalPages);

  return (
    <div className="space-y-6 text-white">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-widest text-lime-bright">
            Fulfillment Console
          </p>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight mt-0.5">
            Orders ({totalOrders})
          </h1>
        </div>
        {totalOrders > 0 && (
          <div className="text-xs font-mono text-neutral-400">
            Page <span className="text-white font-bold">{page}</span> of{" "}
            <span className="text-white font-bold">{totalPages}</span>
          </div>
        )}
      </div>

      {/* Search, Sort & Status Filter Chips */}
      <div className="p-4 rounded-2xl bg-surface-card border border-card-border space-y-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[220px]">
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search order ID, customer name, phone, or gear..."
              className="w-full bg-obsidian text-white text-xs sm:text-sm pl-4 pr-16 py-2.5 rounded-full border border-card-border focus:outline-none focus:border-lime"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput("");
                  setDebouncedSearch("");
                  setPage(1);
                }}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-mono text-neutral-400 hover:text-white"
              >
                Clear
              </button>
            )}
          </div>

          <select
            aria-label="Sort orders"
            value={sortBy}
            onChange={(e) => {
              setSortBy(e.target.value);
              setPage(1);
            }}
            className="bg-obsidian text-white font-mono text-xs px-4 py-2.5 rounded-full border border-card-border focus:outline-none focus:border-lime shrink-0"
          >
            {SORT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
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
                onClick={() => {
                  setStatusFilter(chip.key);
                  setPage(1);
                }}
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
          LOADING ORDERS...
        </div>
      ) : orders.length === 0 ? (
        <div className="p-10 rounded-2xl bg-surface-card border border-card-border text-center text-neutral-400 text-sm">
          {hasActiveFilters
            ? "No orders match the active search, sort, or status filter."
            : "No orders found."}
        </div>
      ) : (
        <>
          <div className="space-y-4">
            {orders.map((order) => {
              const status = String(
                order.order_status || "PLACED"
              ).toUpperCase();
              const paymentMethod = String(
                order.payment_method || "COD"
              ).toUpperCase();
              const paymentStatus = String(
                order.payment_status || "PENDING"
              ).toUpperCase();
              const addr = order.shipping_address || {};
              const customer = order.user_id || {};
              const items = Array.isArray(order.items) ? order.items : [];
              const isBusy = busyOrderId === order._id;
              const isDownloading = downloadingId === order._id;
              const returnStatus = order.return_request?.status || "NONE";
              const isTerminal =
                status === "CANCELLED" || status === "RETURNED";

              return (
                <div
                  key={order._id}
                  className="p-5 rounded-2xl bg-surface-card border border-card-border space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-card-border/70">
                    <div>
                      <div className="text-xs font-mono font-bold text-lime-bright">
                        {order.order_number || order._id}
                      </div>
                      <div className="text-sm font-semibold text-white mt-0.5">
                        {addr.full_name || customer.full_name || "Customer"}{" "}
                        <span className="font-mono text-xs text-neutral-400">
                          · {addr.phone || customer.phone || "—"}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-neutral-400 mt-0.5">
                        {paymentMethod} ({paymentStatus}) ·{" "}
                        {order.created_at
                          ? new Date(order.created_at).toLocaleString("en-IN")
                          : ""}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isDownloading}
                        onClick={() => handleDownloadInvoice(order)}
                        className="px-3 py-1.5 rounded-full bg-surface-high hover:bg-neutral-700 border border-card-border text-xs font-bold uppercase tracking-wider text-lime-bright disabled:opacity-50"
                      >
                        {isDownloading ? "PDF..." : "PDF Invoice"}
                      </button>

                      <select
                        value={status}
                        disabled={isBusy || isTerminal}
                        onChange={(e) =>
                          handleStatusChange(order._id, e.target.value)
                        }
                        className="bg-obsidian text-white font-mono text-xs px-3 py-1.5 rounded-full border border-card-border disabled:opacity-50"
                      >
                        {ORDER_STATUS_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>

                      <span className="font-mono text-sm font-extrabold text-white pl-1">
                        {formatRupees(resolveOrderTotal(order))}
                      </span>
                    </div>
                  </div>

                  {items.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {items.map((item, idx) => (
                        <div
                          key={item._id || idx}
                          className="px-3 py-1.5 rounded-xl bg-obsidian border border-card-border/60 text-xs text-neutral-200"
                        >
                          <span className="font-semibold">{item.name}</span>{" "}
                          <span className="font-mono text-neutral-400">
                            × {item.quantity}
                          </span>
                          {item.shoe_size && (
                            <span className="ml-1.5 font-mono text-[11px] text-lime-bright">
                              [{item.shoe_size}]
                            </span>
                          )}
                          {item.string_tension_lbs && (
                            <span className="ml-1.5 font-mono text-[11px] text-lime-bright">
                              [{item.string_tension_lbs} lbs]
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {returnStatus === "REQUESTED" && (
                    <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-500/30 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="text-amber-200">
                        <span className="font-mono font-bold uppercase">
                          Return Requested:
                        </span>{" "}
                        {order.return_request?.reason || "No reason given"}
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            handleReturnReview(order._id, "APPROVE")
                          }
                          className="px-3 py-1 rounded-full bg-lime text-on-lime font-bold uppercase text-[11px] disabled:opacity-50"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            handleReturnReview(order._id, "REJECT")
                          }
                          className="px-3 py-1 rounded-full bg-red-950/70 text-red-200 border border-red-500/40 font-bold uppercase text-[11px] disabled:opacity-50"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  )}

                  {returnStatus === "APPROVED" && (
                    <div className="p-3 rounded-xl bg-lime/10 border border-lime/30 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-mono text-lime-bright">
                        Return approved — awaiting received item confirmation.
                      </span>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          handleReturnReview(order._id, "COMPLETE")
                        }
                        className="px-3 py-1 rounded-full bg-lime text-on-lime font-bold uppercase text-[11px] disabled:opacity-50"
                      >
                        Mark Returned
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Pagination Controls */}
          <div className="p-4 rounded-2xl bg-surface-card border border-card-border flex flex-wrap items-center justify-between gap-4 text-xs font-mono">
            <div className="text-neutral-400">
              Showing{" "}
              <span className="text-white font-bold">
                {rangeStart}–{rangeEnd}
              </span>{" "}
              of <span className="text-white font-bold">{totalOrders}</span>{" "}
              orders
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={page <= 1 || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3.5 py-1.5 rounded-full bg-obsidian border border-card-border text-neutral-200 hover:border-lime/60 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                ← Prev
              </button>

              {pageButtons.map((p, idx) => {
                const prevPage = pageButtons[idx - 1];
                const showGap = prevPage && p - prevPage > 1;
                return (
                  <React.Fragment key={p}>
                    {showGap && (
                      <span className="px-1.5 text-neutral-500">…</span>
                    )}
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => setPage(p)}
                      className={`w-8 h-8 rounded-full border font-bold transition-colors ${
                        p === page
                          ? "bg-lime text-on-lime border-lime"
                          : "bg-obsidian text-neutral-300 border-card-border hover:border-lime/60"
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
                className="px-3.5 py-1.5 rounded-full bg-obsidian border border-card-border text-neutral-200 hover:border-lime/60 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Next →
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default OrdersAdmin;