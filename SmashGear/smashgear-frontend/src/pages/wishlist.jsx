import React, { useState, useEffect, useCallback } from "react";
import { Link } from "react-router-dom";
import axiosClient from "../api/axiosClient";
import Navbar from "../components/Navbar";
import "../style/pagescss/wishlist.css";

const DEMO_WISHLIST_KEY = "smashgear_demo_wishlist";
const DEMO_BAG_KEY = "smashgear_demo_bag";

const formatRupees = (val = 0) =>
  `₹${Number(val || 0).toLocaleString("en-IN", {
    maximumFractionDigits: 0,
  })}`;

const resolvePriceRupees = (item) => {
  if (typeof item?.effectivePrice === "number") return item.effectivePrice;
  if (typeof item?.discount_price === "number" && item.discount_price > 0) {
    return item.discount_price;
  }
  if (typeof item?.price === "number") return item.price;

  const paiseCandidate =
    item?.base_price_paise ??
    item?.sale_price_paise ??
    item?.price_paise ??
    item?.variants?.[0]?.sale_price_paise ??
    item?.variants?.[0]?.price_paise;

  if (typeof paiseCandidate === "number") return paiseCandidate / 100;
  if (typeof item?.base_price === "number") return item.base_price;
  return 0;
};

const extractWishlistProducts = (payload) => {
  const root = payload?.data || payload || {};
  const list =
    root.products ??
    root.wishlist?.products ??
    root.items ??
    root.wishlist?.items ??
    [];
  if (!Array.isArray(list)) return [];
  return list
    .map((entry) => entry?.product_id || entry?.product || entry)
    .filter(Boolean);
};

