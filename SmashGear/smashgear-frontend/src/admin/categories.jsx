import React, { useState, useEffect, useCallback } from "react";
import axiosClient from "../api/axiosClient";

const CategoriesAdmin = () => {
  const [categories, setCategories] = useState([]);
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  const [form, setForm] = useState({
    name: "",
    description: "",
    is_active: true,
  });
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const fetchCategories = useCallback(async () => {
    setLoading(true);
    setErr("");
    try {
      const { data } = await axiosClient.get("/categories", {
        params: {
          search: searchQuery || undefined,
          page,
          limit: 8,
        },
      });
      setCategories(data?.categories || []);
      setPages(data?.pages || 1);
      setTotal(data?.total || 0);
    } catch (e) {
      setErr(e.response?.data?.message || "Failed to load categories.");
    } finally {
      setLoading(false);
    }
  }, [searchQuery, page]);

  useEffect(() => {
    fetchCategories();
  }, [fetchCategories]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setPage(1);
    setSearchQuery(searchInput.trim());
  };

  const handleClearSearch = () => {
    setSearchInput("");
    setSearchQuery("");
    setPage(1);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setMsg("");
    setErr("");
    if (form.name.trim().length < 2) {
      setErr("Category name must be at least 2 characters.");
      return;
    }

    setSaving(true);
    try {
      if (editingId) {
        await axiosClient.patch(`/categories/${editingId}`, form);
        setMsg("Category updated successfully.");
      } else {
        await axiosClient.post("/categories", form);
        setMsg("Category created successfully.");
      }
      setForm({ name: "", description: "", is_active: true });
      setEditingId(null);
      await fetchCategories();
    } catch (e) {
      setErr(e.response?.data?.message || "Failed to save category.");
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (category) => {
    setEditingId(category._id);
    setForm({
      name: category.name || "",
      description: category.description || "",
      is_active: Boolean(category.is_active),
    });
    setMsg("");
    setErr("");
  };

  const handleToggleActive = async (category) => {
    setMsg("");
    setErr("");
    setBusyId(category._id);
    try {
      await axiosClient.patch(`/categories/${category._id}`, {
        is_active: !category.is_active,
      });
      setMsg(
        `Category marked as ${!category.is_active ? "Active" : "Inactive"}.`
      );
      await fetchCategories();
    } catch (e) {
      setErr(e.response?.data?.message || "Failed to update category status.");
    } finally {
      setBusyId("");
    }
  };

  const handleSoftDelete = async (id) => {
    setMsg("");
    setErr("");
    setBusyId(id);
    try {
      await axiosClient.delete(`/categories/${id}`);
      setMsg("Category soft-deleted.");
      if (editingId === id) {
        setEditingId(null);
        setForm({ name: "", description: "", is_active: true });
      }
      await fetchCategories();
    } catch (e) {
      setErr(e.response?.data?.message || "Failed to delete category.");
    } finally {
      setBusyId("");
    }
  };

  return (
    <div className="p-5 sm:p-8 max-w-5xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-widest text-lime-bright">
            Taxonomy
          </p>
          <h1 className="text-2xl font-extrabold text-white">
            Category Management ({total})
          </h1>
        </div>

        <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search categories..."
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
              onClick={handleClearSearch}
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

      <form
        onSubmit={handleSubmit}
        className="p-5 rounded-2xl bg-surface-card border border-card-border grid grid-cols-1 sm:grid-cols-4 gap-3 items-center"
      >
        <input
          type="text"
          value={form.name}
          onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
          placeholder="Category name (e.g. Rackets, Shoes)"
          className="bg-obsidian text-white text-sm px-4 py-2.5 rounded-xl border border-card-border focus:outline-none focus:border-lime"
        />
        <input
          type="text"
          value={form.description}
          onChange={(e) =>
            setForm((p) => ({ ...p, description: e.target.value }))
          }
          placeholder="Short description"
          className="sm:col-span-2 bg-obsidian text-white text-sm px-4 py-2.5 rounded-xl border border-card-border focus:outline-none focus:border-lime"
        />
        <div className="flex items-center gap-2">
          <button
            type="submit"
            disabled={saving}
            className="flex-1 px-4 py-2.5 rounded-full bg-lime hover:bg-lime-bright text-on-lime text-xs font-extrabold uppercase"
          >
            {saving ? "Saving..." : editingId ? "Update" : "Add Category"}
          </button>
          {editingId && (
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setForm({ name: "", description: "", is_active: true });
              }}
              className="px-3.5 py-2.5 rounded-full bg-surface-high text-neutral-300 text-xs font-bold"
            >
              Cancel
            </button>
          )}
        </div>
      </form>

      <div className="rounded-2xl bg-surface-card border border-card-border overflow-hidden">
        <table className="w-full text-left text-sm">
          <thead className="bg-obsidian text-neutral-400 text-[11px] font-mono uppercase tracking-wider">
            <tr>
              <th className="p-4">Name</th>
              <th className="p-4">Description</th>
              <th className="p-4">Status</th>
              <th className="p-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-card-border">
            {loading ? (
              <tr>
                <td
                  colSpan={4}
                  className="p-5 text-center font-mono text-xs text-neutral-400"
                >
                  LOADING CATEGORIES...
                </td>
              </tr>
            ) : categories.length === 0 ? (
              <tr>
                <td
                  colSpan={4}
                  className="p-5 text-center text-xs text-neutral-400"
                >
                  No categories found.
                </td>
              </tr>
            ) : (
              categories.map((category) => {
                const isRowBusy = busyId === category._id;
                return (
                  <tr key={category._id} className="hover:bg-obsidian/40">
                    <td className="p-4 font-bold text-white">
                      {category.name}
                    </td>
                    <td className="p-4 text-neutral-400">
                      {category.description || "—"}
                    </td>
                    <td className="p-4">
                      <button
                        type="button"
                        disabled={isRowBusy}
                        onClick={() => handleToggleActive(category)}
                        className={`text-xs font-bold px-2.5 py-1 rounded-full ${
                          category.is_active
                            ? "bg-lime/15 text-lime-bright"
                            : "bg-neutral-800 text-neutral-400"
                        }`}
                      >
                        {category.is_active ? "Active" : "Inactive"}
                      </button>
                    </td>
                    <td className="p-4 text-right space-x-2">
                      <button
                        type="button"
                        disabled={isRowBusy}
                        onClick={() => handleEdit(category)}
                        className="px-3 py-1.5 rounded-full bg-surface-high hover:bg-neutral-700 text-white text-xs font-bold disabled:opacity-40"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={isRowBusy}
                        onClick={() => handleSoftDelete(category._id)}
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

export default CategoriesAdmin;