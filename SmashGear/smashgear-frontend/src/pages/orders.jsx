import React, { useState, useEffect, useCallback } from "react";
import { Link } from "react-router-dom";
import axiosClient from "../api/axiosClient";
import OrderReturnBox from "../components/OrderReturnBox";

const formatRupees = (val = 0) =>
  `₹${Number(val || 0).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;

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

const Orders = () => {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [cancellingId, setCancellingId] = useState("");

  const loadMyOrders = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await axiosClient.get("/orders/my");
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
  }, []);

  useEffect(() => {
    loadMyOrders();
  }, [loadMyOrders]);

  const handleCancelOrder = async (orderId) => {
    setError("");
    setNotice("");
    setCancellingId(orderId);
    try {
      await axiosClient.patch(`/orders/${orderId}/cancel`);
      setNotice("Order cancelled successfully.");
      await loadMyOrders();
    } catch (err) {
      setError(err.response?.data?.message || "Could not cancel order.");
    } finally {
      setCancellingId("");
    }
  };

  return (
    <div className="min-h-screen bg-obsidian text-white pt-24 pb-16">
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
              You haven&apos;t placed any orders yet.
            </p>
            <Link
              to="/shop"
              className="inline-block px-6 py-2.5 rounded-full bg-lime text-on-lime font-extrabold text-xs uppercase tracking-wider"
            >
              Browse Gear →
            </Link>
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
              const canCancel = status === "PLACED" || status === "CONFIRMED";

              const totalVal = resolveOrderTotal(order);
              const items = Array.isArray(order.items) ? order.items : [];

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

                    <div className="flex items-center gap-3">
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

                  {/* Return Request / Status Box */}
                  <OrderReturnBox order={order} onUpdated={loadMyOrders} />

                  {canCancel && (
                    <div className="flex justify-end pt-1">
                      <button
                        type="button"
                        disabled={cancellingId === order._id}
                        onClick={() => handleCancelOrder(order._id)}
                        className="px-4 py-1.5 rounded-full bg-red-950/60 hover:bg-red-900/70 border border-red-500/40 text-red-200 text-xs font-bold uppercase tracking-wider disabled:opacity-50"
                      >
                        {cancellingId === order._id
                          ? "Cancelling..."
                          : "Cancel Order"}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default Orders;