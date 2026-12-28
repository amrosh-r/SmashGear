import React, { useEffect, useState, useMemo } from "react";
import { Link } from "react-router-dom";
import axiosClient from "../api/axiosClient";

const formatRupees = (val = 0) =>
  `₹${Number(val || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const resolveTotal = (o) =>
  Number(o?.pricing?.total_amount ?? o?.total_amount ?? 0);

const toIstDayKey = (d) => {
  const dt = new Date(d || Date.now());
  if (Number.isNaN(dt.getTime())) return "";
  return dt.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
};

const isNetCollectedOrder = (o) => {
  const status = String(o?.order_status || "").toUpperCase();
  const payStatus = String(o?.payment_status || "").toUpperCase();
  if (["CANCELLED", "RETURNED"].includes(status)) return false;
  if (["FAILED", "REFUNDED"].includes(payStatus)) return false;
  if (o?.wallet_refunded) return false;
  return true;
};

const DashboardAdmin = () => {
  const [orders, setOrders] = useState([]);
  const [productsCount, setProductsCount] = useState(0);
  const [usersCount, setUsersCount] = useState(0);
  const [loading, setLoading] = useState(true);

  const loadStats = async () => {
    setLoading(true);
    try {
      const [ordersRes, productsRes, usersRes] = await Promise.allSettled([
        axiosClient.get("/orders", { params: { limit: 100, include_failed: "false" } }),
        axiosClient.get("/products", { params: { limit: 1 } }),
        axiosClient.get("/users", { params: { limit: 1 } }),
      ]);

      if (ordersRes.status === "fulfilled") {
        const root = ordersRes.value.data?.data || ordersRes.value.data || {};
        setOrders(Array.isArray(root.orders) ? root.orders : []);
      }
      if (productsRes.status === "fulfilled") {
        const root = productsRes.value.data?.data || productsRes.value.data || {};
        setProductsCount(Number(root.total ?? root.count ?? 0));
      }
      if (usersRes.status === "fulfilled") {
        const root = usersRes.value.data?.data || usersRes.value.data || {};
        setUsersCount(Number(root.total ?? root.count ?? 0));
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStats();
  }, []);

  const { netRevenue, refundedTotal, series, maxVal, total7dRev, total7dOrders } =
    useMemo(() => {
      let rev = 0;
      let refunded = 0;
      const days = [];
      const now = new Date();

      for (let i = 6; i >= 0; i -= 1) {
        const d = new Date(now);
        d.setDate(now.getDate() - i);
        const key = toIstDayKey(d);
        days.push({
          key,
          label: d.toLocaleDateString("en-IN", {
            timeZone: "Asia/Kolkata",
            day: "2-digit",
            month: "short",
          }),
          revenue: 0,
          orders: 0,
        });
      }

      const map = Object.fromEntries(days.map((x) => [x.key, x]));

      for (const o of orders) {
        const amt = resolveTotal(o);
        const status = String(o?.order_status || "").toUpperCase();
        const payStatus = String(o?.payment_status || "").toUpperCase();
        const isRefunded =
          Boolean(o?.wallet_refunded) ||
          payStatus === "REFUNDED" ||
          status === "RETURNED";

        if (isRefunded) refunded += amt;

        if (!isNetCollectedOrder(o)) continue;

        rev += amt;
        const dayKey = toIstDayKey(o.created_at || o.createdAt);
        if (map[dayKey]) {
          map[dayKey].revenue += amt;
          map[dayKey].orders += 1;
        }
      }

      const peak = Math.max(1, ...days.map((d) => d.revenue));
      return {
        netRevenue: rev,
        refundedTotal: refunded,
        series: days,
        maxVal: peak,
        total7dRev: days.reduce((s, d) => s + d.revenue, 0),
        total7dOrders: days.reduce((s, d) => s + d.orders, 0),
      };
    }, [orders]);

  return (
    <div className="max-w-[1280px] mx-auto space-y-6 text-white pb-12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            DASHBOARD
          </h1>
          <p className="text-xs text-neutral-400 mt-0.5">
            Operational overview of SmashGear revenue, orders, customers, and catalog.
          </p>
        </div>
        <button
          type="button"
          onClick={loadStats}
          className="px-4 py-2 rounded-xl bg-surface-card hover:bg-surface-high border border-card-border text-xs font-mono uppercase"
        >
          ↻ Refresh
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-surface-card border border-card-border p-5 space-y-2">
          <div className="text-[11px] font-mono uppercase text-neutral-400">
            Total Revenue
          </div>
          <div className="text-2xl font-extrabold text-white">
            {loading ? "—" : formatRupees(netRevenue)}
          </div>
          <div className="text-xs text-neutral-400">
            Net collected · Refunded: {formatRupees(refundedTotal)}
          </div>
          <Link to="/admin/orders" className="inline-block text-xs font-mono text-lime-bright pt-1">
            VIEW ORDERS →
          </Link>
        </div>

        <div className="rounded-2xl bg-surface-card border border-card-border p-5 space-y-2">
          <div className="text-[11px] font-mono uppercase text-neutral-400">
            Total Orders
          </div>
          <div className="text-2xl font-extrabold text-white">
            {loading ? "—" : orders.length}
          </div>
          <div className="text-xs text-neutral-400">Non-failed orders</div>
          <Link to="/admin/orders" className="inline-block text-xs font-mono text-lime-bright pt-1">
            MANAGE ORDERS →
          </Link>
        </div>

        <div className="rounded-2xl bg-surface-card border border-card-border p-5 space-y-2">
          <div className="text-[11px] font-mono uppercase text-neutral-400">
            Total Customers
          </div>
          <div className="text-2xl font-extrabold text-white">
            {loading ? "—" : usersCount}
          </div>
          <div className="text-xs text-neutral-400">Registered accounts</div>
          <Link to="/admin/users" className="inline-block text-xs font-mono text-lime-bright pt-1">
            VIEW CUSTOMERS →
          </Link>
        </div>

        <div className="rounded-2xl bg-surface-card border border-card-border p-5 space-y-2">
          <div className="text-[11px] font-mono uppercase text-neutral-400">
            Total Products
          </div>
          <div className="text-2xl font-extrabold text-white">
            {loading ? "—" : productsCount}
          </div>
          <div className="text-xs text-neutral-400">Active catalog items</div>
          <Link to="/admin/products" className="inline-block text-xs font-mono text-lime-bright pt-1">
            VIEW PRODUCTS →
          </Link>
        </div>
      </div>

      <div className="rounded-2xl bg-surface-card border border-card-border p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-mono uppercase tracking-wider text-white">
              Sales Overview (Last 7 Days · IST)
            </h2>
            <p className="text-xs text-neutral-400 mt-0.5">
              Daily net collections and orders placed.
            </p>
          </div>
          <div className="flex items-center gap-6 text-xs font-mono">
            <div>
              <div className="text-neutral-400">7-DAY REVENUE</div>
              <div className="text-lime-bright font-bold">{formatRupees(total7dRev)}</div>
            </div>
            <div>
              <div className="text-neutral-400">7-DAY ORDERS</div>
              <div className="text-white font-bold">{total7dOrders}</div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-3 items-end h-52 pt-4 border-t border-card-border/70">
          {series.map((d) => {
            const pct = Math.max(4, Math.round((d.revenue / maxVal) * 100));
            return (
              <div key={d.key} className="flex flex-col items-center gap-2 h-full justify-end">
                <div className="text-[10px] font-mono text-neutral-400">
                  {d.revenue > 0 ? `₹${Math.round((d.revenue / 1000) * 10) / 10}k` : "₹0"}
                </div>
                <div
                  className="w-full max-w-[52px] rounded-t-lg bg-lime/85 transition-all"
                  style={{ height: `${pct}%` }}
                  title={`${d.label}: ${formatRupees(d.revenue)} (${d.orders} orders)`}
                />
                <div className="text-[10px] font-mono text-neutral-400">{d.label}</div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default DashboardAdmin;