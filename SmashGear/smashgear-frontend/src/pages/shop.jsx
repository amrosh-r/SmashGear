import React, { useState, useEffect, useCallback } from "react";
import { Link, useSearchParams } from "react-router-dom";
import axiosClient from "../api/axiosClient";
import { useAuth } from "../context/authContext";
import Navbar from "../components/Navbar";

const formatRupees = (val = 0) =>
  `₹${Number(val || 0).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;

const extractWishlistIds = (payload) => {
  const root = payload?.data || payload || {};
  const list =
    root.products ??
    root.wishlist?.products ??
    root.items ??
    root.wishlist?.items ??
    [];

  if (!Array.isArray(list)) return null;

  return list
    .map((entry) => {
      const target = entry?.product_id || entry?.product || entry;
      return target?._id ? String(target._id) : target ? String(target) : "";
    })
    .filter(Boolean);
};

const Shop = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { isAuthenticated } = useAuth();

  const initialSearch = searchParams.get("search") || "";
  const initialCategory = searchParams.get("category") || "";

  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [brands, setBrands] = useState([]);
  const [wishlistIds, setWishlistIds] = useState([]);

  const [searchInput, setSearchInput] = useState(initialSearch);
  const [searchQuery, setSearchQuery] = useState(initialSearch);
  const [categoryFilter, setCategoryFilter] = useState(initialCategory);
  const [brandFilter, setBrandFilter] = useState("");
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [sortBy, setSortBy] = useState("newest");
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);

  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const q = searchParams.get("search") || "";
    const cat = (searchParams.get("category") || "").trim();
    setSearchInput(q);
    setSearchQuery(q);

    if (!cat) {
      setCategoryFilter("");
    } else if (categories.length > 0) {
      const lowerCat = cat.toLowerCase();
      const matched = categories.find(
        (c) =>
          String(c.slug || "").toLowerCase() === lowerCat ||
          String(c.name || "").toLowerCase() === lowerCat ||
          String(c._id || "").toLowerCase() === lowerCat
      );
      setCategoryFilter(matched ? matched.slug || matched._id : cat);
    } else {
      setCategoryFilter(cat);
    }

    setPage(1);
  }, [searchParams, categories]);

  useEffect(() => {
    const loadFilters = async () => {
      try {
        const [catRes, brandRes] = await Promise.all([
          axiosClient.get("/categories", {
            params: { onlyActive: "true", limit: 100 },
          }),
          axiosClient.get("/brands", {
            params: { onlyActive: "true", limit: 100 },
          }),
        ]);
        setCategories(catRes.data?.categories || []);
        setBrands(brandRes.data?.brands || []);
      } catch {
        // Ignore filter load error
      }
    };
    loadFilters();
  }, []);

  useEffect(() => {
    if (!isAuthenticated) {
      setWishlistIds([]);
      return;
    }
    axiosClient
      .get("/wishlist")
      .then(({ data }) => {
        const ids = extractWishlistIds(data);
        setWishlistIds(Array.isArray(ids) ? ids : []);
      })
      .catch(() => setWishlistIds([]));
  }, [isAuthenticated]);

  const fetchCatalog = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await axiosClient.get("/products", {
        params: {
          search: searchQuery || undefined,
          category: categoryFilter || undefined,
          brand: brandFilter || undefined,
          min_price: minPrice !== "" ? minPrice : undefined,
          max_price: maxPrice !== "" ? maxPrice : undefined,
          sort: sortBy,
          page,
          limit: 12,
        },
      });
      setProducts(data?.products || []);
      setPages(data?.pages || 1);
      setTotal(data?.total || 0);
    } catch (e) {
      setError(e.response?.data?.message || "Failed to load products.");
    } finally {
      setLoading(false);
    }
  }, [
    searchQuery,
    categoryFilter,
    brandFilter,
    minPrice,
    maxPrice,
    sortBy,
    page,
  ]);

  useEffect(() => {
    fetchCatalog();
  }, [fetchCatalog]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    const trimmed = searchInput.trim();
    setPage(1);
    setSearchQuery(trimmed);
    const nextParams = {};
    if (trimmed) nextParams.search = trimmed;
    if (categoryFilter) nextParams.category = categoryFilter;
    setSearchParams(nextParams);
  };

  const handleClearSearch = () => {
    setSearchInput("");
    setSearchQuery("");
    setPage(1);
    const nextParams = {};
    if (categoryFilter) nextParams.category = categoryFilter;
    setSearchParams(nextParams);
  };

  const handleResetFilters = () => {
    setSearchInput("");
    setSearchQuery("");
    setCategoryFilter("");
    setBrandFilter("");
    setMinPrice("");
    setMaxPrice("");
    setSortBy("newest");
    setPage(1);
    setSearchParams({});
  };

  const handleToggleWishlist = async (productId) => {
    setNotice("");
    setError("");
    if (!isAuthenticated) {
      setError("Please sign in to save items to your wishlist.");
      return;
    }
    const targetId = String(productId);
    setBusyId(productId);
    try {
      const { data } = await axiosClient.post("/wishlist/toggle", {
        product_id: productId,
      });
      const updatedIds = extractWishlistIds(data);

      if (Array.isArray(updatedIds)) {
        setWishlistIds(updatedIds);
      } else {
        const root = data?.data || data || {};
        if (typeof root.added === "boolean") {
          setWishlistIds((prev) =>
            root.added
              ? Array.from(new Set([...prev, targetId]))
              : prev.filter((id) => id !== targetId)
          );
        } else {
          setWishlistIds((prev) =>
            prev.includes(targetId)
              ? prev.filter((id) => id !== targetId)
              : [...prev, targetId]
          );
        }
      }

      window.dispatchEvent(new Event("smashgear:wishlist-updated"));
      setNotice(data?.message || data?.data?.message || "Wishlist updated.");
    } catch (e) {
      setError(e.response?.data?.message || "Could not update wishlist.");
    } finally {
      setBusyId("");
    }
  };

  const handleAddToCart = async (product) => {
    setNotice("");
    setError("");
    if (!isAuthenticated) {
      setError("Please sign in to add gear to your court bag.");
      return;
    }
    setBusyId(product._id);
    try {
      await axiosClient.post("/cart/items", {
        product_id: product._id,
        quantity: 1,
      });
      setWishlistIds((prev) => prev.filter((id) => id !== String(product._id)));
      window.dispatchEvent(new Event("smashgear:bag-updated"));
      window.dispatchEvent(new Event("smashgear:wishlist-updated"));
      setNotice(`Added "${product.name}" to your bag.`);
    } catch (e) {
      setError(e.response?.data?.message || "Could not add item to bag.");
    } finally {
      setBusyId("");
    }
  };

  return (
    <div className="min-h-screen bg-obsidian text-white pt-24 pb-16">
      <Navbar />

      <div className="max-w-[1440px] mx-auto px-5 lg:px-12 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-widest text-lime-bright">
              Court Discovery
            </p>
            <h1 className="text-3xl font-extrabold tracking-tight">
              Shop Gear ({total})
            </h1>
          </div>

          <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search rackets, brands..."
              className="bg-surface-card text-white text-xs px-4 py-2.5 rounded-full border border-card-border focus:outline-none focus:border-lime w-56 sm:w-64"
            />
            <button
              type="submit"
              className="px-4 py-2.5 rounded-full bg-lime text-on-lime text-xs font-extrabold uppercase"
            >
              Search
            </button>
            {(searchInput || searchQuery) && (
              <button
                type="button"
                onClick={handleClearSearch}
                className="px-3.5 py-2.5 rounded-full bg-surface-high text-neutral-300 hover:text-white text-xs font-bold uppercase"
              >
                Clear
              </button>
            )}
          </form>
        </div>

        {/* Filters & Sort Bar */}
        <div className="p-4 rounded-2xl bg-surface-card border border-card-border flex flex-wrap items-center gap-3">
          <select
            value={categoryFilter}
            onChange={(e) => {
              const nextCat = e.target.value;
              setPage(1);
              setCategoryFilter(nextCat);
              const nextParams = {};
              if (searchQuery) nextParams.search = searchQuery;
              if (nextCat) nextParams.category = nextCat;
              setSearchParams(nextParams);
            }}
            className="bg-obsidian text-white text-xs px-3.5 py-2 rounded-full border border-card-border"
          >
            <option value="">All Categories</option>
            {categories.map((c) => (
              <option key={c._id} value={c.slug || c._id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={brandFilter}
            onChange={(e) => {
              setPage(1);
              setBrandFilter(e.target.value);
            }}
            className="bg-obsidian text-white text-xs px-3.5 py-2 rounded-full border border-card-border"
          >
            <option value="">All Brands</option>
            {brands.map((b) => (
              <option key={b._id} value={b.name}>
                {b.name}
              </option>
            ))}
          </select>

          <input
            type="number"
            min="0"
            value={minPrice}
            onChange={(e) => {
              setPage(1);
              setMinPrice(e.target.value);
            }}
            placeholder="Min ₹"
            className="bg-obsidian text-white font-mono text-xs px-3 py-2 rounded-full border border-card-border w-24"
          />

          <input
            type="number"
            min="0"
            value={maxPrice}
            onChange={(e) => {
              setPage(1);
              setMaxPrice(e.target.value);
            }}
            placeholder="Max ₹"
            className="bg-obsidian text-white font-mono text-xs px-3 py-2 rounded-full border border-card-border w-24"
          />

          <select
            value={sortBy}
            onChange={(e) => {
              setPage(1);
              setSortBy(e.target.value);
            }}
            className="bg-obsidian text-white text-xs px-3.5 py-2 rounded-full border border-card-border ml-auto"
          >
            <option value="newest">Sort: Newest</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
            <option value="name_asc">Name: A to Z</option>
            <option value="name_desc">Name: Z to A</option>
          </select>

          <button
            type="button"
            onClick={handleResetFilters}
            className="px-3.5 py-2 rounded-full bg-surface-high text-neutral-300 hover:text-white text-xs font-bold"
          >
            Reset
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-950/60 border border-red-500/40 text-red-200 text-xs">
            {error}
          </div>
        )}
        {notice && (
          <div className="p-3 rounded-xl bg-lime/10 border border-lime/40 text-lime-bright text-xs">
            {notice}
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="rounded-2xl bg-surface-card border border-card-border overflow-hidden animate-pulse"
              >
                <div className="aspect-square bg-obsidian/80" />
                <div className="p-4 space-y-2.5">
                  <div className="h-2.5 w-16 bg-obsidian rounded" />
                  <div className="h-4 w-3/4 bg-obsidian rounded" />
                  <div className="h-4 w-1/3 bg-obsidian rounded" />
                </div>
              </div>
            ))}
          </div>
        ) : products.length === 0 ? (
          <div className="py-16 text-center rounded-2xl bg-surface-card border border-card-border space-y-3">
            <p className="text-neutral-400 text-sm">
              No matching products found.
            </p>
            <button
              type="button"
              onClick={handleResetFilters}
              className="px-4 py-2 rounded-full bg-lime text-on-lime text-xs font-extrabold uppercase"
            >
              Clear Filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {products.map((product) => {
              const isWishlisted = wishlistIds.includes(String(product._id));
              const outOfStock = Number(product.stock || 0) < 1;
              const effectivePrice =
                product.discount_price !== null &&
                product.discount_price !== undefined &&
                Number(product.discount_price) < Number(product.price)
                  ? Number(product.discount_price)
                  : Number(product.price);

              return (
                <div
                  key={product._id}
                  className="rounded-2xl bg-surface-card border border-card-border overflow-hidden flex flex-col justify-between"
                >
                  <div>
                    <Link
                      to={`/products/${product._id}`}
                      className="block aspect-square bg-obsidian overflow-hidden"
                    >
                      {product.images?.[0] ? (
                        <img
                          src={product.images[0]}
                          alt={product.name}
                          className="w-full h-full object-cover hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-neutral-600 text-xs font-mono">
                          NO IMAGE
                        </div>
                      )}
                    </Link>

                    <div className="p-4 space-y-1.5">
                      <div className="text-[10px] font-mono uppercase tracking-wider text-lime-bright">
                        {product.brand || "SMASHGEAR"}
                      </div>
                      <Link
                        to={`/products/${product._id}`}
                        className="block font-bold text-white hover:text-lime-bright line-clamp-1"
                      >
                        {product.name}
                      </Link>
                      <div className="flex items-center gap-2 font-mono text-sm">
                        <span className="font-bold text-white">
                          {formatRupees(effectivePrice)}
                        </span>
                        {effectivePrice < Number(product.price) && (
                          <span className="text-xs line-through text-neutral-500">
                            {formatRupees(product.price)}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono text-neutral-400">
                        {outOfStock
                          ? "Out of stock"
                          : `${product.stock} in stock`}
                      </div>
                    </div>
                  </div>

                  <div className="px-4 pb-4 flex items-center gap-2">
                    <button
                      type="button"
                      disabled={outOfStock || busyId === product._id}
                      onClick={() => handleAddToCart(product)}
                      className="flex-1 py-2 px-3 rounded-full bg-lime hover:bg-lime-bright disabled:opacity-40 text-on-lime text-xs font-extrabold uppercase"
                    >
                      {outOfStock ? "Sold Out" : "Add to Bag"}
                    </button>
                    <button
                      type="button"
                      disabled={busyId === product._id}
                      onClick={() => handleToggleWishlist(product._id)}
                      aria-label="Toggle wishlist"
                      className={`w-9 h-9 rounded-full border flex items-center justify-center ${
                        isWishlisted
                          ? "bg-lime/20 border-lime text-lime-bright"
                          : "bg-obsidian border-card-border text-neutral-300 hover:text-white"
                      }`}
                    >
                      <span className="material-symbols-outlined text-[18px]">
                        favorite
                      </span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Pagination */}
        <div className="flex items-center justify-between text-xs text-neutral-400 pt-2">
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
      </div>
    </div>
  );
};

export default Shop;