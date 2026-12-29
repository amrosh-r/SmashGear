import React, { useState, useEffect, useCallback } from "react";
import axiosClient from "../api/axiosClient";

const OUTPUT_SIZE = 800;

const formatRupees = (val = 0) =>
  `₹${Number(val || 0).toLocaleString("en-IN", {
    maximumFractionDigits: 0,
  })}`;

const renderCroppedSquare = (src, zoom, offsetX, offsetY) =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = OUTPUT_SIZE;
      canvas.height = OUTPUT_SIZE;
      const ctx = canvas.getContext("2d");

      const baseScale = Math.max(
        OUTPUT_SIZE / img.width,
        OUTPUT_SIZE / img.height
      );
      const scale = baseScale * zoom;
      const drawW = img.width * scale;
      const drawH = img.height * scale;

      const maxPanX = Math.max(0, (drawW - OUTPUT_SIZE) / 2);
      const maxPanY = Math.max(0, (drawH - OUTPUT_SIZE) / 2);

      const dx = (OUTPUT_SIZE - drawW) / 2 + (offsetX / 100) * maxPanX;
      const dy = (OUTPUT_SIZE - drawH) / 2 + (offsetY / 100) * maxPanY;

      ctx.fillStyle = "#0e0e0e";
      ctx.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
      ctx.drawImage(img, dx, dy, drawW, drawH);

      resolve(canvas.toDataURL("image/jpeg", 0.82));
    };
    img.onerror = reject;
    img.src = src;
  });

const emptyForm = {
  name: "",
  description: "",
  category_id: "",
  brand_id: "",
  brandName: "",
  price: "",
  discount_price: "",
  stock: "10",
  shoeSizesText: "UK 6, UK 7, UK 8, UK 9, UK 10, UK 11",
  images: [],
  is_published: true,
  is_featured: false,
};

