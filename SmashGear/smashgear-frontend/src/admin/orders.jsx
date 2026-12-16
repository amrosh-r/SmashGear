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

const STATUS_OPTIONS = ["PLACED", "CONFIRMED", "SHIPPED", "DELIVERED", "CANCELLED"];

const Orders = () => {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setErr("");
    try {
      const { data } = await axiosClient.get("/orders");
      const list = data.orders || data?.data?.orders || data?.data || [];
      setOrders(Array.isArray(list) ? list : []);
    } catch (error) {
      setErr(error.response?.data?.message || "Failed to load orders.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  const handleStatusChange = async (orderId, nextStatus) => {
    setErr("");
    try {
      await axiosClient.patch(`/orders/${orderId}/status`, {
        order_status: nextStatus,
      });
      await loadOrders();
    } catch (error) {
      setErr(error.response?.data?.message || "Could not update order status.");
    }
  };

  return (
    <div className="p-5 sm:p-8 space-y-6">
      <div>
        <h1 className="text-3xl font-extrabold text-white tracking-tight">
          Orders &amp; Fulfillment
        </h1>
        <p className="text-sm text-neutral-400 mt-1">
          Manage customer orders, payment status, and dispatch fulfillment.
        </p>
      </div>

      {err && (
        <div className="p-3.5 rounded-xl bg-red-950/60 border border-red-500/40 text-red-200 text-xs">
          {err}
        </div>
      )}

      <div className="rounded-2xl bg-surface-card border border-card-border overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-card-border text-[11px] font-mono uppercase text-neutral-400">
              <th className="py-3.5 px-5">Order</th>
              <th className="py-3.5 px-5">Payment</th>
              <th className="py-3.5 px-5">Total</th>
              <th className="py-3.5 px-5">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-card-border/60 text-sm">
            {loading ? (
              <tr>
                <td colSpan={4} className="py-10 text-center font-mono text-xs text-neutral-400">
                  LOADING ORDERS...
                </td>
              </tr>
            ) : orders.length === 0 ? (
              <tr>
                <td colSpan={4} className="py-10 text-center text-neutral-400 text-xs">
                  No orders found.
                </td>
              </tr>
            ) : (
              orders.map((ord) => (
                <tr key={ord._id} className="hover:bg-surface-container/60">
                  <td className="py-3.5 px-5 font-mono text-xs font-bold text-lime-bright">
                    {ord.order_number || ord._id}
                  </td>
                  <td className="py-3.5 px-5 font-mono text-xs text-neutral-300">
                    {ord.payment_method || "COD"} · {ord.payment_status}
                  </td>
                  <td className="py-3.5 px-5 font-mono text-xs font-bold text-white">
                    {formatRupees(resolveOrderTotal(ord))}
                  </td>
                  <td className="py-3.5 px-5">
                    <select
                      value={ord.order_status}
                      onChange={(e) => handleStatusChange(ord._id, e.target.value)}
                      className="bg-obsidian text-white font-mono text-xs px-3 py-1.5 rounded-lg border border-card-border"
                    >
                      {STATUS_OPTIONS.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default Orders;