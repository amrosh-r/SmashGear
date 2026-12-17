import React, { useState, useEffect, useCallback } from "react";
import axiosClient from "../api/axiosClient";

const formatRupees = (val = 0) =>
  `₹${Number(val || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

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

const STATUS_OPTIONS = [
  "PLACED",
  "CONFIRMED",
  "SHIPPED",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "RETURNED",
  "CANCELLED",
];

const PAYMENT_STATUS_OPTIONS = [
  "",
  "PENDING",
  "PAID",
  "FAILED",
  "REFUND_PENDING",
  "REFUNDED",
];

const Orders = () => {
  const [orders, setOrders] = useState([]);
  const [selectedOrder, setSelectedOrder] = useState(null);

  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [paymentFilter, setPaymentFilter] = useState("");
  const [sortBy, setSortBy] = useState("-created_at");
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);

  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setErr("");
    try {
      const { data } = await axiosClient.get("/orders", {
        params: {
          search: searchQuery || undefined,
          status: statusFilter || undefined,
          payment_status: paymentFilter || undefined,
          sort: sortBy,
          page,
          limit: 10,
        },
      });
      const list = data.orders || data?.data?.orders || data?.data || [];
      const arr = Array.isArray(list) ? list : [];
      setOrders(arr);
      setTotal(typeof data.total === "number" ? data.total : arr.length);
      setPages(typeof data.pages === "number" ? data.pages : 1);

      if (selectedOrder?._id) {
        const refreshed = arr.find((o) => o._id === selectedOrder._id);
        if (refreshed) setSelectedOrder(refreshed);
      }
    } catch (error) {
      setErr(error.response?.data?.message || "Failed to load orders.");
    } finally {
      setLoading(false);
    }
  }, [searchQuery, statusFilter, paymentFilter, sortBy, page, selectedOrder?._id]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  const handleStatusChange = async (orderId, nextStatus) => {
    setErr("");
    setMsg("");
    setBusyId(orderId);
    try {
      const { data } = await axiosClient.patch(`/orders/${orderId}/status`, {
        order_status: nextStatus,
      });
      setMsg(
        nextStatus === "RETURNED"
          ? "Order marked as RETURNED and stock restored."
          : `Order updated to ${nextStatus}.`
      );
      if (data?.order && selectedOrder?._id === orderId) {
        setSelectedOrder(data.order);
      }
      await loadOrders();
    } catch (error) {
      setErr(error.response?.data?.message || "Could not update order status.");
    } finally {
      setBusyId("");
    }
  };

  const handleReturnReview = async (orderId, action) => {
    setErr("");
    setMsg("");
    setBusyId(orderId);
    try {
      const { data } = await axiosClient.patch(
        `/orders/${orderId}/return-review`,
        { action }
      );
      if (action === "APPROVE") {
        setMsg("Return request approved. Mark as RETURNED once item is received.");
      } else if (action === "COMPLETE") {
        setMsg("Returned item received, marked as RETURNED, and stock restored.");
      } else {
        setMsg("Return request rejected.");
      }
      if (data?.order && selectedOrder?._id === orderId) {
        setSelectedOrder(data.order);
      }
      await loadOrders();
    } catch (error) {
      setErr(
        error.response?.data?.message || "Failed to review return request."
      );
    } finally {
      setBusyId("");
    }
  };

  return (
    <div className="p-5 sm:p-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold text-white tracking-tight">
            Orders &amp; Fulfillment ({total})
          </h1>
          <p className="text-sm text-neutral-400 mt-1">
            Manage customer orders, items, quantities, sizes, returns, and dispatch status.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            setSearchQuery(searchInput.trim());
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Order #, name, phone, item..."
            className="bg-surface-card text-white text-xs px-3.5 py-2 rounded-full border border-card-border focus:outline-none focus:border-lime"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded-full bg-lime text-on-lime text-xs font-extrabold uppercase"
          >
            Search
          </button>
          {(searchInput || searchQuery) && (
            <button
              type="button"
              onClick={() => {
                setSearchInput("");
                setSearchQuery("");
                setPage(1);
              }}
              className="px-3.5 py-2 rounded-full bg-surface-high text-neutral-300 hover:text-white text-xs font-bold uppercase"
            >
              Clear
            </button>
          )}
        </form>
      </div>

      {/* Filters & Sort */}
      <div className="flex flex-wrap items-center gap-2.5">
        <select
          value={statusFilter}
          onChange={(e) => {
            setPage(1);
            setStatusFilter(e.target.value);
          }}
          className="bg-surface-card text-white font-mono text-xs px-3.5 py-2 rounded-full border border-card-border"
        >
          <option value="">All Order Statuses</option>
          {STATUS_OPTIONS.map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>

        <select
          value={paymentFilter}
          onChange={(e) => {
            setPage(1);
            setPaymentFilter(e.target.value);
          }}
          className="bg-surface-card text-white font-mono text-xs px-3.5 py-2 rounded-full border border-card-border"
        >
          <option value="">All Payment Statuses</option>
          {PAYMENT_STATUS_OPTIONS.filter(Boolean).map((ps) => (
            <option key={ps} value={ps}>
              {ps}
            </option>
          ))}
        </select>

        <select
          value={sortBy}
          onChange={(e) => {
            setPage(1);
            setSortBy(e.target.value);
          }}
          className="bg-surface-card text-white font-mono text-xs px-3.5 py-2 rounded-full border border-card-border"
        >
          <option value="-created_at">Newest First</option>
          <option value="created_at">Oldest First</option>
          <option value="-total_amount">Amount: High to Low</option>
          <option value="total_amount">Amount: Low to High</option>
        </select>
      </div>

      {err && (
        <div className="p-3.5 rounded-xl bg-red-950/60 border border-red-500/40 text-red-200 text-xs">
          {err}
        </div>
      )}
      {msg && (
        <div className="p-3.5 rounded-xl bg-lime/10 border border-lime/40 text-lime-bright text-xs">
          {msg}
        </div>
      )}

      <div className="rounded-2xl bg-surface-card border border-card-border overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-card-border text-[11px] font-mono uppercase text-neutral-400">
              <th className="py-3.5 px-5">Order</th>
              <th className="py-3.5 px-5">Customer</th>
              <th className="py-3.5 px-5">Items &amp; Qty</th>
              <th className="py-3.5 px-5">Payment</th>
              <th className="py-3.5 px-5">Total</th>
              <th className="py-3.5 px-5">Status</th>
              <th className="py-3.5 px-5 text-right">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-card-border/60 text-sm">
            {loading ? (
              <tr>
                <td
                  colSpan={7}
                  className="py-10 text-center font-mono text-xs text-neutral-400"
                >
                  LOADING ORDERS...
                </td>
              </tr>
            ) : orders.length === 0 ? (
              <tr>
                <td
                  colSpan={7}
                  className="py-10 text-center text-neutral-400 text-xs"
                >
                  No orders found.
                </td>
              </tr>
            ) : (
              orders.map((ord) => {
                const customerName =
                  ord.user_id?.full_name ||
                  ord.shipping_address?.full_name ||
                  "Customer";
                const customerContact =
                  ord.shipping_address?.phone || ord.user_id?.email || "";
                const items = Array.isArray(ord.items) ? ord.items : [];
                const totalQty = items.reduce(
                  (sum, it) => sum + Number(it.quantity || 1),
                  0
                );
                const retStatus = ord.return_request?.status;

                return (
                  <tr
                    key={ord._id}
                    className="hover:bg-surface-container/60 align-top"
                  >
                    <td className="py-3.5 px-5 font-mono text-xs">
                      <div className="font-bold text-lime-bright">
                        {ord.order_number || ord._id}
                      </div>
                      {ord.created_at && (
                        <div className="text-[10px] text-neutral-400 mt-0.5">
                          {new Date(ord.created_at).toLocaleDateString("en-IN")}
                        </div>
                      )}
                      {retStatus === "REQUESTED" && (
                        <span className="inline-block mt-1 px-2 py-0.5 rounded bg-amber-950/80 border border-amber-500/40 text-amber-200 text-[10px] font-bold">
                          RETURN REQUESTED
                        </span>
                      )}
                      {retStatus === "APPROVED" && (
                        <span className="inline-block mt-1 px-2 py-0.5 rounded bg-blue-950/80 border border-blue-500/40 text-blue-200 text-[10px] font-bold">
                          RETURN APPROVED
                        </span>
                      )}
                    </td>

                    <td className="py-3.5 px-5 text-xs">
                      <div className="font-bold text-white">{customerName}</div>
                      {customerContact && (
                        <div className="font-mono text-[11px] text-neutral-400 mt-0.5">
                          {customerContact}
                        </div>
                      )}
                      {ord.shipping_address?.city && (
                        <div className="text-[11px] text-neutral-400 mt-0.5">
                          {ord.shipping_address.city}
                          {ord.shipping_address.postal_code
                            ? ` - ${ord.shipping_address.postal_code}`
                            : ""}
                        </div>
                      )}
                    </td>

                    <td className="py-3.5 px-5 text-xs space-y-1.5 min-w-[220px]">
                      {items.length === 0 ? (
                        <span className="text-neutral-400">—</span>
                      ) : (
                        <>
                          {items.map((item, idx) => (
                            <div
                              key={idx}
                              className="flex flex-wrap items-center gap-1.5"
                            >
                              <span className="font-semibold text-white">
                                {item.name}
                              </span>
                              <span className="font-mono text-[11px] text-lime-bright font-bold">
                                ×{item.quantity || 1}
                              </span>
                              {item.shoe_size && (
                                <span className="px-1.5 py-0.5 rounded bg-lime/15 text-lime-bright font-mono text-[10px] font-bold">
                                  {item.shoe_size}
                                </span>
                              )}
                              {item.string_tension_lbs && (
                                <span className="px-1.5 py-0.5 rounded bg-obsidian text-neutral-300 font-mono text-[10px]">
                                  {item.string_tension_lbs} lbs
                                </span>
                              )}
                            </div>
                          ))}
                          <div className="text-[10px] font-mono text-neutral-400">
                            Total Qty: {totalQty}
                          </div>
                        </>
                      )}
                    </td>

                    <td className="py-3.5 px-5 font-mono text-xs text-neutral-300 whitespace-nowrap">
                      {ord.payment_method || "COD"} · {ord.payment_status}
                    </td>

                    <td className="py-3.5 px-5 font-mono text-xs font-bold text-white whitespace-nowrap">
                      {formatRupees(resolveOrderTotal(ord))}
                    </td>

                    <td className="py-3.5 px-5 whitespace-nowrap">
                      <select
                        disabled={busyId === ord._id}
                        value={ord.order_status}
                        onChange={(e) =>
                          handleStatusChange(ord._id, e.target.value)
                        }
                        className="bg-obsidian text-white font-mono text-xs px-3 py-1.5 rounded-lg border border-card-border disabled:opacity-50"
                      >
                        {STATUS_OPTIONS.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </td>

                    <td className="py-3.5 px-5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setSelectedOrder(ord)}
                        className="px-3 py-1.5 rounded-full bg-surface-high hover:bg-neutral-700 text-white text-xs font-bold"
                      >
                        View
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      <div className="flex items-center justify-between text-xs text-neutral-400">
        <span>
          Page <strong className="text-white">{page}</strong> of{" "}
          <strong className="text-white">{pages}</strong>
        </span>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="px-4 py-1.5 rounded-full bg-surface-card border border-card-border disabled:opacity-40 text-white font-bold"
          >
            Prev
          </button>
          <button
            type="button"
            disabled={page >= pages}
            onClick={() => setPage((p) => Math.min(pages, p + 1))}
            className="px-4 py-1.5 rounded-full bg-surface-card border border-card-border disabled:opacity-40 text-white font-bold"
          >
            Next
          </button>
        </div>
      </div>

      {/* Order Details Modal */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-2xl bg-surface-card border border-card-border p-6 space-y-5 text-white my-auto">
            <div className="flex items-center justify-between border-b border-card-border pb-3">
              <div>
                <div className="font-mono text-sm font-extrabold text-lime-bright">
                  #{selectedOrder.order_number || selectedOrder._id}
                </div>
                <div className="text-xs text-neutral-400 font-mono">
                  {selectedOrder.created_at
                    ? new Date(selectedOrder.created_at).toLocaleString("en-IN")
                    : ""}{" "}
                  · {selectedOrder.order_status}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="px-3 py-1 rounded-full bg-surface-high text-xs font-bold"
              >
                Close ✕
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="p-3.5 rounded-xl bg-obsidian border border-card-border space-y-1">
                <div className="text-[10px] font-mono uppercase text-neutral-400">
                  Customer
                </div>
                <div className="font-bold text-sm">
                  {selectedOrder.user_id?.full_name ||
                    selectedOrder.shipping_address?.full_name}
                </div>
                {selectedOrder.user_id?.email && (
                  <div className="text-neutral-300">
                    {selectedOrder.user_id.email}
                  </div>
                )}
                <div className="font-mono text-neutral-300">
                  {selectedOrder.shipping_address?.phone ||
                    selectedOrder.user_id?.phone}
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-obsidian border border-card-border space-y-1">
                <div className="text-[10px] font-mono uppercase text-neutral-400">
                  Shipping Address
                </div>
                <div>{selectedOrder.shipping_address?.address_line1}</div>
                {selectedOrder.shipping_address?.address_line2 && (
                  <div>{selectedOrder.shipping_address.address_line2}</div>
                )}
                <div className="text-neutral-300">
                  {selectedOrder.shipping_address?.city},{" "}
                  {selectedOrder.shipping_address?.state} -{" "}
                  <span className="font-mono">
                    {selectedOrder.shipping_address?.postal_code}
                  </span>
                </div>
              </div>
            </div>

            {/* Items */}
            <div className="space-y-2 text-xs">
              <div className="text-[10px] font-mono uppercase text-neutral-400">
                Items
              </div>
              <div className="divide-y divide-card-border rounded-xl bg-obsidian border border-card-border">
                {(selectedOrder.items || []).map((it, idx) => (
                  <div
                    key={idx}
                    className="p-3 flex items-center justify-between gap-2"
                  >
                    <div>
                      <div className="font-bold text-white">{it.name}</div>
                      <div className="font-mono text-[11px] text-neutral-400 flex flex-wrap gap-2 mt-0.5">
                        <span>{it.brand}</span>
                        <span>Qty: {it.quantity}</span>
                        {it.shoe_size && (
                          <span className="text-lime-bright font-bold">
                            Size: {it.shoe_size}
                          </span>
                        )}
                        {it.string_tension_lbs && (
                          <span>Tension: {it.string_tension_lbs} lbs</span>
                        )}
                      </div>
                    </div>
                    <div className="font-mono font-bold">
                      {formatRupees(it.line_total)}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Pricing Summary */}
            {selectedOrder.pricing && (
              <div className="p-3.5 rounded-xl bg-obsidian border border-card-border text-xs font-mono space-y-1">
                <div className="flex justify-between text-neutral-300">
                  <span>Subtotal</span>
                  <span>{formatRupees(selectedOrder.pricing.subtotal)}</span>
                </div>
                {Number(selectedOrder.pricing.coupon_discount || 0) > 0 && (
                  <div className="flex justify-between text-lime-bright">
                    <span>
                      Coupon ({selectedOrder.coupon_code_snapshot || "APPLIED"})
                    </span>
                    <span>
                      -{formatRupees(selectedOrder.pricing.coupon_discount)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-neutral-300">
                  <span>Shipping</span>
                  <span>
                    {formatRupees(selectedOrder.pricing.shipping_fee)}
                  </span>
                </div>
                <div className="flex justify-between text-white font-extrabold text-sm pt-1.5 border-t border-card-border">
                  <span>Total</span>
                  <span>
                    {formatRupees(resolveOrderTotal(selectedOrder))}
                  </span>
                </div>
              </div>
            )}

            {/* Return Request Review */}
            {selectedOrder.return_request?.status &&
              selectedOrder.return_request.status !== "NONE" && (
                <div className="p-3.5 rounded-xl bg-amber-950/40 border border-amber-500/40 text-xs space-y-2">
                  <div className="font-mono uppercase text-[10px] text-amber-300 font-bold">
                    Return Request · {selectedOrder.return_request.status}
                  </div>
                  <div className="text-neutral-200">
                    Reason: {selectedOrder.return_request.reason || "—"}
                  </div>

                  {selectedOrder.return_request.status === "REQUESTED" && (
                    <div className="flex gap-2 pt-1">
                      <button
                        type="button"
                        disabled={busyId === selectedOrder._id}
                        onClick={() =>
                          handleReturnReview(selectedOrder._id, "APPROVE")
                        }
                        className="px-4 py-1.5 rounded-full bg-lime text-on-lime font-extrabold text-xs uppercase"
                      >
                        Approve Return
                      </button>
                      <button
                        type="button"
                        disabled={busyId === selectedOrder._id}
                        onClick={() =>
                          handleReturnReview(selectedOrder._id, "REJECT")
                        }
                        className="px-4 py-1.5 rounded-full bg-red-900 text-red-100 font-bold text-xs uppercase"
                      >
                        Reject
                      </button>
                    </div>
                  )}

                  {selectedOrder.return_request.status === "APPROVED" && (
                    <div className="pt-1">
                      <button
                        type="button"
                        disabled={busyId === selectedOrder._id}
                        onClick={() =>
                          handleReturnReview(selectedOrder._id, "COMPLETE")
                        }
                        className="px-4 py-1.5 rounded-full bg-lime text-on-lime font-extrabold text-xs uppercase"
                      >
                        Mark Returned &amp; Restock
                      </button>
                    </div>
                  )}
                </div>
              )}

            {/* Status History */}
            {Array.isArray(selectedOrder.status_history) &&
              selectedOrder.status_history.length > 0 && (
                <div className="space-y-1.5 text-xs">
                  <div className="text-[10px] font-mono uppercase text-neutral-400">
                    Status History
                  </div>
                  <div className="space-y-1.5">
                    {selectedOrder.status_history.map((h, idx) => (
                      <div
                        key={idx}
                        className="px-3 py-2 rounded-xl bg-obsidian border border-card-border/70 flex items-center justify-between gap-2"
                      >
                        <div>
                          <span className="font-mono font-bold text-lime-bright">
                            {h.status}
                          </span>
                          {h.note && (
                            <span className="text-neutral-300 ml-2">
                              — {h.note}
                            </span>
                          )}
                        </div>
                        <span className="font-mono text-[10px] text-neutral-400">
                          {h.changed_at
                            ? new Date(h.changed_at).toLocaleString("en-IN")
                            : ""}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
          </div>
        </div>
      )}
    </div>
  );
};

export default Orders;