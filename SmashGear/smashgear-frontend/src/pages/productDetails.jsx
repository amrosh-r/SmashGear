import React, { useState, useEffect, useCallback } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import axiosClient from "../api/axiosClient";
import { useAuth } from "../context/authContext";
import Navbar from "../components/Navbar";

const MAX_QTY = 10;
const DEFAULT_SHOE_SIZES = ["UK 6", "UK 7", "UK 8", "UK 9", "UK 10", "UK 11"];

const formatRupees = (val = 0) =>
  `₹${Number(val || 0).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;

const extractProductsArray = (payload) => {
  const root = payload?.data || payload || {};
  const list =
    root.products ||
    root.wishlist?.products ||
    root.items ||
    root.wishlist?.items ||
    [];
  if (!Array.isArray(list)) return [];
  return list.map((entry) => entry?.product_id || entry?.product || entry);
};

const isShoeProduct = (prod) => {
  if (!prod) return false;
  const catName = String(prod.category_id?.name || prod.category || "").toLowerCase();
  const catSlug = String(prod.category_id?.slug || "").toLowerCase();
  const prodName = String(prod.name || "").toLowerCase();
  const hasShoeSizes =
    Array.isArray(prod.shoe_sizes) && prod.shoe_sizes.length > 0;
  const hasSizeLabel = Boolean(prod.specs?.size_label);

  return (
    hasShoeSizes ||
    hasSizeLabel ||
    catName.includes("shoe") ||
    catSlug.includes("shoe") ||
    prodName.includes("shoe") ||
    catName.includes("footwear")
  );
};

const resolveShoeSizes = (prod) => {
  if (Array.isArray(prod?.shoe_sizes) && prod.shoe_sizes.length > 0) {
    return prod.shoe_sizes;
  }
  if (prod?.specs?.size_label) {
    const parsed = String(prod.specs.size_label)
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (parsed.length > 0) return parsed;
  }
  return DEFAULT_SHOE_SIZES;
};

const ProductDetails = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();

  const [product, setProduct] = useState(null);
  const [related, setRelated] = useState([]);
  const [selectedImageIdx, setSelectedImageIdx] = useState(0);
  const [zoomActive, setZoomActive] = useState(false);
  const [zoomOrigin, setZoomOrigin] = useState({ x: 50, y: 50 });

  const [quantity, setQuantity] = useState(1);
  const [selectedShoeSize, setSelectedShoeSize] = useState("");
  const [stringTension, setStringTension] = useState("");
  const [isWishlisted, setIsWishlisted] = useState(false);

  const [loading, setLoading] = useState(true);
  const [unavailableMsg, setUnavailableMsg] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const loadProduct = useCallback(async () => {
    setLoading(true);
    setUnavailableMsg("");
    setError("");
    setSelectedImageIdx(0);
    setQuantity(1);
    setSelectedShoeSize("");

    try {
      const { data } = await axiosClient.get(`/products/${id}`);
      const prod = data?.product || data?.data?.product || null;
      if (!prod) {
        setUnavailableMsg("This product is currently unavailable.");
        return;
      }
      setProduct(prod);
      setRelated(Array.isArray(data?.related) ? data.related : []);
    } catch (err) {
      setUnavailableMsg(
        err.response?.data?.message ||
          "This product is unavailable or has been removed."
      );
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadProduct();
  }, [loadProduct]);

  useEffect(() => {
    if (!unavailableMsg) return;
    const timer = setTimeout(() => {
      navigate("/shop", { replace: true });
    }, 2800);
    return () => clearTimeout(timer);
  }, [unavailableMsg, navigate]);

  useEffect(() => {
    if (!isAuthenticated || !product?._id) {
      setIsWishlisted(false);
      return;
    }
    axiosClient
      .get("/wishlist")
      .then(({ data }) => {
        const list = extractProductsArray(data);
        setIsWishlisted(
          list.some(
            (item) => String(item?._id || item) === String(product._id)
          )
        );
      })
      .catch(() => setIsWishlisted(false));
  }, [isAuthenticated, product?._id]);

  const handleMouseMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(
      0,
      Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)
    );
    const y = Math.max(
      0,
      Math.min(100, ((e.clientY - rect.top) / rect.height) * 100)
    );
    setZoomOrigin({ x, y });
  };

  const handleToggleWishlist = async () => {
    setNotice("");
    setError("");
    if (!isAuthenticated) {
      setError("Please sign in to save items to your wishlist.");
      return;
    }
    if (!product?._id) return;

    setSubmitting(true);
    try {
      const { data } = await axiosClient.post("/wishlist/toggle", {
        product_id: product._id,
      });
      const added = Boolean(data?.added ?? data?.data?.added);
      setIsWishlisted(added);
      setNotice(
        data?.message ||
          data?.data?.message ||
          (added ? "Added to wishlist." : "Removed from wishlist.")
      );
    } catch (err) {
      setError(err.response?.data?.message || "Could not update wishlist.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddToCart = async () => {
    setNotice("");
    setError("");
    if (!isAuthenticated) {
      setError("Please sign in to add products to your cart.");
      return;
    }
    if (!product || Number(product.stock || 0) < 1) {
      setError("This product is currently out of stock.");
      return;
    }

    const requiresShoeSize = isShoeProduct(product);
    if (requiresShoeSize && !selectedShoeSize) {
      setError("Please select a shoe size before adding to cart.");
      return;
    }

    const maxAllowed = Math.min(MAX_QTY, Number(product.stock || 0));
    if (quantity < 1 || quantity > maxAllowed) {
      setError(`Select a quantity between 1 and ${maxAllowed}.`);
      return;
    }

    const maxTension = Number(product.specs?.max_tension_lbs || 0);
    const parsedTension = stringTension !== "" ? Number(stringTension) : null;
    if (parsedTension !== null && maxTension > 0 && parsedTension > maxTension) {
      setError(`Tension cannot exceed ${maxTension} lbs for this racket.`);
      return;
    }

    setSubmitting(true);
    try {
      await axiosClient.post("/cart/items", {
        product_id: product._id,
        quantity,
        ...(requiresShoeSize ? { shoe_size: selectedShoeSize } : {}),
        ...(parsedTension !== null ? { string_tension_lbs: parsedTension } : {}),
      });
      setIsWishlisted(false);
      window.dispatchEvent(new Event("smashgear:bag-updated"));
      setNotice(
        requiresShoeSize
          ? `Added ${quantity} × "${product.name}" (${selectedShoeSize}) to cart.`
          : `Added ${quantity} × "${product.name}" to cart.`
      );
    } catch (err) {
      setError(err.response?.data?.message || "Could not add item to cart.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-obsidian text-white pt-24 pb-16">
        <Navbar />
        <div className="max-w-6xl mx-auto px-5 py-20 text-center font-mono text-xs text-neutral-400">
          LOADING PRODUCT DETAILS...
        </div>
      </div>
    );
  }

  if (unavailableMsg || !product) {
    return (
      <div className="min-h-screen bg-obsidian text-white pt-24 pb-16">
        <Navbar />
        <div className="max-w-xl mx-auto px-5 py-16 text-center rounded-2xl bg-surface-card border border-card-border space-y-4">
          <h1 className="text-2xl font-extrabold text-white">
            Product Unavailable
          </h1>
          <p className="text-sm text-neutral-400">
            {unavailableMsg || "This item is no longer available."}
          </p>
          <p className="text-xs font-mono text-lime-bright">
            Redirecting to Shop...
          </p>
          <button
            type="button"
            onClick={() => navigate("/shop", { replace: true })}
            className="px-5 py-2.5 rounded-full bg-lime text-on-lime text-xs font-extrabold uppercase"
          >
            Back to Shop Now
          </button>
        </div>
      </div>
    );
  }

  const images = Array.isArray(product.images) ? product.images : [];
  const activeImage = images[selectedImageIdx] || images[0] || "";
  const stockCount = Math.max(0, Number(product.stock || 0));
  const maxSelectableQty = Math.min(MAX_QTY, stockCount);
  const shoeMode = isShoeProduct(product);
  const shoeSizes = shoeMode ? resolveShoeSizes(product) : [];

  const basePrice = Number(product.price || 0);
  const hasDiscount =
    product.discount_price !== null &&
    product.discount_price !== undefined &&
    Number(product.discount_price) < basePrice;
  const finalPrice = hasDiscount ? Number(product.discount_price) : basePrice;
  const discountPercent = hasDiscount
    ? Math.round(((basePrice - finalPrice) / basePrice) * 100)
    : 0;

  const specEntries = [
    ["Weight Class", product.specs?.weight_class],
    ["Grip Size", product.specs?.grip_size],
    ["Balance", product.specs?.balance],
    ["Flex", product.specs?.flex],
    [
      "Max Tension",
      product.specs?.max_tension_lbs ? `${product.specs.max_tension_lbs} lbs` : "",
    ],
    ["Material", product.specs?.material],
    ["Size", selectedShoeSize || product.specs?.size_label],
  ].filter(([, val]) => Boolean(val));

  return (
    <div className="min-h-screen bg-obsidian text-white pt-24 pb-16">
      <Navbar />

      <div className="max-w-6xl mx-auto px-5 lg:px-8 space-y-10">
        {/* Breadcrumbs */}
        <nav className="flex flex-wrap items-center gap-2 text-xs font-mono text-neutral-400">
          <Link to="/" className="hover:text-white">
            Home
          </Link>
          <span>/</span>
          <Link to="/shop" className="hover:text-white">
            Shop
          </Link>
          {product.category_id?.name && (
            <>
              <span>/</span>
              <Link
                to={`/shop?category=${encodeURIComponent(
                  product.category_id.slug || product.category_id._id
                )}`}
                className="hover:text-white"
              >
                {product.category_id.name}
              </Link>
            </>
          )}
          <span>/</span>
          <span className="text-lime-bright truncate max-w-[220px]">
            {product.name}
          </span>
        </nav>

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

        {/* Main Product Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* Image Gallery with Hover Zoom */}
          <div className="space-y-3">
            <div
              onMouseEnter={() => activeImage && setZoomActive(true)}
              onMouseLeave={() => setZoomActive(false)}
              onMouseMove={handleMouseMove}
              className="aspect-square rounded-2xl bg-surface-card border border-card-border overflow-hidden relative cursor-zoom-in"
            >
              {activeImage ? (
                <img
                  src={activeImage}
                  alt={product.name}
                  style={{
                    transformOrigin: `${zoomOrigin.x}% ${zoomOrigin.y}%`,
                    transform: zoomActive ? "scale(2)" : "scale(1)",
                  }}
                  className="w-full h-full object-cover transition-transform duration-150"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center font-mono text-xs text-neutral-500">
                  NO IMAGE AVAILABLE
                </div>
              )}
            </div>

            {images.length > 1 && (
              <div className="flex gap-2.5 overflow-x-auto pb-1">
                {images.map((imgUrl, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setSelectedImageIdx(idx)}
                    className={`w-16 h-16 rounded-xl overflow-hidden border shrink-0 ${
                      idx === selectedImageIdx
                        ? "border-lime ring-2 ring-lime/30"
                        : "border-card-border opacity-70 hover:opacity-100"
                    }`}
                  >
                    <img
                      src={imgUrl}
                      alt={`${product.name} view ${idx + 1}`}
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Product Info & Actions */}
          <div className="space-y-5">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-lime-bright">
                <span>{product.brand || "SMASHGEAR"}</span>
                {product.category_id?.name && (
                  <>
                    <span className="text-neutral-600">•</span>
                    <span className="text-neutral-400">
                      {product.category_id.name}
                    </span>
                  </>
                )}
              </div>

              <h1 className="text-3xl font-extrabold text-white tracking-tight">
                {product.name}
              </h1>
            </div>

            {/* Price & Discount */}
            <div className="flex flex-wrap items-baseline gap-3">
              <span className="text-3xl font-mono font-extrabold text-white">
                {formatRupees(finalPrice)}
              </span>
              {hasDiscount && (
                <>
                  <span className="text-base font-mono line-through text-neutral-500">
                    {formatRupees(basePrice)}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-lime/15 text-lime-bright text-xs font-bold">
                    {discountPercent}% OFF
                  </span>
                </>
              )}
            </div>

            {/* Stock Status */}
            <div>
              {stockCount < 1 ? (
                <span className="inline-block px-3 py-1 rounded-full bg-red-950/70 border border-red-500/40 text-red-200 text-xs font-bold">
                  Out of Stock
                </span>
              ) : stockCount <= 5 ? (
                <span className="inline-block px-3 py-1 rounded-full bg-amber-950/70 border border-amber-500/40 text-amber-200 text-xs font-bold">
                  Low Stock — Only {stockCount} left
                </span>
              ) : (
                <span className="inline-block px-3 py-1 rounded-full bg-lime/15 border border-lime/30 text-lime-bright text-xs font-bold">
                  In Stock ({stockCount} available)
                </span>
              )}
            </div>

            <p className="text-sm text-neutral-300 leading-relaxed">
              {product.description ||
                "Court-ready sports equipment from SmashGear."}
            </p>

            {/* Mandatory Shoe Size Selector */}
            {shoeMode && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-[11px] font-mono uppercase tracking-wider text-lime-bright font-bold">
                    Select Shoe Size *
                  </label>
                  {!selectedShoeSize && (
                    <span className="text-[11px] font-mono text-amber-300">
                      Required before adding to cart
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {shoeSizes.map((sz) => {
                    const active = selectedShoeSize === sz;
                    return (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => {
                          setSelectedShoeSize(sz);
                          setError("");
                        }}
                        className={`px-3.5 py-2 rounded-xl font-mono text-xs font-bold border transition-all ${
                          active
                            ? "bg-lime text-on-lime border-lime shadow-[0_0_14px_rgba(163,230,53,0.3)]"
                            : "bg-surface-card text-neutral-200 border-card-border hover:border-lime/60"
                        }`}
                      >
                        {sz}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Optional String Tension Input for Rackets */}
            {Number(product.specs?.max_tension_lbs || 0) > 0 && (
              <div className="space-y-1">
                <label className="block text-[11px] font-mono uppercase text-neutral-400">
                  String Tension (lbs, Max {product.specs.max_tension_lbs} lbs)
                </label>
                <input
                  type="number"
                  min="15"
                  max={product.specs.max_tension_lbs}
                  value={stringTension}
                  onChange={(e) => setStringTension(e.target.value)}
                  placeholder="Optional (e.g. 26)"
                  className="w-44 bg-surface-card text-white font-mono text-xs px-3.5 py-2 rounded-xl border border-card-border"
                />
              </div>
            )}

            {/* Quantity & Buttons */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <div className="flex items-center rounded-full bg-surface-card border border-card-border">
                <button
                  type="button"
                  disabled={stockCount < 1 || quantity <= 1}
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="w-9 h-9 text-white font-bold disabled:opacity-40"
                >
                  −
                </button>
                <span className="px-3 font-mono text-sm font-bold">
                  {stockCount < 1 ? 0 : quantity}
                </span>
                <button
                  type="button"
                  disabled={stockCount < 1 || quantity >= maxSelectableQty}
                  onClick={() =>
                    setQuantity((q) => Math.min(maxSelectableQty, q + 1))
                  }
                  className="w-9 h-9 text-white font-bold disabled:opacity-40"
                >
                  +
                </button>
              </div>

              <button
                type="button"
                disabled={stockCount < 1 || submitting}
                onClick={handleAddToCart}
                className="flex-1 min-w-[160px] py-3 px-6 rounded-full bg-lime hover:bg-lime-bright disabled:opacity-40 text-on-lime text-xs font-extrabold uppercase tracking-wider"
              >
                {stockCount < 1
                  ? "Out of Stock"
                  : submitting
                  ? "Adding..."
                  : "Add to Cart"}
              </button>

              <button
                type="button"
                disabled={submitting}
                onClick={handleToggleWishlist}
                className={`py-3 px-4 rounded-full border text-xs font-bold flex items-center gap-1.5 ${
                  isWishlisted
                    ? "bg-lime/15 border-lime text-lime-bright"
                    : "bg-surface-card border-card-border text-neutral-200 hover:text-white"
                }`}
              >
                <span className="material-symbols-outlined text-[18px]">
                  favorite
                </span>
                <span>{isWishlisted ? "Wishlisted" : "Wishlist"}</span>
              </button>
            </div>

            {/* Product Specs / Highlights */}
            {specEntries.length > 0 && (
              <div className="p-4 rounded-2xl bg-surface-card border border-card-border space-y-2.5">
                <h2 className="text-xs font-mono uppercase tracking-wider text-neutral-400">
                  Specifications &amp; Highlights
                </h2>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  {specEntries.map(([label, val]) => (
                    <div
                      key={label}
                      className="flex items-center justify-between px-3 py-2 rounded-xl bg-obsidian border border-card-border/60"
                    >
                      <span className="text-neutral-400">{label}</span>
                      <span className="font-mono font-bold text-white">
                        {val}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Related Products */}
        {related.length > 0 && (
          <div className="space-y-4 pt-6 border-t border-card-border">
            <h2 className="text-xl font-extrabold text-white">
              Related Gear
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {related.map((rel) => {
                const relPrice =
                  rel.discount_price !== null &&
                  rel.discount_price !== undefined &&
                  Number(rel.discount_price) < Number(rel.price)
                    ? Number(rel.discount_price)
                    : Number(rel.price);

                return (
                  <Link
                    key={rel._id}
                    to={`/products/${rel._id}`}
                    className="p-3.5 rounded-2xl bg-surface-card border border-card-border hover:border-lime/50 transition-colors block space-y-2.5"
                  >
                    <div className="aspect-square rounded-xl bg-obsidian overflow-hidden">
                      {rel.images?.[0] ? (
                        <img
                          src={rel.images[0]}
                          alt={rel.name}
                          className="w-full h-full object-cover"
                        />
                      ) : null}
                    </div>
                    <div className="text-[10px] font-mono uppercase text-lime-bright">
                      {rel.brand || "SMASHGEAR"}
                    </div>
                    <div className="font-bold text-sm text-white line-clamp-1">
                      {rel.name}
                    </div>
                    <div className="font-mono text-xs font-bold text-neutral-200">
                      {formatRupees(relPrice)}
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default ProductDetails;