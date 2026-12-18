import React, { useState, useEffect, useCallback } from "react";
import { Link } from "react-router-dom";
import axiosClient from "../api/axiosClient";

const notifyBagUpdated = () => {
  window.dispatchEvent(new Event("smashgear:bag-updated"));
};

const formatRupees = (val = 0) =>
  `₹${Number(val || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const resolveProductPrice = (product) => {
  if (typeof product?.effective_price === "number") return product.effective_price;
  if (
    typeof product?.discount_price === "number" &&
    product.discount_price < product.price
  ) {
    return product.discount_price;
  }
  if (typeof product?.price === "number") return product.price;
  if (typeof product?.sale_price_paise === "number") {
    return product.sale_price_paise / 100;
  }
  if (typeof product?.price_paise === "number") {
    return product.price_paise / 100;
  }
  return 0;
};

const resolveAvailableSizes = (product, item) => {
  if (Array.isArray(product?.sizes) && product.sizes.length > 0) {
    return product.sizes;
  }
  if (
    Array.isArray(product?.available_sizes) &&
    product.available_sizes.length > 0
  ) {
    return product.available_sizes;
  }
  if (Array.isArray(product?.shoe_sizes) && product.shoe_sizes.length > 0) {
    return product.shoe_sizes;
  }
  if (Array.isArray(item?.sizes) && item.sizes.length > 0) {
    return item.sizes;
  }
  return [];
};

const Wishlist = () => {
  const [items, setItems] = useState([]);
  const [selectedSizes, setSelectedSizes] = useState({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadWishlist = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await axiosClient.get("/wishlist");
      const root = data?.data || data || {};
      const list = Array.isArray(root.items)
        ? root.items
        : Array.isArray(root.wishlist?.items)
        ? root.wishlist.items
        : Array.isArray(root.wishlist)
        ? root.wishlist
        : Array.isArray(root)
        ? root
        : [];
      setItems(list);
    } catch (err) {
      if (err.response?.status !== 404) {
        setError(err.response?.data?.message || "Failed to load wishlist.");
      }
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadWishlist();
  }, [loadWishlist]);

  const handleSizeSelect = (productId, size) => {
    setSelectedSizes((prev) => ({
      ...prev,
      [productId]: size,
    }));
    setError("");
    setNotice("");
  };

  const handleRemove = async (productId) => {
    setError("");
    setNotice("");
    setBusyId(productId);
    try {
      await axiosClient.delete(`/wishlist/${productId}`);
      setItems((prev) =>
        prev.filter((it) => {
          const p = it.product_id || it.product || it;
          return (p._id || p.id) !== productId;
        })
      );
      setNotice("Removed from wishlist.");
    } catch (err) {
      setError(
        err.response?.data?.message || "Could not remove item from wishlist."
      );
    } finally {
      setBusyId("");
    }
  };

  const handleMoveToCart = async (item) => {
    const product = item.product_id || item.product || item;
    const productId = product._id || product.id;
    const sizes = resolveAvailableSizes(product, item);
    const chosenSize = selectedSizes[productId] || item.shoe_size || "";

    setError("");
    setNotice("");

    if (sizes.length > 0 && !chosenSize) {
      setError(
        `Please select a size for ${product.name || "this item"} before adding to bag.`
      );
      return;
    }

    setBusyId(productId);
    try {
      await axiosClient.post("/cart/items", {
        product_id: productId,
        quantity: 1,
        ...(chosenSize ? { shoe_size: chosenSize } : {}),
      });

      notifyBagUpdated();
      setNotice(
        `${product.name || "Item"}${
          chosenSize ? ` (Size: ${chosenSize})` : ""
        } added to bag.`
      );
    } catch (err) {
      setError(err.response?.data?.message || "Could not add item to bag.");
    } finally {
      setBusyId("");
    }
  };

  return (
    <div className="max-w-[1240px] mx-auto px-5 lg:px-12 pt-4 pb-16 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-widest text-lime-bright">
            Saved Gear
          </p>
          <h1 className="text-3xl font-extrabold text-white tracking-tight mt-0.5">
            My Wishlist ({items.length})
          </h1>
        </div>
        <Link
          to="/shop"
          className="px-4 py-2 rounded-full bg-surface-card hover:bg-surface-high border border-card-border text-xs font-bold uppercase tracking-wider text-neutral-200"
        >
          + Browse Gear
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
        <div className="py-16 text-center font-mono text-xs text-neutral-400">
          LOADING WISHLIST...
        </div>
      ) : items.length === 0 ? (
        <div className="p-12 rounded-2xl bg-surface-card border border-card-border text-center space-y-4">
          <p className="text-neutral-400">Your wishlist is empty.</p>
          <Link
            to="/shop"
            className="inline-block px-6 py-3 rounded-full bg-lime text-on-lime font-extrabold text-xs uppercase tracking-wider"
          >
            Explore Court Gear →
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {items.map((item, idx) => {
            const product = item.product_id || item.product || item;
            const productId = product._id || product.id || `wish-${idx}`;
            const image = product.image || product.images?.[0] || "";
            const price = resolveProductPrice(product);
            const sizes = resolveAvailableSizes(product, item);
            const activeSize =
              selectedSizes[productId] || item.shoe_size || "";
            const isBusy = busyId === productId;
            const outOfStock =
              product.is_available === false ||
              (typeof product.stock === "number" && product.stock <= 0);

            return (
              <div
                key={productId}
                className="p-5 rounded-2xl bg-surface-card border border-card-border flex flex-col gap-4"
              >
                <div className="flex items-start gap-4">
                  {image ? (
                    <img
                      src={image}
                      alt={product.name || "Court Gear"}
                      className="w-20 h-20 rounded-xl object-cover bg-obsidian border border-card-border shrink-0"
                    />
                  ) : (
                    <div className="w-20 h-20 rounded-xl bg-obsidian border border-card-border flex items-center justify-center text-neutral-500 text-xs font-mono shrink-0">
                      NO IMG
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <Link
                      to={`/products/${productId}`}
                      className="font-bold text-white hover:text-lime-bright line-clamp-2"
                    >
                      {product.name || "Court Gear"}
                    </Link>
                    {product.brand && (
                      <p className="text-[11px] font-mono text-neutral-400 mt-0.5 uppercase">
                        {product.brand}
                      </p>
                    )}
                    <p className="text-sm font-mono font-extrabold text-lime-bright mt-1.5">
                      {formatRupees(price)}
                    </p>
                  </div>
                </div>

                {sizes.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-mono">
                      <span className="text-neutral-400 uppercase">
                        Select Size
                      </span>
                      {activeSize && (
                        <span className="text-lime-bright font-bold">
                          Selected: {activeSize}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {sizes.map((size) => {
                        const isSelected = activeSize === size;
                        return (
                          <button
                            key={size}
                            type="button"
                            disabled={outOfStock || isBusy}
                            onClick={() => handleSizeSelect(productId, size)}
                            className={`px-2.5 py-1 rounded-lg border font-mono text-xs font-bold transition-colors disabled:opacity-40 ${
                              isSelected
                                ? "bg-lime text-on-lime border-lime"
                                : "bg-obsidian text-neutral-300 border-card-border hover:border-lime/60"
                            }`}
                          >
                            {size}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="mt-auto pt-2 flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isBusy || outOfStock}
                    onClick={() => handleMoveToCart(item)}
                    className="flex-1 py-2.5 rounded-full bg-lime hover:bg-lime-bright disabled:opacity-40 disabled:cursor-not-allowed text-on-lime font-extrabold text-xs uppercase tracking-wider transition-all"
                  >
                    {outOfStock
                      ? "Out of Stock"
                      : isBusy
                      ? "Adding..."
                      : "Move to Bag"}
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleRemove(productId)}
                    className="px-3.5 py-2.5 rounded-full bg-red-950/60 hover:bg-red-900/70 text-red-200 border border-red-500/30 text-[11px] font-bold uppercase disabled:opacity-40"
                  >
                    Remove
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default Wishlist;