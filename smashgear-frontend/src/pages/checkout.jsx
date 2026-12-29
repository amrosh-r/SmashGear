import React, { useState, useEffect, useCallback } from "react";
import { Link } from "react-router-dom";
import axiosClient from "../api/axiosClient";
import { useCart } from "../context/cartContext";
import { useAuth } from "../context/authContext";
import "../style/pagescss/checkout.css";

const COUPON_STORAGE_KEY = "smashgear_applied_coupon";
const COUPON_DISCOUNT_PAISE_KEY = "smashgear_coupon_discount_paise";

const formatRupees = (val = 0) =>
  `₹${Number(val || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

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

const downloadOrderInvoicePdf = async (order) => {
  const orderId = order?._id || order?.id;
  if (!orderId) return;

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
};

const loadRazorpayScript = () =>
  new Promise((resolve) => {
    if (window.Razorpay) {
      resolve(true);
      return;
    }
    const existing = document.querySelector(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    if (existing) {
      existing.addEventListener("load", () => resolve(true));
      existing.addEventListener("error", () => resolve(false));
      return;
    }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });

const Checkout = () => {
  const { clearDemoBag } = useCart();
  const { refreshUser } = useAuth();

  const [addresses, setAddresses] = useState([]);
  const [selectedAddressId, setSelectedAddressId] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("COD");
  const [useWalletSplit, setUseWalletSplit] = useState(true);
  const [notes, setNotes] = useState("");
  const [walletBalancePaise, setWalletBalancePaise] = useState(0);

  const [cartSubtotalPaise, setCartSubtotalPaise] = useState(0);
  const [availableCoupons, setAvailableCoupons] = useState([]);
  const [loadingCoupons, setLoadingCoupons] = useState(false);
  const [couponInput, setCouponInput] = useState("");
  const [applyingCoupon, setApplyingCoupon] = useState(false);
  const [couponMsg, setCouponMsg] = useState("");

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
  const [submitting, setSubmitting] = useState(false);
  const [downloadingInvoice, setDownloadingInvoice] = useState(false);
  const [placedOrder, setPlacedOrder] = useState(null);
  const [paymentFailure, setPaymentFailure] = useState(null);
  const [err, setErr] = useState("");

  const loadCartSubtotalPaise = useCallback(async () => {
    try {
      const { data } = await axiosClient.get("/cart");
      const root = data?.data || data || {};
      const cartObj = root.cart || root;
      const rawItems = Array.isArray(cartObj.items)
        ? cartObj.items
        : Array.isArray(root.items)
        ? root.items
        : [];

      let subtotalRupees =
        typeof cartObj.subtotal === "number" ? cartObj.subtotal : 0;
      if (!subtotalRupees && rawItems.length > 0) {
        subtotalRupees = rawItems.reduce((sum, it) => {
          const unit =
            typeof it.product?.effective_price === "number"
              ? it.product.effective_price
              : typeof it.unit_price_paise === "number"
              ? it.unit_price_paise / 100
              : Number(it.product?.price || it.price || 0);
          return sum + unit * Number(it.quantity || 1);
        }, 0);
      }

      if (subtotalRupees > 0) {
        setCartSubtotalPaise(Math.round(subtotalRupees * 100));
        return;
      }
    } catch {
      // fall through to local demo bag
    }

    try {
      const demoBag = JSON.parse(
        localStorage.getItem("smashgear_demo_bag") || "[]"
      );
      if (Array.isArray(demoBag) && demoBag.length > 0) {
        const demoPaise = demoBag.reduce(
          (sum, it) =>
            sum + Number(it.sale_price_paise || 0) * Number(it.quantity || 1),
          0
        );
        setCartSubtotalPaise(demoPaise);
      }
    } catch {
      setCartSubtotalPaise(0);
    }
  }, []);

  const loadAvailableCoupons = useCallback(async () => {
    setLoadingCoupons(true);
    try {
      const { data } = await axiosClient.get("/coupons/available");
      const root = data?.data || data || {};
      const list = Array.isArray(root.coupons)
        ? root.coupons
        : Array.isArray(root)
        ? root
        : [];
      const now = Date.now();
      const active = list.filter((c) => {
        if (c.is_active === false || c.active === false) return false;
        const expiry = c.expires_at || c.expiry_date;
        if (expiry && new Date(expiry).getTime() < now) return false;
        return true;
      });
      setAvailableCoupons(active);
    } catch {
      setAvailableCoupons([]);
    } finally {
      setLoadingCoupons(false);
    }
  }, []);

  useEffect(() => {
    axiosClient
      .get("/addresses")
      .then(({ data }) => {
        const list = data.addresses || data?.data?.addresses || [];
        setAddresses(list);
        const def = list.find((a) => a.is_default) || list[0];
        if (def) setSelectedAddressId(def._id);
      })
      .catch((e) =>
        setErr(e.response?.data?.message || "Failed to load delivery addresses.")
      );

    axiosClient
      .get("/users/profile")
      .then(({ data }) => {
        const bal = Number(data?.profile?.wallet_balance_paise ?? 0);
        setWalletBalancePaise(bal);
      })
      .catch(() => setWalletBalancePaise(0));

    loadCartSubtotalPaise();
    loadAvailableCoupons();
  }, [loadCartSubtotalPaise, loadAvailableCoupons]);

  const clearCouponState = () => {
    sessionStorage.removeItem(COUPON_STORAGE_KEY);
    sessionStorage.removeItem(COUPON_DISCOUNT_PAISE_KEY);
    setAppliedCoupon(null);
    setCouponDiscountPaise(0);
    setCouponMsg("");
  };

  const applyCouponCode = async (rawCode) => {
    const code = String(rawCode || "").trim().toUpperCase();
    setErr("");
    setCouponMsg("");

    if (!code) {
      setErr("Enter a coupon code first.");
      return;
    }
    if (cartSubtotalPaise <= 0) {
      setErr("Bag subtotal is empty — cannot apply coupon.");
      return;
    }

    setApplyingCoupon(true);
    try {
      const { data } = await axiosClient.post("/coupons/apply", {
        code,
        eligible_subtotal_paise: cartSubtotalPaise,
      });
      const discountPaise = Math.max(0, Number(data.coupon_discount_paise || 0));
      const couponObj = data.coupon || { code };
      setAppliedCoupon(couponObj);
      setCouponDiscountPaise(discountPaise);
      sessionStorage.setItem(COUPON_STORAGE_KEY, JSON.stringify(couponObj));
      sessionStorage.setItem(COUPON_DISCOUNT_PAISE_KEY, String(discountPaise));
      setCouponInput("");
      setCouponMsg(data.message || `Coupon ${code} applied.`);
    } catch (error) {
      setErr(error.response?.data?.message || "Invalid or ineligible coupon.");
    } finally {
      setApplyingCoupon(false);
    }
  };

  const handleInvoiceDownload = async (order) => {
    setErr("");
    setDownloadingInvoice(true);
    try {
      await downloadOrderInvoicePdf(order);
    } catch (error) {
      const message = await parseBlobErrorMessage(
        error,
        "Could not download PDF invoice."
      );
      setErr(message);
    } finally {
      setDownloadingInvoice(false);
    }
  };

  const discountedSubtotalRupees = Math.max(
    0,
    cartSubtotalPaise / 100 - couponDiscountPaise / 100
  );
  const estimatedShippingRupees =
    cartSubtotalPaise > 0 ? (discountedSubtotalRupees >= 1500 ? 0 : 99) : 0;
  const estimatedTotalRupees = discountedSubtotalRupees + estimatedShippingRupees;
  const estimatedTotalPaise = Math.round(estimatedTotalRupees * 100);
  const hasEnoughWalletBalance =
    estimatedTotalPaise > 0 && walletBalancePaise >= estimatedTotalPaise;

  const walletAppliedPaise =
    paymentMethod === "ONLINE" && useWalletSplit && walletBalancePaise > 0
      ? Math.min(walletBalancePaise, estimatedTotalPaise)
      : 0;
  const remainingRazorpayPaise = Math.max(
    0,
    estimatedTotalPaise - walletAppliedPaise
  );

  const handleOnlineRazorpayOrder = async (demoBag) => {
    const scriptReady = await loadRazorpayScript();
    if (!scriptReady || !window.Razorpay) {
      throw new Error("Could not load Razorpay checkout SDK.");
    }

    const { data } = await axiosClient.post("/payments/razorpay/create-order", {
      address_id: selectedAddressId,
      use_wallet: Boolean(useWalletSplit && walletBalancePaise > 0),
      ...(appliedCoupon?.code ? { coupon_code: appliedCoupon.code } : {}),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      ...(Array.isArray(demoBag) && demoBag.length > 0
        ? { demo_items: demoBag }
        : {}),
    });

    const rzpData = data?.data || data;
    const selectedAddr = addresses.find((a) => a._id === selectedAddressId);
    let shownFailureCard = false;

    try {
      await new Promise((resolve, reject) => {
        const options = {
          key: rzpData.keyId,
          amount: rzpData.amount,
          currency: rzpData.currency || "INR",
          name: "SmashGear",
          description: `Order ${rzpData.orderNumber || ""}`,
          order_id: rzpData.razorpayOrderId,
          prefill: {
            name: selectedAddr?.full_name || selectedAddr?.recipient_name || "",
            contact: selectedAddr?.phone || "",
          },
          theme: {
            color: "#a3e635",
          },
          handler: async (response) => {
            try {
              const verifyRes = await axiosClient.post(
                "/payments/razorpay/verify",
                {
                  orderId: rzpData.orderId,
                  razorpay_order_id: response.razorpay_order_id,
                  razorpay_payment_id: response.razorpay_payment_id,
                  razorpay_signature: response.razorpay_signature,
                }
              );

              clearDemoBag();
              clearCouponState();
              setPaymentFailure(null);
              window.dispatchEvent(new Event("smashgear:bag-updated"));
              if (typeof refreshUser === "function") await refreshUser();
              setPlacedOrder(
                verifyRes.data?.data || verifyRes.data?.order || verifyRes.data
              );
              resolve();
            } catch (verifyErr) {
              reject(verifyErr);
            }
          },
          modal: {
            ondismiss: async () => {
              try {
                await axiosClient.post("/payments/razorpay/failed", {
                  orderId: rzpData.orderId,
                  razorpay_order_id: rzpData.razorpayOrderId,
                  reason: "Payment cancelled by customer",
                });
              } catch {
                // ignore failure recording error
              }
              reject(new Error("Payment was cancelled."));
            },
          },
        };

        const rzp = new window.Razorpay(options);
        rzp.on("payment.failed", async (resp) => {
          const reason =
            resp?.error?.description ||
            "Your online payment could not be completed.";
          try {
            await axiosClient.post("/payments/razorpay/failed", {
              orderId: rzpData.orderId,
              razorpay_order_id: rzpData.razorpayOrderId,
              reason,
            });
          } catch {
            // ignore
          }

          setPlacedOrder(null);
          setPaymentFailure({
            orderId: rzpData.orderId,
            orderNumber: rzpData.orderNumber || "",
            razorpayOrderId:
              resp?.error?.metadata?.order_id || rzpData.razorpayOrderId || "",
            amountPaise: rzpData.amount,
            reason,
          });
          shownFailureCard = true;
          resolve();
        });
        rzp.open();
      });
    } catch (error) {
      if (shownFailureCard) return;
      throw error;
    }
  };

  const handlePlaceOrder = async (e) => {
    e.preventDefault();
    setErr("");
    setPaymentFailure(null);

    if (!selectedAddressId) {
      setErr("Please add a delivery address first.");
      return;
    }

    if (paymentMethod === "WALLET" && !hasEnoughWalletBalance) {
      setErr(
        `Insufficient Court Wallet balance. Available: ${formatRupees(
          walletBalancePaise / 100
        )}, Required: ${formatRupees(estimatedTotalRupees)}.`
      );
      return;
    }

    setSubmitting(true);
    try {
      const demoBag = JSON.parse(
        localStorage.getItem("smashgear_demo_bag") || "[]"
      );

      if (paymentMethod === "ONLINE") {
        await handleOnlineRazorpayOrder(demoBag);
        return;
      }

      const { data } = await axiosClient.post("/orders/checkout", {
        address_id: selectedAddressId,
        payment_method: paymentMethod,
        ...(appliedCoupon?.code ? { coupon_code: appliedCoupon.code } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
        ...(Array.isArray(demoBag) && demoBag.length > 0
          ? { demo_items: demoBag }
          : {}),
      });

      clearDemoBag();
      clearCouponState();
      window.dispatchEvent(new Event("smashgear:bag-updated"));
      if (paymentMethod === "WALLET" && typeof refreshUser === "function") {
        await refreshUser();
      }
      setPlacedOrder(data?.order || data?.data?.order || data);
    } catch (error) {
      const detail = error.response?.data?.errors?.[0]?.message;
      const serverMsg = error.response?.data?.message;
      setErr(
        detail ||
          serverMsg ||
          error.message ||
          `Could not place order${
            error.response?.status ? ` (HTTP ${error.response.status})` : ""
          }.`
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (placedOrder) {
    const orderNo = placedOrder.order_number || placedOrder._id;
    const totalAmount = Number(
      placedOrder.pricing?.total_amount ?? placedOrder.total_amount ?? 0
    );
    const items = Array.isArray(placedOrder.items) ? placedOrder.items : [];

    return (
      <div className="checkout-page max-w-[760px] mx-auto px-5 pt-4 pb-16 space-y-6">
        {err && (
          <div className="p-3.5 rounded-xl bg-red-950/60 border border-red-500/40 text-red-200 text-xs">
            {err}
          </div>
        )}

        <div className="p-6 sm:p-8 rounded-2xl bg-surface-card border border-lime/50 space-y-5">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-full bg-lime text-on-lime flex items-center justify-center font-extrabold text-lg">
              ✓
            </span>
            <div>
              <p className="text-[11px] font-mono uppercase tracking-widest text-lime-bright">
                Order Confirmed
              </p>
              <h1 className="text-2xl font-extrabold text-white">
                Thank you for your order!
              </h1>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-obsidian border border-card-border grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-mono">
            <div>
              <span className="text-neutral-400 block">ORDER ID</span>
              <span className="text-lime-bright font-bold">{orderNo}</span>
            </div>
            <div>
              <span className="text-neutral-400 block">PAYMENT</span>
              <span className="text-white font-bold">
                {placedOrder.payment_method || "COD"} (
                {placedOrder.payment_status || "PENDING"})
              </span>
            </div>
            <div>
              <span className="text-neutral-400 block">TOTAL AMOUNT</span>
              <span className="text-white font-bold">
                {formatRupees(totalAmount)}
              </span>
            </div>
          </div>

          {items.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-mono uppercase text-neutral-400">
                Items Ordered
              </div>
              {items.map((it, idx) => (
                <div
                  key={it._id || idx}
                  className="flex justify-between text-xs bg-obsidian px-4 py-2.5 rounded-xl border border-card-border/60 text-neutral-200"
                >
                  <span>
                    {it.name} × {it.quantity}
                    {it.shoe_size ? ` (Size: ${it.shoe_size})` : ""}
                    {it.string_tension_lbs ? ` (${it.string_tension_lbs} lbs)` : ""}
                  </span>
                  <span className="font-mono">
                    {formatRupees(
                      it.line_total ??
                        Number(it.unit_price || 0) * Number(it.quantity || 1)
                    )}
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              disabled={downloadingInvoice}
              onClick={() => handleInvoiceDownload(placedOrder)}
              className="px-5 py-3 rounded-full bg-lime hover:bg-lime-bright disabled:opacity-50 text-on-lime font-extrabold text-xs uppercase tracking-wider"
            >
              {downloadingInvoice ? "Generating PDF..." : "Download PDF Invoice"}
            </button>
            <Link
              to="/orders"
              className="px-5 py-3 rounded-full bg-surface-high hover:bg-neutral-700 text-white font-bold text-xs uppercase tracking-wider"
            >
              View My Orders →
            </Link>
            <Link
              to="/shop"
              className="px-5 py-3 rounded-full border border-card-border text-neutral-300 hover:text-white font-bold text-xs uppercase tracking-wider"
            >
              Continue Shopping
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (paymentFailure) {
    return (
      <div className="checkout-page max-w-[760px] mx-auto px-5 pt-4 pb-16 space-y-6">
        <div className="p-6 sm:p-8 rounded-2xl bg-surface-card border border-red-500/45 space-y-5 shadow-2xl">
          <div className="flex items-start gap-3.5">
            <span className="w-10 h-10 rounded-full bg-red-950/80 border border-red-500/50 text-red-300 flex items-center justify-center font-extrabold text-lg shrink-0">
              !
            </span>
            <div>
              <p className="text-[11px] font-mono uppercase tracking-widest text-red-300">
                Payment Declined
              </p>
              <h1 className="text-2xl font-extrabold text-white mt-0.5">
                Your order was not placed.
              </h1>
              <p className="text-xs sm:text-sm text-neutral-300 mt-1.5 leading-relaxed">
                {paymentFailure.reason} No completed order was recorded for this
                attempt.
              </p>
            </div>
          </div>

          {(paymentFailure.orderNumber || paymentFailure.razorpayOrderId) && (
            <div className="p-4 rounded-xl bg-obsidian border border-card-border grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-mono">
              {paymentFailure.orderNumber && (
                <div>
                  <span className="text-neutral-400 block">ORDER REF</span>
                  <span className="text-white font-bold">
                    {paymentFailure.orderNumber}
                  </span>
                </div>
              )}
              {paymentFailure.razorpayOrderId && (
                <div>
                  <span className="text-neutral-400 block">GATEWAY ID</span>
                  <span className="text-neutral-200 break-all">
                    {paymentFailure.razorpayOrderId}
                  </span>
                </div>
              )}
              {typeof paymentFailure.amountPaise === "number" && (
                <div>
                  <span className="text-neutral-400 block">AMOUNT</span>
                  <span className="text-white font-bold">
                    {formatRupees(paymentFailure.amountPaise / 100)}
                  </span>
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                setPaymentFailure(null);
                setErr("");
              }}
              className="px-6 py-3 rounded-full bg-lime hover:bg-lime-bright text-on-lime font-extrabold text-xs uppercase tracking-wider"
            >
              Try Payment Again →
            </button>
            <Link
              to="/cart"
              className="px-5 py-3 rounded-full bg-surface-high hover:bg-neutral-700 border border-card-border text-neutral-200 font-bold text-xs uppercase tracking-wider"
            >
              Back to Bag
            </Link>
            <Link
              to="/orders"
              className="px-5 py-3 rounded-full bg-obsidian hover:bg-surface-high border border-card-border text-neutral-400 hover:text-white font-mono text-xs uppercase tracking-wider"
            >
              My Orders
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="checkout-page max-w-[760px] mx-auto px-5 pt-4 pb-16 space-y-6">
      <h1 className="text-3xl font-extrabold text-white">Checkout</h1>

      {err && (
        <div className="p-3.5 rounded-xl bg-red-950/60 border border-red-500/40 text-red-200 text-xs">
          {err}
        </div>
      )}
      {couponMsg && (
        <div className="p-3.5 rounded-xl bg-lime/10 border border-lime/40 text-lime-bright text-xs">
          {couponMsg}
        </div>
      )}

      <form
        onSubmit={handlePlaceOrder}
        className="p-6 rounded-2xl bg-surface-card border border-card-border space-y-5"
      >
        <div>
          <div className="flex items-center justify-between mb-2">
            <label className="block text-xs font-mono uppercase text-neutral-400">
              DELIVERY ADDRESS
            </label>
            <Link
              to="/profile"
              state={{ openAddAddress: true }}
              className="text-xs font-semibold text-lime hover:underline"
            >
              {addresses.length === 0 ? "+ Add Address" : "+ Manage Addresses"}
            </Link>
          </div>

          <select
            value={selectedAddressId}
            onChange={(e) => setSelectedAddressId(e.target.value)}
            className="w-full bg-obsidian text-white p-3 rounded-xl border border-card-border text-sm"
          >
            {addresses.length === 0 ? (
              <option value="">No saved address found</option>
            ) : (
              addresses.map((a) => {
                const upperLabel = String(a.label || "HOME").toUpperCase();
                return (
                  <option key={a._id} value={a._id}>
                    {upperLabel} — {a.full_name || a.recipient_name},{" "}
                    {a.city} ({a.postal_code || a.pincode || a.pin_code})
                  </option>
                );
              })
            )}
          </select>
        </div>

        <div>
          <div className="flex items-center justify-between mb-2">
            <label className="block text-xs font-mono uppercase text-neutral-400">
              PAYMENT METHOD
            </label>
            <span className="text-[11px] font-mono text-neutral-400">
              Wallet:{" "}
              <span className="text-lime-bright font-bold">
                {formatRupees(walletBalancePaise / 100)}
              </span>
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            {["COD", "ONLINE", "WALLET"].map((m) => {
              const disabledWallet = m === "WALLET" && !hasEnoughWalletBalance;
              return (
                <button
                  key={m}
                  type="button"
                  disabled={disabledWallet}
                  onClick={() => setPaymentMethod(m)}
                  className={`py-2.5 rounded-xl text-xs font-mono font-bold border transition-colors ${
                    paymentMethod === m
                      ? "bg-lime text-on-lime border-lime"
                      : "bg-obsidian text-neutral-300 border-card-border hover:border-neutral-500"
                  } ${disabledWallet ? "opacity-40 cursor-not-allowed" : ""}`}
                >
                  {m}
                </button>
              );
            })}
          </div>

          {paymentMethod === "ONLINE" && walletBalancePaise > 0 && (
            <div className="mt-3 p-3.5 rounded-xl bg-obsidian border border-card-border space-y-2">
              <label className="flex items-center justify-between gap-3 text-xs cursor-pointer">
                <span className="text-neutral-200 font-semibold">
                  Use Court Wallet balance first (Split with Razorpay)
                </span>
                <input
                  type="checkbox"
                  checked={useWalletSplit}
                  onChange={(e) => setUseWalletSplit(e.target.checked)}
                  className="accent-[#95E116] w-4 h-4"
                />
              </label>
              {useWalletSplit && estimatedTotalPaise > 0 && (
                <div className="text-[11px] font-mono text-neutral-400 flex flex-wrap justify-between gap-2 pt-1 border-t border-card-border/60">
                  <span>
                    Wallet: <strong className="text-lime-bright">{formatRupees(walletAppliedPaise / 100)}</strong>
                  </span>
                  <span>
                    Razorpay: <strong className="text-white">{formatRupees(remainingRazorpayPaise / 100)}</strong>
                  </span>
                </div>
              )}
            </div>
          )}

          {paymentMethod === "WALLET" && !hasEnoughWalletBalance && estimatedTotalPaise > 0 && (
            <p className="mt-2 text-[11px] font-mono text-neutral-500">
              Need {formatRupees(estimatedTotalRupees)} in Court Wallet to pay
              with WALLET.
            </p>
          )}
        </div>

        <div className="p-4 rounded-xl bg-obsidian border border-card-border space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono uppercase text-neutral-400">
              COUPONS &amp; OFFERS
            </span>
            {appliedCoupon && (
              <button
                type="button"
                onClick={clearCouponState}
                className="text-xs font-mono text-neutral-400 hover:text-white underline"
              >
                Remove
              </button>
            )}
          </div>

          {appliedCoupon && couponDiscountPaise > 0 ? (
            <div className="flex items-center justify-between text-xs font-mono px-3 py-2 rounded-lg bg-lime/10 border border-lime/40">
              <span className="text-lime-bright font-bold">
                APPLIED: {appliedCoupon.code}
              </span>
              <span className="text-lime-bright">
                -{formatRupees(couponDiscountPaise / 100)}
              </span>
            </div>
          ) : (
            <div className="flex gap-2">
              <input
                type="text"
                value={couponInput}
                onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                placeholder="ENTER COUPON CODE"
                className="flex-1 bg-surface-card text-white font-mono text-xs px-3.5 py-2.5 rounded-full border border-card-border uppercase"
              />
              <button
                type="button"
                disabled={applyingCoupon}
                onClick={() => applyCouponCode(couponInput)}
                className="px-4 py-2.5 rounded-full bg-surface-high text-lime-bright text-xs font-bold uppercase disabled:opacity-50"
              >
                {applyingCoupon ? "..." : "Apply"}
              </button>
            </div>
          )}

          {!loadingCoupons && availableCoupons.length > 0 && (
            <div className="space-y-1.5 pt-1">
              <div className="text-[10px] font-mono uppercase text-neutral-500">
                Available Coupons
              </div>
              <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                {availableCoupons.map((c) => {
                  const code = String(c.code || "").toUpperCase();
                  const isApplied = appliedCoupon?.code === code;
                  const minOrder =
                    typeof c.min_order_amount === "number"
                      ? c.min_order_amount
                      : typeof c.min_order_paise === "number"
                      ? c.min_order_paise / 100
                      : 0;
                  const subtotalRupees = cartSubtotalPaise / 100;
                  const belowMin = minOrder > 0 && subtotalRupees < minOrder;

                  return (
                    <div
                      key={c._id || code}
                      className="px-3 py-2 rounded-lg bg-surface-card border border-card-border/70 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-mono font-bold text-lime-bright">
                          {code}
                        </div>
                        <div className="text-[11px] text-neutral-400 truncate">
                          {c.description ||
                            (c.discount_type === "PERCENTAGE"
                              ? `${c.discount_value}% off`
                              : `Save ${formatRupees(c.discount_value || 0)}`)}
                        </div>
                      </div>
                      {isApplied ? (
                        <span className="px-2.5 py-1 rounded-full bg-lime/15 border border-lime/40 text-lime-bright font-mono text-[10px] font-bold">
                          APPLIED
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={applyingCoupon || belowMin}
                          onClick={() => applyCouponCode(code)}
                          className="px-3 py-1 rounded-full bg-surface-high hover:bg-lime hover:text-on-lime text-white text-[10px] font-bold uppercase disabled:opacity-40"
                        >
                          Apply
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div>
          <label className="block text-xs font-mono uppercase text-neutral-400 mb-2">
            ORDER NOTES (OPTIONAL, MAX 300 CHARS)
          </label>
          <input
            type="text"
            maxLength={300}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Stringing tension note or delivery instructions..."
            className="w-full bg-obsidian text-white p-3 rounded-xl border border-card-border text-sm"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-3.5 rounded-full bg-lime hover:bg-lime-bright text-on-lime font-extrabold text-xs uppercase tracking-wider"
        >
          {submitting
            ? paymentMethod === "ONLINE"
              ? "Opening Razorpay..."
              : paymentMethod === "WALLET"
              ? "Paying with Wallet..."
              : "Confirming Order..."
            : paymentMethod === "ONLINE"
            ? walletAppliedPaise > 0
              ? `Pay ${formatRupees(remainingRazorpayPaise / 100)} via Razorpay →`
              : "Pay Online & Place Order →"
            : paymentMethod === "WALLET"
            ? `Pay ${formatRupees(estimatedTotalRupees)} with Wallet →`
            : "Place Order →"}
        </button>
      </form>
    </div>
  );
};

export default Checkout;