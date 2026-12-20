import React, { useState, useEffect, useCallback } from "react";
import { Link, useNavigate } from "react-router-dom";
import axiosClient from "../api/axiosClient";
import { useCart } from "../context/cartContext";
import "../style/pagescss/cart.css";

const MAX_QTY_PER_ITEM = 10;
const COUPON_STORAGE_KEY = "smashgear_applied_coupon";
const COUPON_DISCOUNT_PAISE_KEY = "smashgear_coupon_discount_paise";

const notifyBagUpdated = () => {
  window.dispatchEvent(new Event("smashgear:bag-updated"));
};

const formatRupees = (val = 0) =>
  `₹${Number(val || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const resolveItemUnitRupees = (item) => {
  if (typeof item.product?.effective_price === "number") {
    return item.product.effective_price;
  }
  if (typeof item.product?.price === "number") {
    return item.product.price;
  }
  if (
    typeof item.product_id?.discount_price === "number" &&
    item.product_id.discount_price < item.product_id.price
  ) {
    return item.product_id.discount_price;
  }
  if (typeof item.product_id?.price === "number") {
    return item.product_id.price;
  }
  const candidatePaise =
    item.unit_price_paise ??
    item.price_paise ??
    item.sale_price_paise ??
    item.variant_id?.sale_price_paise ??
    item.variant_id?.price_paise ??
    item.product_id?.sale_price_paise ??
    item.product_id?.price_paise ??
    item.product_id?.base_price_paise;

  if (typeof candidatePaise === "number") return candidatePaise / 100;
  return 0;
};

const extractBackendCart = (payload) => {
  const root = payload?.data || payload || {};
  const cartObj = root.cart || root;
  const rawItems = Array.isArray(cartObj.items)
    ? cartObj.items
    : Array.isArray(root.items)
    ? root.items
    : [];
  return { cartObj, rawItems };
};

const clearStoredCoupon = () => {
  sessionStorage.removeItem(COUPON_STORAGE_KEY);
  sessionStorage.removeItem(COUPON_DISCOUNT_PAISE_KEY);
};

const Cart = () => {
  const { clearDemoBag: clearContextDemoBag } = useCart();
  const [backendCart, setBackendCart] = useState(null);
  const [backendItems, setBackendItems] = useState([]);
  const [demoItems, setDemoItems] = useState([]);
  const [availableCoupons, setAvailableCoupons] = useState([]);
  const [couponCode, setCouponCode] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState(() => {
    try {
      return JSON.parse(sessionStorage.getItem(COUPON_STORAGE_KEY) || "null");
    } catch {
      return null;
    }
  });
  const [couponDiscountPaise, setCouponDiscountPaise] = useState(() => {
    const saved = sessionStorage.getItem(COUPON_DISCOUNT_PAISE_KEY);
    return saved ? Math.max(0, Number(saved) || 0) : 0;
  });
  const [applyingCoupon, setApplyingCoupon] = useState(false);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const navigate = useNavigate();

  const loadDemoBag = () => {
    try {
      const saved = JSON.parse(localStorage.getItem("smashgear_demo_bag") || "[]");
      setDemoItems(Array.isArray(saved) ? saved : []);
    } catch {
      setDemoItems([]);
    }
  };

  const loadCart = useCallback(async () => {
    setLoading(true);
    setErr("");
    loadDemoBag();
    try {
      const { data } = await axiosClient.get("/cart");
      const { cartObj, rawItems } = extractBackendCart(data);
      setBackendCart(cartObj);
      setBackendItems(rawItems);
    } catch (e) {
      if (e.response?.status && e.response.status !== 404) {
        setErr(e.response?.data?.message || "Failed to load bag.");
      }
      setBackendItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadAvailableCoupons = useCallback(async () => {
    try {
      const { data } = await axiosClient.get("/coupons/available");
      const root = data?.data || data || {};
      const list = Array.isArray(root.coupons)
        ? root.coupons
        : Array.isArray(root)
        ? root
        : [];
      setAvailableCoupons(list);
    } catch {
      setAvailableCoupons([]);
    }
  }, []);

  useEffect(() => {
    loadCart();
    loadAvailableCoupons();
  }, [loadCart, loadAvailableCoupons]);

  const updateBackendQty = async (itemId, quantity) => {
    setErr("");
    setMsg("");
    setUpdatingId(itemId);
    try {
      if (quantity < 1) {
        await axiosClient.delete(`/cart/items/${itemId}`);
      } else {
        await axiosClient.patch(`/cart/items/${itemId}`, { quantity });
      }
      notifyBagUpdated();
      await loadCart();
    } catch (e) {
      setErr(e.response?.data?.message || "Could not update quantity.");
    } finally {
      setUpdatingId("");
    }
  };

  const updateDemoQty = (itemId, delta) => {
    const updated = demoItems
      .map((it) => {
        if (it._id !== itemId) return it;
        if (delta < 0 && it.quantity <= 1) return it;
        const next = Math.min(MAX_QTY_PER_ITEM, it.quantity + delta);
        return { ...it, quantity: next };
      })
      .filter((it) => it.quantity > 0);
    localStorage.setItem("smashgear_demo_bag", JSON.stringify(updated));
    setDemoItems(updated);
    notifyBagUpdated();
  };

  const removeDemoItem = (itemId) => {
    const updated = demoItems.filter((it) => it._id !== itemId);
    localStorage.setItem("smashgear_demo_bag", JSON.stringify(updated));
    setDemoItems(updated);
    notifyBagUpdated();
  };

  const clearDemoBag = () => {
    clearContextDemoBag();
    setDemoItems([]);
  };

  const normalizedBackendItems = backendItems.map((it, idx) => {
    const itemId = it.item_id || it._id;
    const prod = it.product || it.product_id || {};
    const stock = Number(prod.stock ?? 0);
    const maxAllowed =
      typeof it.max_allowed_qty === "number"
        ? it.max_allowed_qty
        : Math.min(MAX_QTY_PER_ITEM, stock);
    const isValid =
      typeof it.is_valid === "boolean"
        ? it.is_valid
        : prod.is_available !== false && stock >= Number(it.quantity || 1);

    return {
      rowKey: `backend-${itemId || idx}`,
      _id: itemId,
      productId: prod.id || prod._id || "",
      isDemo: false,
      title: prod.name || it.name || "Court Gear",
      image: prod.image || prod.images?.[0] || "",
      spec: it.string_tension_lbs
        ? `Tension: ${it.string_tension_lbs} lbs`
        : prod.brand || "Standard",
      unitRupees: resolveItemUnitRupees(it),
      quantity: Number(it.quantity || 1),
      stock,
      maxAllowed,
      isValid,
      statusMessage:
        it.status_message ||
        (!isValid ? "Item unavailable or exceeds stock." : ""),
    };
  });

  const normalizedDemoItems = demoItems.map((it, idx) => ({
    rowKey: `demo-${it._id || idx}`,
    _id: it._id,
    productId: it.product_id || "",
    isDemo: true,
    title: it.name || "Court Gear",
    image: it.image || "",
    spec: `${it.variant_label || "Standard"} · Local Bag`,
    unitRupees: Number(it.sale_price_paise || 0) / 100,
    quantity: Number(it.quantity || 1),
    stock: MAX_QTY_PER_ITEM,
    maxAllowed: MAX_QTY_PER_ITEM,
    isValid: true,
    statusMessage: "",
  }));

  const allItems = [...normalizedBackendItems, ...normalizedDemoItems];

  const hasInvalidItems =
    Boolean(backendCart?.has_invalid_items) ||
    allItems.some((item) => !item.isValid);

  const calculatedSubtotal = allItems.reduce(
    (sum, it) => (it.isValid ? sum + it.unitRupees * it.quantity : sum),
    0
  );

  const subtotalRupees =
    typeof backendCart?.subtotal === "number" && normalizedDemoItems.length === 0
      ? backendCart.subtotal
      : calculatedSubtotal;

  const subtotalPaise = Math.round(subtotalRupees * 100);

  const applyCouponByCode = async (rawCode) => {
    setErr("");
    setMsg("");

    const code = String(rawCode || "").trim().toUpperCase();
    if (!code) {
      setErr("Please enter a coupon code.");
      return;
    }

    if (subtotalPaise <= 0) {
      setErr("Cart subtotal must be greater than zero.");
      return;
    }

    setApplyingCoupon(true);
    try {
      const { data } = await axiosClient.post("/coupons/apply", {
        code,
        eligible_subtotal_paise: subtotalPaise,
      });

      const discountPaise = Math.max(0, Number(data.coupon_discount_paise || 0));
      setAppliedCoupon(data.coupon);
      setCouponDiscountPaise(discountPaise);
      sessionStorage.setItem(COUPON_STORAGE_KEY, JSON.stringify(data.coupon));
      sessionStorage.setItem(COUPON_DISCOUNT_PAISE_KEY, String(discountPaise));
      setMsg(data.message || `Coupon ${code} applied.`);
      setCouponCode("");
    } catch (e) {
      setErr(e.response?.data?.message || "Invalid or expired coupon.");
    } finally {
      setApplyingCoupon(false);
    }
  };

  const applyCoupon = async (e) => {
    e.preventDefault();
    await applyCouponByCode(couponCode);
  };

  const removeCoupon = () => {
    setAppliedCoupon(null);
    setCouponDiscountPaise(0);
    clearStoredCoupon();
    setMsg("Coupon removed.");
    setErr("");
  };

  const couponDiscountRupees = couponDiscountPaise / 100;
  const finalSubtotalRupees = Math.max(0, subtotalRupees - couponDiscountRupees);
  const canCheckout = allItems.length > 0 && !hasInvalidItems;

  return (
    <div className="cart-page max-w-[1240px] mx-auto px-5 lg:px-12 pt-4 pb-12 space-y-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-3xl font-extrabold text-white">Court Bag</h1>
        {normalizedDemoItems.length > 0 && (
          <button
            type="button"
            onClick={clearDemoBag}
            className="text-xs font-mono text-neutral-400 hover:text-red-300 underline"
          >
            Clear Local Items
          </button>
        )}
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
      {hasInvalidItems && (
        <div className="p-3.5 rounded-xl bg-amber-950/60 border border-amber-500/40 text-amber-200 text-xs">
          One or more items in your bag are out of stock, unavailable, or exceed
          available quantity. Update or remove them before checking out.
        </div>
      )}

      {loading ? (
        <div className="py-16 text-center font-mono text-xs text-neutral-400">
          LOADING BAG...
        </div>
      ) : allItems.length === 0 ? (
        <div className="p-12 rounded-2xl bg-surface-card border border-card-border text-center space-y-4">
          <p className="text-neutral-400">Your court bag is empty.</p>
          <Link
            to="/shop"
            className="inline-block px-6 py-3 rounded-full bg-lime text-on-lime font-extrabold text-xs uppercase tracking-wider"
          >
            Browse Gear →
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-4">
            {allItems.map((item) => {
              const atMinLimit = item.quantity <= 1;
              const atMaxLimit = item.quantity >= item.maxAllowed;
              const isBusy = updatingId === item._id;

              return (
                <div
                  key={item.rowKey}
                  className={`p-5 rounded-2xl bg-surface-card border flex flex-wrap sm:flex-nowrap items-center justify-between gap-4 ${
                    item.isValid ? "border-card-border" : "border-red-500/50"
                  }`}
                >
                  <div className="flex items-center gap-4">
                    {item.image && (
                      <img
                        src={item.image}
                        alt={item.title}
                        className="w-16 h-16 rounded-xl object-cover bg-obsidian border border-card-border shrink-0"
                      />
                    )}
                    <div>
                      {item.productId ? (
                        <Link
                          to={`/products/${item.productId}`}
                          className="font-bold text-white hover:text-lime-bright"
                        >
                          {item.title}
                        </Link>
                      ) : (
                        <h3 className="font-bold text-white">{item.title}</h3>
                      )}
                      <p className="text-xs font-mono text-neutral-400 mt-0.5">
                        {item.spec} · {formatRupees(item.unitRupees)} each
                      </p>
                      <p className="text-xs font-mono text-lime-bright mt-0.5">
                        Line Total: {formatRupees(item.unitRupees * item.quantity)}
                      </p>
                      {item.statusMessage && (
                        <p className="text-xs font-semibold text-red-300 mt-1">
                          {item.statusMessage}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 ml-auto">
                    <button
                      type="button"
                      disabled={isBusy || atMinLimit}
                      onClick={() => {
                        if (atMinLimit) return;
                        if (item.isDemo) {
                          updateDemoQty(item._id, -1);
                        } else {
                          updateBackendQty(item._id, item.quantity - 1);
                        }
                      }}
                      className="w-8 h-8 rounded-full bg-obsidian border border-card-border text-white font-bold disabled:opacity-40 disabled:cursor-not-allowed"
                      title={
                        atMinLimit
                          ? "Minimum quantity is 1"
                          : "Decrease quantity"
                      }
                    >
                      -
                    </button>
                    <span className="w-8 text-center font-mono text-sm text-white">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      disabled={isBusy || atMaxLimit || !item.isValid}
                      onClick={() =>
                        item.isDemo
                          ? updateDemoQty(item._id, 1)
                          : updateBackendQty(item._id, item.quantity + 1)
                      }
                      className="w-8 h-8 rounded-full bg-obsidian border border-card-border text-white font-bold disabled:opacity-40 disabled:cursor-not-allowed"
                      title={
                        atMaxLimit
                          ? `Max ${item.maxAllowed} allowed`
                          : "Increase quantity"
                      }
                    >
                      +
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        item.isDemo
                          ? removeDemoItem(item._id)
                          : updateBackendQty(item._id, 0)
                      }
                      className="ml-2 px-3 py-1.5 rounded-full bg-red-950/60 hover:bg-red-900/70 text-red-200 border border-red-500/30 text-[11px] font-bold uppercase disabled:opacity-40"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="p-6 rounded-2xl bg-surface-card border border-card-border space-y-4 h-fit">
            <h2 className="text-lg font-extrabold text-white">Order Summary</h2>

            {appliedCoupon ? (
              <div className="p-3 rounded-xl bg-obsidian border border-lime/40 flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-mono font-bold text-lime-bright">
                    COUPON: {appliedCoupon.code}
                  </div>
                  <div className="text-[11px] font-mono text-neutral-400">
                    Saved {formatRupees(couponDiscountRupees)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={removeCoupon}
                  className="text-xs font-mono text-neutral-400 hover:text-white underline"
                >
                  Remove
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <form onSubmit={applyCoupon} className="flex gap-2">
                  <input
                    type="text"
                    value={couponCode}
                    onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                    placeholder="COUPON CODE"
                    className="flex-1 bg-obsidian text-white font-mono text-xs px-3.5 py-2.5 rounded-full border border-card-border uppercase"
                  />
                  <button
                    type="submit"
                    disabled={applyingCoupon}
                    className="px-4 py-2.5 rounded-full bg-surface-high text-lime-bright text-xs font-bold uppercase disabled:opacity-50"
                  >
                    {applyingCoupon ? "..." : "Apply"}
                  </button>
                </form>

                {availableCoupons.length > 0 && (
                  <div className="space-y-2 pt-1">
                    <p className="text-[10px] font-mono uppercase tracking-wider text-neutral-400">
                      Available Coupons
                    </p>
                    <div className="space-y-1.5">
                      {availableCoupons.map((coupon) => {
                        const minPaise = Number(coupon.min_order_paise || 0);
                        const eligible = subtotalPaise >= minPaise;
                        const discountLabel =
                          coupon.discount_type === "PERCENTAGE"
                            ? `${coupon.discount_value}% OFF`
                            : `₹${Math.round(
                                Number(coupon.discount_value || 0) / 100
                              )} OFF`;

                        return (
                          <button
                            key={coupon._id || coupon.code}
                            type="button"
                            disabled={!eligible || applyingCoupon}
                            onClick={() => applyCouponByCode(coupon.code)}
                            className={`w-full text-left px-3 py-2 rounded-xl border text-xs flex items-center justify-between gap-2 transition-colors ${
                              eligible
                                ? "bg-obsidian border-card-border hover:border-lime/60 text-white"
                                : "bg-obsidian/60 border-card-border/50 text-neutral-500 cursor-not-allowed"
                            }`}
                          >
                            <div className="min-w-0">
                              <span className="font-mono font-bold text-lime-bright">
                                {coupon.code}
                              </span>
                              <span className="ml-2 text-[11px] text-neutral-400">
                                {discountLabel}
                                {minPaise > 0
                                  ? ` · Min ₹${Math.round(minPaise / 100)}`
                                  : ""}
                              </span>
                            </div>
                            <span className="font-mono text-[10px] uppercase font-bold shrink-0">
                              {eligible ? "Apply" : "Locked"}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-between text-xs font-mono text-neutral-400">
              <span>ITEMS SUBTOTAL</span>
              <span className="text-white">{formatRupees(subtotalRupees)}</span>
            </div>

            {couponDiscountRupees > 0 && (
              <div className="flex justify-between text-xs font-mono text-lime-bright">
                <span>
                  COUPON SAVINGS ({appliedCoupon?.code || "APPLIED"})
                </span>
                <span>-{formatRupees(couponDiscountRupees)}</span>
              </div>
            )}

            <div className="pt-3 border-t border-card-border flex justify-between text-sm font-mono">
              <span className="text-neutral-400">SUBTOTAL</span>
              <span className="text-white font-bold">
                {formatRupees(finalSubtotalRupees)}
              </span>
            </div>

            <button
              type="button"
              disabled={!canCheckout}
              onClick={() => canCheckout && navigate("/checkout")}
              className="w-full py-3.5 rounded-full bg-lime hover:bg-lime-bright disabled:opacity-40 disabled:cursor-not-allowed text-on-lime font-extrabold text-xs uppercase tracking-wider shadow-[0_0_20px_rgba(149,225,22,0.35)]"
            >
              {canCheckout
                ? "Proceed to Checkout →"
                : "Resolve Cart Issues to Checkout"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default Cart;