const Wishlist = () => {
  const [products, setProducts] = useState([]);
  const [demoItems, setDemoItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const readDemoWishlist = () => {
    try {
      const saved = JSON.parse(localStorage.getItem(DEMO_WISHLIST_KEY) || "[]");
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  };

  const loadWishlist = useCallback(async () => {
    setLoading(true);
    setError("");
    setDemoItems(readDemoWishlist());

    try {
      const { data } = await axiosClient.get("/wishlist");
      setProducts(extractWishlistProducts(data));
    } catch (err) {
      if (err.response?.status && err.response.status !== 404) {
        setError(err.response?.data?.message || "Failed to load saved gear.");
      }
      setProducts([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadWishlist();
  }, [loadWishlist]);

  const removeBackendItem = async (productId) => {
    setError("");
    setNotice("");
    setBusyId(productId);
    try {
      await axiosClient.post("/wishlist/toggle", { product_id: productId });
      setProducts((prev) =>
        prev.filter((item) => String(item._id) !== String(productId))
      );
      window.dispatchEvent(new Event("smashgear:wishlist-updated"));
      setNotice("Removed from saved gear.");
    } catch (err) {
      setError(err.response?.data?.message || "Could not remove item.");
    } finally {
      setBusyId("");
    }
  };

  const removeDemoItem = (productId) => {
    const next = demoItems.filter((item) => item._id !== productId);
    localStorage.setItem(DEMO_WISHLIST_KEY, JSON.stringify(next));
    setDemoItems(next);
    window.dispatchEvent(new Event("smashgear:wishlist-updated"));
    setNotice("Removed local saved item.");
  };

  const handleMoveToCart = async (item) => {
    setError("");
    setNotice("");
    setBusyId(item._id);

    try {
      if (item.isDemo) {
        // Move demo item to local bag and remove from local wishlist
        const savedBag = JSON.parse(
          localStorage.getItem(DEMO_BAG_KEY) || "[]"
        );
        const bagList = Array.isArray(savedBag) ? savedBag : [];
        const existingIdx = bagList.findIndex((b) => b._id === item._id);
        if (existingIdx > -1) {
          bagList[existingIdx].quantity =
            Number(bagList[existingIdx].quantity || 1) + 1;
        } else {
          bagList.push({ ...item, quantity: 1 });
        }
        localStorage.setItem(DEMO_BAG_KEY, JSON.stringify(bagList));

        const nextWish = demoItems.filter((w) => w._id !== item._id);
        localStorage.setItem(DEMO_WISHLIST_KEY, JSON.stringify(nextWish));
        setDemoItems(nextWish);
      } else {
        // 1. Add product to cart
        await axiosClient.post("/cart/items", {
          product_id: item._id,
          quantity: 1,
        });

        // 2. Remove from wishlist if backend didn't auto-remove on cart add
        try {
          const { data: wishRes } = await axiosClient.get("/wishlist");
          const currentWish = extractWishlistProducts(wishRes);
          const stillInWishlist = currentWish.some(
            (w) => String(w._id) === String(item._id)
          );
          if (stillInWishlist) {
            await axiosClient.post("/wishlist/toggle", {
              product_id: item._id,
            });
          }
        } catch {
          // Ignore secondary check error
        }

        setProducts((prev) =>
          prev.filter((w) => String(w._id) !== String(item._id))
        );
      }

      window.dispatchEvent(new Event("smashgear:bag-updated"));
      window.dispatchEvent(new Event("smashgear:wishlist-updated"));
      setNotice(`Moved "${item.name || "Gear"}" to your court bag.`);
    } catch (err) {
      setError(
        err.response?.data?.message || "Could not move item to your bag."
      );
    } finally {
      setBusyId("");
    }
  };

  const allSaved = [
    ...products.map((p, idx) => ({
      ...p,
      _rowKey: `api-${p._id || idx}`,
      isDemo: false,
    })),
    ...demoItems.map((p, idx) => ({
      ...p,
      _rowKey: `demo-${p._id || idx}`,
      isDemo: true,
    })),
  ];

  return (
    <div className="min-h-screen bg-obsidian text-white pt-24 pb-16">
      <Navbar />

      <div className="wishlist-page max-w-[1240px] mx-auto px-5 lg:px-12 py-4 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="w-2 h-2 rounded-full bg-lime-bright" />
              <span className="text-[11px] text-lime-bright tracking-widest uppercase font-bold">
                Personal Gear Locker
              </span>
            </div>
            <h1 className="text-3xl font-extrabold text-white tracking-tight">
              Saved Gear Wishlist
            </h1>
          </div>

          <Link
            to="/shop"
            className="px-4 py-2 rounded-full bg-surface-card hover:bg-surface-high border border-card-border text-xs font-bold uppercase tracking-wider text-neutral-200 self-start sm:self-auto"
          >
            + Add More Gear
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
            LOADING SAVED GEAR...
          </div>
        ) : allSaved.length === 0 ? (
          <div className="p-12 rounded-2xl bg-surface-card border border-card-border text-center space-y-3">
            <p className="text-neutral-400">No saved gear yet.</p>
            <Link
              to="/shop"
              className="inline-block px-6 py-2.5 rounded-full bg-lime text-on-lime font-extrabold text-xs uppercase tracking-wider"
            >
              Explore Catalog →
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {allSaved.map((p) => {
              const firstImg = Array.isArray(p.images) ? p.images[0] : null;
              const imgUrl =
                (typeof firstImg === "string" ? firstImg : null) ||
                p.images?.find((i) => i?.is_primary)?.url ||
                p.images?.[0]?.url ||
                p.image_url ||
                "/images/smashgear-court.svg";

              const brandLabel =
                typeof p.brand === "string"
                  ? p.brand
                  : p.brand?.name || "SMASHGEAR";

              const priceRupees = resolvePriceRupees(p);
              const outOfStock =
                typeof p.stock === "number" && Number(p.stock) < 1;

              return (
                <div
                  key={p._rowKey}
                  className="p-5 rounded-2xl bg-surface-card border border-card-border hover:border-lime/40 transition-all flex flex-col justify-between gap-4"
                >
                  <div>
                    <Link
                      to={`/products/${p.slug || p._id}`}
                      className="w-full h-40 rounded-xl bg-obsidian flex items-center justify-center p-3 mb-4 overflow-hidden"
                    >
                      <img
                        src={imgUrl}
                        alt={p.name || "Saved Gear"}
                        className="w-full h-full object-contain hover:scale-105 transition-transform duration-300"
                      />
                    </Link>

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-mono text-lime-bright uppercase font-bold">
                        {brandLabel}
                      </span>
                      {p.isDemo && (
                        <span className="text-[10px] font-mono text-neutral-400 uppercase">
                          Local
                        </span>
                      )}
                    </div>

                    <Link
                      to={`/products/${p.slug || p._id}`}
                      className="text-base font-bold text-white hover:text-lime-bright block mt-1 line-clamp-1"
                    >
                      {p.name || "Court Gear"}
                    </Link>

                    <div className="text-sm font-mono font-bold text-neutral-200 mt-2">
                      {formatRupees(priceRupees)}
                    </div>
                  </div>

                  <div className="space-y-3 pt-3 border-t border-card-border/60">
                    <button
                      type="button"
                      disabled={outOfStock || busyId === p._id}
                      onClick={() => handleMoveToCart(p)}
                      className="w-full py-2.5 px-4 rounded-full bg-lime hover:bg-lime-bright disabled:opacity-40 text-on-lime text-xs font-extrabold uppercase tracking-wider transition-all"
                    >
                      {outOfStock
                        ? "Out of Stock"
                        : busyId === p._id
                        ? "Moving..."
                        : "Move to Bag"}
                    </button>

                    <div className="flex items-center justify-between">
                      <Link
                        to={`/products/${p.slug || p._id}`}
                        className="text-xs font-bold text-lime-bright uppercase hover:underline"
                      >
                        View Spec →
                      </Link>
                      <button
                        type="button"
                        disabled={busyId === p._id}
                        onClick={() =>
                          p.isDemo
                            ? removeDemoItem(p._id)
                            : removeBackendItem(p._id)
                        }
                        className="text-xs font-semibold text-red-300 hover:text-red-200 hover:underline disabled:opacity-40"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default Wishlist;