const ProductsAdmin = () => {
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [brands, setBrands] = useState([]);

  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [filterCategory, setFilterCategory] = useState("");
  const [filterBrand, setFilterBrand] = useState("");
  const [filterStatus, setFilterStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);

  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const [cropQueue, setCropQueue] = useState([]);
  const [cropZoom, setCropZoom] = useState(1.1);
  const [cropX, setCropX] = useState(0);
  const [cropY, setCropY] = useState(0);

  const activeCropSrc = cropQueue[0] || null;

  useEffect(() => {
    const loadTaxonomy = async () => {
      try {
        const [catRes, brandRes] = await Promise.all([
          axiosClient.get("/categories", {
            params: { page: 1, limit: 100, onlyActive: "true" },
          }),
          axiosClient.get("/brands", {
            params: { page: 1, limit: 100, onlyActive: "true" },
          }),
        ]);
        const cats = catRes.data?.categories || [];
        const brs = brandRes.data?.brands || [];
        setCategories(cats);
        setBrands(brs);

        setForm((prev) => ({
          ...prev,
          category_id: prev.category_id || cats[0]?._id || "",
          brand_id: prev.brand_id || brs[0]?._id || "",
          brandName: prev.brandName || brs[0]?.name || "",
        }));
      } catch {
        // Handled if dropdowns are empty
      }
    };
    loadTaxonomy();
  }, []);

  const fetchProducts = useCallback(async () => {
    setLoading(true);
    setErr("");
    try {
      const { data } = await axiosClient.get("/products", {
        params: {
          admin: "true",
          search: searchQuery || undefined,
          category: filterCategory || undefined,
          brand_id: filterBrand || undefined,
          status: filterStatus,
          page,
          limit: 8,
        },
      });
      setProducts(data?.products || []);
      setPages(data?.pages || 1);
      setTotal(data?.total || 0);
    } catch (e) {
      setErr(e.response?.data?.message || "Failed to load products.");
    } finally {
      setLoading(false);
    }
  }, [searchQuery, filterCategory, filterBrand, filterStatus, page]);

  useEffect(() => {
    fetchProducts();
  }, [fetchProducts]);

  const resetForm = () => {
    setEditingId(null);
    setCropQueue([]);
    setForm({
      ...emptyForm,
      category_id: categories[0]?._id || "",
      brand_id: brands[0]?._id || "",
      brandName: brands[0]?.name || "",
    });
  };

  const handleFilesSelected = (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;

    Promise.all(
      files.map(
        (file) =>
          new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = reject;
            reader.readAsDataURL(file);
          })
      )
    )
      .then((dataUrls) => {
        setCropQueue((prev) => [...prev, ...dataUrls]);
        setCropZoom(1.1);
        setCropX(0);
        setCropY(0);
      })
      .catch(() => setErr("Could not read one or more selected images."));

    e.target.value = "";
  };

  const handleApplyCrop = async () => {
    if (!activeCropSrc) return;
    try {
      const cropped = await renderCroppedSquare(
        activeCropSrc,
        cropZoom,
        cropX,
        cropY
      );
      setForm((prev) => ({
        ...prev,
        images: [...prev.images, cropped].slice(0, 8),
      }));
      setCropQueue((prev) => prev.slice(1));
      setCropZoom(1.1);
      setCropX(0);
      setCropY(0);
    } catch {
      setErr("Failed to crop and resize image.");
    }
  };

  const handleSkipCrop = () => {
    setCropQueue((prev) => prev.slice(1));
    setCropZoom(1.1);
    setCropX(0);
    setCropY(0);
  };

  const handleRemoveImage = (index) => {
    setForm((prev) => ({
      ...prev,
      images: prev.images.filter((_, idx) => idx !== index),
    }));
  };

  const handleBrandChange = (nextBrandId) => {
    const matched = brands.find((b) => String(b._id) === String(nextBrandId));
    setForm((prev) => ({
      ...prev,
      brand_id: nextBrandId,
      brandName: matched ? matched.name : prev.brandName,
    }));
  };

  const selectedCategoryObj = categories.find(
    (c) => String(c._id) === String(form.category_id)
  );
  const isShoeForm =
    String(selectedCategoryObj?.name || "")
      .toLowerCase()
      .includes("shoe") ||
    String(selectedCategoryObj?.slug || "")
      .toLowerCase()
      .includes("shoe") ||
    String(form.name || "")
      .toLowerCase()
      .includes("shoe");

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErr("");
    setMsg("");

    if (form.name.trim().length < 2) {
      setErr("Product name must be at least 2 characters.");
      return;
    }
    if (!form.category_id) {
      setErr("Please select a category.");
      return;
    }
    if (!form.brand_id && !form.brandName.trim()) {
      setErr("Please select a brand.");
      return;
    }
    const priceNum = Number(form.price);
    if (form.price === "" || Number.isNaN(priceNum) || priceNum < 0) {
      setErr("Please enter a valid price in ₹.");
      return;
    }

    const discountNum =
      form.discount_price === "" || form.discount_price === null
        ? null
        : Number(form.discount_price);

    if (
      discountNum !== null &&
      (Number.isNaN(discountNum) || discountNum < 0 || discountNum >= priceNum)
    ) {
      setErr("Discount price must be lower than regular price.");
      return;
    }

    const parsedSizes = String(form.shoeSizesText || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const payload = {
      name: form.name.trim(),
      description: form.description.trim(),
      category_id: form.category_id,
      ...(form.brand_id ? { brand_id: form.brand_id } : {}),
      brand: form.brandName.trim(),
      price: priceNum,
      discount_price: discountNum,
      stock: Math.max(0, Math.floor(Number(form.stock ?? 0))),
      ...(isShoeForm && parsedSizes.length > 0
        ? {
            shoe_sizes: parsedSizes,
            specs: { size_label: parsedSizes.join(", ") },
          }
        : {}),
      images: form.images,
      is_published: Boolean(form.is_published),
      is_featured: Boolean(form.is_featured),
    };

    setSaving(true);
    try {
      if (editingId) {
        await axiosClient.patch(`/products/${editingId}`, payload);
        setMsg("Product updated successfully.");
      } else {
        await axiosClient.post("/products", payload);
        setMsg("Product created successfully.");
      }
      resetForm();
      await fetchProducts();
    } catch (e) {
      setErr(e.response?.data?.message || "Failed to save product.");
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (prod) => {
    const resolvedBrandId = prod.brand_id?._id || prod.brand_id || "";
    const resolvedBrandName = prod.brand_id?.name || prod.brand || "";
    const existingSizes = Array.isArray(prod.shoe_sizes) && prod.shoe_sizes.length > 0
      ? prod.shoe_sizes.join(", ")
      : prod.specs?.size_label || "UK 6, UK 7, UK 8, UK 9, UK 10, UK 11";

    setEditingId(prod._id);
    setForm({
      name: prod.name || "",
      description: prod.description || "",
      category_id: prod.category_id?._id || prod.category_id || "",
      brand_id: resolvedBrandId,
      brandName: resolvedBrandName,
      price: prod.price ?? "",
      discount_price: prod.discount_price ?? "",
      stock: prod.stock ?? 0,
      shoeSizesText: existingSizes,
      images: Array.isArray(prod.images) ? prod.images : [],
      is_published: prod.is_published !== false,
      is_featured: Boolean(prod.is_featured),
    });
    setMsg("");
    setErr("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleTogglePublish = async (prod) => {
    setErr("");
    setMsg("");
    setBusyId(prod._id);
    try {
      const nextPublished = prod.is_published === false;
      await axiosClient.patch(`/products/${prod._id}`, {
        is_published: nextPublished,
      });
      setMsg(
        nextPublished ? "Product published to shop." : "Product unpublished."
      );
      await fetchProducts();
    } catch (e) {
      setErr(e.response?.data?.message || "Failed to update publication status.");
    } finally {
      setBusyId("");
    }
  };

  const handleSoftDelete = async (id) => {
    setErr("");
    setMsg("");
    setBusyId(id);
    try {
      await axiosClient.delete(`/products/${id}`);
      setMsg("Product soft-deleted from catalog.");
      if (editingId === id) resetForm();
      await fetchProducts();
    } catch (e) {
      setErr(e.response?.data?.message || "Failed to delete product.");
    } finally {
      setBusyId("");
    }
  };

  return (
    <div className="p-5 sm:p-8 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-widest text-lime-bright">
            Catalog &amp; Inventory
          </p>
          <h1 className="text-2xl font-extrabold text-white">
            Product Management ({total})
          </h1>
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
            placeholder="Search products..."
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

      {activeCropSrc && (
        <div className="p-5 rounded-2xl bg-surface-card border-2 border-lime/60 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-mono font-extrabold uppercase tracking-wider text-lime-bright">
              Crop &amp; Resize Image ({cropQueue.length} in queue) →{" "}
              {OUTPUT_SIZE}×{OUTPUT_SIZE}px
            </h2>
            <button
              type="button"
              onClick={handleSkipCrop}
              className="text-xs text-neutral-400 hover:text-white"
            >
              Skip Image
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-center">
            <div className="w-64 h-64 mx-auto rounded-xl overflow-hidden border border-card-border bg-obsidian">
              <img
                src={activeCropSrc}
                alt="Crop preview"
                style={{
                  transform: `translate(${cropX * 0.45}%, ${
                    cropY * 0.45
                  }%) scale(${cropZoom})`,
                }}
                className="w-full h-full object-cover transition-transform duration-75"
              />
            </div>

            <div className="space-y-3 text-xs text-neutral-300">
              <label className="block space-y-1">
                <span>Zoom ({cropZoom.toFixed(2)}×)</span>
                <input
                  type="range"
                  min="1"
                  max="2.8"
                  step="0.05"
                  value={cropZoom}
                  onChange={(e) => setCropZoom(Number(e.target.value))}
                  className="w-full accent-lime"
                />
              </label>

              <label className="block space-y-1">
                <span>Horizontal Pan ({cropX})</span>
                <input
                  type="range"
                  min="-100"
                  max="100"
                  value={cropX}
                  onChange={(e) => setCropX(Number(e.target.value))}
                  className="w-full accent-lime"
                />
              </label>

              <label className="block space-y-1">
                <span>Vertical Pan ({cropY})</span>
                <input
                  type="range"
                  min="-100"
                  max="100"
                  value={cropY}
                  onChange={(e) => setCropY(Number(e.target.value))}
                  className="w-full accent-lime"
                />
              </label>

              <button
                type="button"
                onClick={handleApplyCrop}
                className="px-5 py-2.5 rounded-full bg-lime hover:bg-lime-bright text-on-lime font-extrabold uppercase"
              >
                Crop &amp; Add Photo
              </button>
            </div>
          </div>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="p-5 rounded-2xl bg-surface-card border border-card-border space-y-4"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <input
            type="text"
            value={form.name}
            onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
            placeholder="Product name (e.g. Li-Ning G-Force 6900)"
            className="bg-obsidian text-white text-sm px-4 py-2.5 rounded-xl border border-card-border focus:outline-none focus:border-lime"
          />

          <select
            value={form.category_id}
            onChange={(e) =>
              setForm((p) => ({ ...p, category_id: e.target.value }))
            }
            className="bg-obsidian text-white text-sm px-4 py-2.5 rounded-xl border border-card-border"
          >
            <option value="">Select Category</option>
            {categories.map((c) => (
              <option key={c._id} value={c._id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={form.brand_id}
            onChange={(e) => handleBrandChange(e.target.value)}
            className="bg-obsidian text-white text-sm px-4 py-2.5 rounded-xl border border-card-border"
          >
            <option value="">Select Brand</option>
            {brands.map((b) => (
              <option key={b._id} value={b._id}>
                {b.name}
              </option>
            ))}
          </select>

          <div className="grid grid-cols-3 gap-2">
            <input
              type="number"
              min="0"
              step="0.01"
              value={form.price}
              onChange={(e) =>
                setForm((p) => ({ ...p, price: e.target.value }))
              }
              placeholder="Price ₹"
              className="bg-obsidian text-white font-mono text-xs px-3 py-2.5 rounded-xl border border-card-border"
            />
            <input
              type="number"
              min="0"
              step="0.01"
              value={form.discount_price}
              onChange={(e) =>
                setForm((p) => ({ ...p, discount_price: e.target.value }))
              }
              placeholder="Offer ₹"
              className="bg-obsidian text-white font-mono text-xs px-3 py-2.5 rounded-xl border border-card-border"
            />
            <input
              type="number"
              min="0"
              value={form.stock}
              onChange={(e) =>
                setForm((p) => ({ ...p, stock: e.target.value }))
              }
              placeholder="Stock"
              className="bg-obsidian text-white font-mono text-xs px-3 py-2.5 rounded-xl border border-card-border"
            />
          </div>
        </div>

        {isShoeForm && (
          <div className="space-y-1">
            <label className="block text-[11px] font-mono uppercase text-lime-bright">
              Shoe Sizes (Comma separated)
            </label>
            <input
              type="text"
              value={form.shoeSizesText}
              onChange={(e) =>
                setForm((p) => ({ ...p, shoeSizesText: e.target.value }))
              }
              placeholder="UK 6, UK 7, UK 8, UK 9, UK 10, UK 11"
              className="w-full bg-obsidian text-white font-mono text-xs px-4 py-2.5 rounded-xl border border-lime/40"
            />
          </div>
        )}

        <textarea
          rows={2}
          value={form.description}
          onChange={(e) =>
            setForm((p) => ({ ...p, description: e.target.value }))
          }
          placeholder="Product description..."
          className="w-full bg-obsidian text-white text-sm px-4 py-2.5 rounded-xl border border-card-border focus:outline-none focus:border-lime"
        />

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-2">
            <label className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-surface-high hover:bg-neutral-700 text-white text-xs font-bold cursor-pointer">
              <span>Upload Images (Crop &amp; Resize)</span>
              <input
                type="file"
                accept="image/*"
                multiple
                onChange={handleFilesSelected}
                className="hidden"
              />
            </label>

            {form.images.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {form.images.map((src, idx) => (
                  <div
                    key={idx}
                    className="relative w-14 h-14 rounded-lg overflow-hidden border border-card-border"
                  >
                    <img
                      src={src}
                      alt={`Product preview ${idx + 1}`}
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoveImage(idx)}
                      className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-black/80 text-white text-[10px] flex items-center justify-center"
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-2 text-xs font-bold text-neutral-200 cursor-pointer">
              <input
                type="checkbox"
                checked={form.is_published}
                onChange={(e) =>
                  setForm((p) => ({ ...p, is_published: e.target.checked }))
                }
                className="accent-lime"
              />
              <span>Published</span>
            </label>

            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-full bg-lime hover:bg-lime-bright text-on-lime text-xs font-extrabold uppercase"
            >
              {saving
                ? "Saving..."
                : editingId
                ? "Update Product"
                : "Add Product"}
            </button>

            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="px-4 py-2.5 rounded-full bg-surface-high text-neutral-300 text-xs font-bold"
              >
                Cancel
              </button>
            )}
          </div>
        </div>
      </form>

      <div className="flex flex-wrap gap-2">
        <select
          value={filterCategory}
          onChange={(e) => {
            setPage(1);
            setFilterCategory(e.target.value);
          }}
          className="bg-surface-card text-white text-xs px-3.5 py-2 rounded-full border border-card-border"
        >
          <option value="">All Categories</option>
          {categories.map((c) => (
            <option key={c._id} value={c._id}>
              {c.name}
            </option>
          ))}
        </select>

        <select
          value={filterBrand}
          onChange={(e) => {
            setPage(1);
            setFilterBrand(e.target.value);
          }}
          className="bg-surface-card text-white text-xs px-3.5 py-2 rounded-full border border-card-border"
        >
          <option value="">All Brands</option>
          {brands.map((b) => (
            <option key={b._id} value={b._id}>
              {b.name}
            </option>
          ))}
        </select>

        <select
          value={filterStatus}
          onChange={(e) => {
            setPage(1);
            setFilterStatus(e.target.value);
          }}
          className="bg-surface-card text-white text-xs px-3.5 py-2 rounded-full border border-card-border"
        >
          <option value="all">All Statuses</option>
          <option value="published">Published</option>
          <option value="unpublished">Unpublished</option>
        </select>
      </div>

      <div className="rounded-2xl bg-surface-card border border-card-border overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-obsidian text-neutral-400 text-[11px] font-mono uppercase tracking-wider">
            <tr>
              <th className="p-4">Product</th>
              <th className="p-4">Category / Brand</th>
              <th className="p-4">Price</th>
              <th className="p-4">Stock</th>
              <th className="p-4">Publication</th>
              <th className="p-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-card-border">
            {loading ? (
              <tr>
                <td
                  colSpan={6}
                  className="p-6 text-center font-mono text-xs text-neutral-400"
                >
                  LOADING PRODUCTS...
                </td>
              </tr>
            ) : products.length === 0 ? (
              <tr>
                <td
                  colSpan={6}
                  className="p-6 text-center text-xs text-neutral-400"
                >
                  No products found.
                </td>
              </tr>
            ) : (
              products.map((prod) => {
                const isPublished = prod.is_published !== false;
                const effectivePrice =
                  prod.discount_price !== null &&
                  prod.discount_price !== undefined &&
                  Number(prod.discount_price) < Number(prod.price)
                    ? Number(prod.discount_price)
                    : Number(prod.price);
                const isRowBusy = busyId === prod._id;

                return (
                  <tr key={prod._id} className="hover:bg-obsidian/40">
                    <td className="p-4 flex items-center gap-3">
                      <div className="w-11 h-11 rounded-lg bg-obsidian border border-card-border overflow-hidden shrink-0">
                        {prod.images?.[0] ? (
                          <img
                            src={prod.images[0]}
                            alt={prod.name}
                            className="w-full h-full object-cover"
                          />
                        ) : null}
                      </div>
                      <div>
                        <div className="font-bold text-white">{prod.name}</div>
                        <div className="text-[11px] font-mono text-neutral-400">
                          {prod.images?.length || 0} image(s)
                        </div>
                      </div>
                    </td>

                    <td className="p-4 text-xs text-neutral-300">
                      <div>{prod.category_id?.name || "—"}</div>
                      <div className="text-neutral-400">
                        {prod.brand_id?.name || prod.brand || "—"}
                      </div>
                    </td>

                    <td className="p-4 font-mono text-xs text-white">
                      {formatRupees(effectivePrice)}
                    </td>

                    <td className="p-4 font-mono text-xs text-neutral-200">
                      {prod.stock}
                    </td>

                    <td className="p-4">
                      <button
                        type="button"
                        disabled={isRowBusy}
                        onClick={() => handleTogglePublish(prod)}
                        className={`text-xs font-bold px-2.5 py-1 rounded-full ${
                          isPublished
                            ? "bg-lime/15 text-lime-bright"
                            : "bg-neutral-800 text-neutral-400"
                        }`}
                      >
                        {isPublished ? "Published" : "Unpublished"}
                      </button>
                    </td>

                    <td className="p-4 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        disabled={isRowBusy}
                        onClick={() => handleEdit(prod)}
                        className="px-3 py-1.5 rounded-full bg-surface-high hover:bg-neutral-700 text-white text-xs font-bold disabled:opacity-40"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={isRowBusy}
                        onClick={() => handleSoftDelete(prod._id)}
                        className="px-3 py-1.5 rounded-full bg-red-950/70 hover:bg-red-900 text-red-200 text-xs font-bold disabled:opacity-40"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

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
    </div>
  );
};

export default ProductsAdmin;