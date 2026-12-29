import React, { useState, useEffect, useCallback, useMemo } from "react";
import axiosClient from "../api/axiosClient";

const Users = () => {
  const [users, setUsers] = useState([]);
  const [selectedUser, setSelectedUser] = useState(null);
  const [blockModal, setBlockModal] = useState({
    open: false,
    user: null,
    nextBlocked: true,
    reason: "Policy violation",
  });
  const [searchInput, setSearchInput] = useState("");
  const [activeSearch, setActiveSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalUsers, setTotalUsers] = useState(0);
  const [loading, setLoading] = useState(true);
  const [actionId, setActionId] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const limit = 8;

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await axiosClient.get("/users", {
        params: {
          page,
          limit,
          ...(activeSearch ? { search: activeSearch } : {}),
          ...(roleFilter ? { role: roleFilter } : {}),
          ...(statusFilter ? { status: statusFilter } : {}),
        },
      });

      const list = data?.users || data?.data?.users || [];
      setUsers(Array.isArray(list) ? list : []);
      setTotalUsers(data?.total ?? data?.data?.total ?? list.length ?? 0);
      setTotalPages(Math.max(1, data?.pages ?? data?.data?.pages ?? 1));
    } catch (err) {
      setError(err.response?.data?.message || "Failed to load users.");
    } finally {
      setLoading(false);
    }
  }, [page, activeSearch, roleFilter, statusFilter]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const getUserState = (u) => {
    const normalizedStatus = String(u.status || "").toUpperCase();
    const isBlocked = Boolean(u.is_blocked || normalizedStatus === "BLOCKED");
    const isInactive = Boolean(
      !isBlocked && (normalizedStatus === "INACTIVE" || u.is_active === false)
    );
    return {
      isBlocked,
      isInactive,
      label: isBlocked ? "Blocked" : isInactive ? "Inactive" : "Active",
    };
  };

  const counts = useMemo(() => {
    let active = 0;
    let blocked = 0;
    let inactive = 0;

    for (const u of users) {
      const state = getUserState(u);
      if (state.isBlocked) blocked += 1;
      else if (state.isInactive) inactive += 1;
      else active += 1;
    }

    return { active, blocked, inactive };
  }, [users]);

  const displayedUsers = useMemo(() => {
    return users.filter((u) => {
      const normalizedRole = String(u.role || "").toUpperCase();
      if (roleFilter && normalizedRole !== roleFilter) {
        return false;
      }

      const state = getUserState(u);
      if (statusFilter === "BLOCKED") return state.isBlocked;
      if (statusFilter === "INACTIVE") return state.isInactive;
      if (statusFilter === "ACTIVE") return !state.isBlocked && !state.isInactive;
      return true;
    });
  }, [users, roleFilter, statusFilter]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setPage(1);
    setActiveSearch(searchInput.trim());
  };

  const handleClearFilters = () => {
    setSearchInput("");
    setActiveSearch("");
    setRoleFilter("");
    setStatusFilter("");
    setPage(1);
  };

  const openBlockModal = (e, targetUser) => {
    e.stopPropagation();
    const nextBlocked = !targetUser.is_blocked;
    setBlockModal({
      open: true,
      user: targetUser,
      nextBlocked,
      reason: nextBlocked ? "Policy violation" : "",
    });
  };

  const closeBlockModal = () => {
    if (actionId) return;
    setBlockModal({
      open: false,
      user: null,
      nextBlocked: true,
      reason: "Policy violation",
    });
  };

  const handleConfirmBlockAction = async (e) => {
    e.preventDefault();
    if (!blockModal.user) return;

    const targetUser = blockModal.user;
    const userId = targetUser.id || targetUser._id;
    const nextBlocked = blockModal.nextBlocked;
    const reason = nextBlocked
      ? blockModal.reason.trim() || "Blocked by administrator."
      : undefined;

    setActionId(userId);
    setError("");
    setNotice("");
    try {
      const { data } = await axiosClient.patch(`/users/${userId}/block`, {
        is_blocked: nextBlocked,
        ...(reason ? { reason } : {}),
      });
      setNotice(
        data.message || (nextBlocked ? "User blocked." : "User unblocked.")
      );
      if (
        selectedUser &&
        (selectedUser.id || selectedUser._id) === userId
      ) {
        setSelectedUser({
          ...selectedUser,
          is_blocked: nextBlocked,
          blocked_reason: nextBlocked ? reason : null,
        });
      }
      setBlockModal({
        open: false,
        user: null,
        nextBlocked: true,
        reason: "Policy violation",
      });
      await fetchUsers();
    } catch (err) {
      setError(err.response?.data?.message || "Failed to update user status.");
    } finally {
      setActionId(null);
    }
  };

  const selectedState = selectedUser ? getUserState(selectedUser) : null;

  return (
    <div className="space-y-6">
      <div className="p-5 sm:p-6 rounded-2xl bg-surface-card border border-card-border/90 shadow-2xl space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-card-border/60">
          <div>
            <div className="flex items-center gap-2 mb-1.5">
              <span className="w-2 h-2 rounded-full bg-lime-bright shadow-[0_0_8px_rgba(176,254,59,0.8)]" />
              <span className="text-[11px] text-lime-bright tracking-widest uppercase font-bold">
                Admin Command · Roster
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
              Registered Users Management
            </h1>
            <p className="text-xs text-neutral-400 mt-1.5">
              Click any player row to inspect account details · Total users:{" "}
              <span className="text-lime-bright font-bold font-mono">{totalUsers}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
            <span className="px-3.5 py-1.5 rounded-full bg-lime/15 border border-lime/40 text-lime-bright">
              Active · <span className="font-mono font-bold">{counts.active}</span>
            </span>
            <span className="px-3.5 py-1.5 rounded-full bg-red-950/70 border border-red-500/40 text-red-300">
              Blocked · <span className="font-mono font-bold">{counts.blocked}</span>
            </span>
            <span className="px-3.5 py-1.5 rounded-full bg-surface-high border border-card-border text-neutral-300">
              Inactive · <span className="font-mono font-bold">{counts.inactive}</span>
            </span>
          </div>
        </div>

        <form
          onSubmit={handleSearchSubmit}
          className="flex flex-wrap items-center gap-3"
        >
          <div className="relative flex-1 min-w-[230px]">
            <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-[18px] text-neutral-400 pointer-events-none">
              search
            </span>
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by name, email, or phone..."
              className="w-full pl-10 pr-4 py-2.5 bg-obsidian text-white placeholder:text-neutral-500 text-xs rounded-full border border-card-border hover:border-neutral-600 focus:outline-none focus:border-lime transition-colors"
            />
          </div>

          <select
            value={roleFilter}
            onChange={(e) => {
              setRoleFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by Type"
            className="bg-obsidian text-white text-xs font-semibold px-4 py-2.5 rounded-full border border-card-border hover:border-neutral-600 focus:outline-none focus:border-lime transition-colors cursor-pointer"
          >
            <option value="">All Roles</option>
            <option value="CUSTOMER">Customer</option>
            <option value="ADMIN">Admin</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by Status"
            className="bg-obsidian text-white text-xs font-semibold px-4 py-2.5 rounded-full border border-card-border hover:border-neutral-600 focus:outline-none focus:border-lime transition-colors cursor-pointer"
          >
            <option value="">All Statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="BLOCKED">Blocked</option>
            <option value="INACTIVE">Inactive</option>
          </select>

          <button
            type="submit"
            className="px-5 py-2.5 rounded-full bg-lime hover:bg-lime-bright text-on-lime font-extrabold text-xs tracking-wide shadow-[0_0_16px_rgba(149,225,22,0.25)] transition-all cursor-pointer"
          >
            Search
          </button>

          {(activeSearch || searchInput || roleFilter || statusFilter) && (
            <button
              type="button"
              onClick={handleClearFilters}
              className="px-4 py-2.5 rounded-full bg-surface-high hover:bg-surface-highest text-neutral-200 border border-card-border text-xs font-semibold transition-colors cursor-pointer"
            >
              Reset
            </button>
          )}
        </form>

        {error && (
          <div className="p-3.5 rounded-xl bg-red-950/60 border border-red-500/40 text-red-200 text-xs font-medium">
            {error}
          </div>
        )}
        {notice && (
          <div className="p-3.5 rounded-xl bg-lime/10 border border-lime/40 text-lime-bright text-xs font-medium">
            {notice}
          </div>
        )}

        <div className="w-full overflow-x-auto rounded-2xl border border-card-border/90 bg-obsidian/40">
          {loading ? (
            <div className="p-14 text-center text-neutral-400 font-mono text-xs tracking-wider">
              LOADING USER ROSTER...
            </div>
          ) : displayedUsers.length === 0 ? (
            <div className="p-14 text-center text-neutral-400 text-sm">
              No registered users found matching your filter.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-obsidian/90 border-b border-card-border text-[11px] font-mono uppercase tracking-wider text-neutral-400">
                  <th className="py-3 px-3 whitespace-nowrap">Player</th>
                  <th className="py-3 px-3">Email</th>
                  <th className="py-3 px-3 whitespace-nowrap">Phone</th>
                  <th className="py-3 px-3 whitespace-nowrap">Role</th>
                  <th className="py-3 px-3 whitespace-nowrap">Status</th>
                  <th className="py-3 px-3 whitespace-nowrap">Joined</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-card-border/50 bg-surface-card/70">
                {displayedUsers.map((u) => {
                  const uid = u.id || u._id;
                  const state = getUserState(u);
                  const isSelected =
                    selectedUser &&
                    (selectedUser.id || selectedUser._id) === uid;

                  return (
                    <tr
                      key={uid}
                      onClick={() => setSelectedUser(u)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? "bg-surface-high/90"
                          : "hover:bg-surface-container/80"
                      }`}
                    >
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-full bg-surface-high border border-lime/25 text-lime-bright font-bold text-xs flex items-center justify-center shrink-0">
                            {(u.full_name || "U").charAt(0).toUpperCase()}
                          </div>
                          <span className="font-bold text-white text-xs sm:text-sm">
                            {u.full_name}
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-neutral-300 text-xs lowercase break-all max-w-[200px]">
                        {u.email ? u.email.toLowerCase() : "—"}
                      </td>
                      <td className="py-3.5 px-3 text-neutral-300 font-mono text-xs whitespace-nowrap">
                        {u.phone || "—"}
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded-full bg-surface-high border border-card-border/70 text-neutral-200 font-mono text-[10px] font-bold uppercase">
                          {u.role}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        {state.isBlocked ? (
                          <span
                            title={u.blocked_reason || "Blocked"}
                            className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-red-950/80 border border-red-500/40 text-red-300 text-[11px] font-semibold"
                          >
                            <span className="w-1.5 h-1.5 rounded-full bg-red-400" />
                            Blocked
                          </span>
                        ) : state.isInactive ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-surface-high border border-card-border text-neutral-300 text-[11px] font-semibold">
                            <span className="w-1.5 h-1.5 rounded-full bg-neutral-400" />
                            Inactive
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-lime/15 border border-lime/40 text-lime-bright text-[11px] font-semibold">
                            <span className="w-1.5 h-1.5 rounded-full bg-lime-bright" />
                            Active
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-3 text-neutral-400 font-mono text-xs whitespace-nowrap">
                        {u.created_at
                          ? new Date(u.created_at).toLocaleDateString("en-IN")
                          : "—"}
                      </td>
                      <td className="py-3.5 px-3 text-right whitespace-nowrap">
                        {u.role === "ADMIN" ? (
                          <span className="px-2.5 py-1 rounded-full bg-obsidian/70 border border-card-border/60 text-[11px] font-medium text-neutral-400">
                            Protected
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={actionId === uid}
                            onClick={(e) => openBlockModal(e, u)}
                            className={`px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                              state.isBlocked
                                ? "bg-lime hover:bg-lime-bright text-on-lime"
                                : "bg-red-950/75 hover:bg-red-900 text-red-200 border border-red-500/40"
                            }`}
                          >
                            {actionId === uid
                              ? "Updating..."
                              : state.isBlocked
                              ? "Unblock"
                              : "Block"}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1 text-xs text-neutral-400">
          <span>
            Page <strong className="text-white font-mono">{page}</strong> of{" "}
            <strong className="text-white font-mono">{totalPages}</strong>
          </span>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-4 py-2 rounded-full bg-obsidian hover:bg-surface-high disabled:opacity-40 border border-card-border text-white font-semibold transition-colors cursor-pointer"
            >
              ← Prev
            </button>
            <button
              type="button"
              disabled={page >= totalPages || loading}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-4 py-2 rounded-full bg-obsidian hover:bg-surface-high disabled:opacity-40 border border-card-border text-white font-semibold transition-colors cursor-pointer"
            >
              Next →
            </button>
          </div>
        </div>
      </div>

      {blockModal.open && blockModal.user && (
        <div
          onClick={closeBlockModal}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleConfirmBlockAction}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-surface-card border border-card-border p-6 shadow-2xl space-y-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="text-[10px] font-mono uppercase tracking-widest text-lime-bright">
                  Admin Action Confirmation
                </span>
                <h2 className="text-xl font-extrabold text-white mt-0.5">
                  {blockModal.nextBlocked ? "Block User Account" : "Unblock User Account"}
                </h2>
              </div>
              <button
                type="button"
                onClick={closeBlockModal}
                className="w-8 h-8 rounded-full bg-obsidian hover:bg-surface-high border border-card-border text-neutral-400 hover:text-white text-xs font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-neutral-300 leading-relaxed">
              {blockModal.nextBlocked ? (
                <>
                  Block <strong className="text-white">{blockModal.user.full_name}</strong> (
                  <span className="font-mono text-neutral-400 lowercase">
                    {blockModal.user.email?.toLowerCase()}
                  </span>
                  )? They will lose platform access immediately.
                </>
              ) : (
                <>
                  Restore access for <strong className="text-white">{blockModal.user.full_name}</strong> (
                  <span className="font-mono text-neutral-400 lowercase">
                    {blockModal.user.email?.toLowerCase()}
                  </span>
                  )?
                </>
              )}
            </p>

            {blockModal.nextBlocked && (
              <div>
                <label className="block text-[11px] font-bold tracking-widest text-neutral-300 uppercase mb-1.5">
                  Reason (Optional)
                </label>
                <input
                  type="text"
                  value={blockModal.reason}
                  onChange={(e) =>
                    setBlockModal((prev) => ({ ...prev, reason: e.target.value }))
                  }
                  placeholder="Policy violation"
                  className="w-full bg-obsidian text-white placeholder:text-neutral-500 text-xs px-4 py-3 rounded-xl border border-card-border focus:outline-none focus:border-lime"
                />
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={closeBlockModal}
                disabled={Boolean(actionId)}
                className="px-4 py-2.5 rounded-full bg-obsidian hover:bg-surface-high border border-card-border text-xs font-semibold text-neutral-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={Boolean(actionId)}
                className={`px-5 py-2.5 rounded-full text-xs font-extrabold cursor-pointer ${
                  blockModal.nextBlocked
                    ? "bg-red-600 hover:bg-red-500 text-white"
                    : "bg-lime hover:bg-lime-bright text-on-lime"
                }`}
              >
                {actionId
                  ? "Updating..."
                  : blockModal.nextBlocked
                  ? "Confirm Block"
                  : "Confirm Unblock"}
              </button>
            </div>
          </form>
        </div>
      )}

      {selectedUser && (
        <div
          onClick={() => setSelectedUser(null)}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex justify-end"
        >
          <aside
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md h-full bg-surface-card border-l border-card-border p-6 sm:p-7 overflow-y-auto flex flex-col justify-between space-y-6 shadow-2xl"
          >
            <div className="space-y-6">
              <div className="flex items-start justify-between gap-4 border-b border-card-border pb-4">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-full bg-lime text-on-lime font-extrabold text-lg flex items-center justify-center shrink-0">
                    {(selectedUser.full_name || "U").charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <h2 className="text-xl font-extrabold text-white">
                      {selectedUser.full_name}
                    </h2>
                    <p className="text-xs font-mono text-lime-bright uppercase">
                      {selectedUser.role} · {selectedState?.label}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedUser(null)}
                  className="w-9 h-9 rounded-full bg-obsidian hover:bg-surface-high border border-card-border text-neutral-300 hover:text-white flex items-center justify-center text-xs font-bold cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <div className="space-y-3 text-xs">
                <div className="p-3.5 rounded-xl bg-obsidian border border-card-border/70 flex justify-between gap-3">
                  <span className="font-mono text-neutral-400 uppercase">Email</span>
                  <span className="text-white font-semibold break-all lowercase">
                    {selectedUser.email ? selectedUser.email.toLowerCase() : "—"}
                  </span>
                </div>

                <div className="p-3.5 rounded-xl bg-obsidian border border-card-border/70 flex justify-between gap-3">
                  <span className="font-mono text-neutral-400 uppercase">Phone</span>
                  <span className="text-white font-mono">
                    {selectedUser.phone || "—"}
                  </span>
                </div>

                <div className="p-3.5 rounded-xl bg-obsidian border border-card-border/70 flex justify-between gap-3">
                  <span className="font-mono text-neutral-400 uppercase">User ID</span>
                  <span className="text-neutral-300 font-mono break-all">
                    {selectedUser.id || selectedUser._id || "—"}
                  </span>
                </div>

                <div className="p-3.5 rounded-xl bg-obsidian border border-card-border/70 flex justify-between gap-3">
                  <span className="font-mono text-neutral-400 uppercase">Registered</span>
                  <span className="text-white font-mono">
                    {selectedUser.created_at
                      ? new Date(selectedUser.created_at).toLocaleString("en-IN")
                      : "—"}
                  </span>
                </div>

                {selectedUser.blocked_reason && (
                  <div className="p-3.5 rounded-xl bg-red-950/60 border border-red-500/40 space-y-1">
                    <span className="block font-mono text-[10px] text-red-300 uppercase">
                      Block Reason
                    </span>
                    <p className="text-red-200 text-xs">
                      {selectedUser.blocked_reason}
                    </p>
                  </div>
                )}
              </div>
            </div>

            <div className="pt-4 border-t border-card-border flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setSelectedUser(null)}
                className="px-4 py-2.5 rounded-full bg-obsidian hover:bg-surface-high border border-card-border text-xs font-semibold text-neutral-200 cursor-pointer"
              >
                Close
              </button>

              {selectedUser.role !== "ADMIN" && (
                <button
                  type="button"
                  disabled={
                    actionId === (selectedUser.id || selectedUser._id)
                  }
                  onClick={(e) => openBlockModal(e, selectedUser)}
                  className={`px-5 py-2.5 rounded-full text-xs font-extrabold cursor-pointer ${
                    selectedState?.isBlocked
                      ? "bg-lime hover:bg-lime-bright text-on-lime"
                      : "bg-red-950/80 hover:bg-red-900 text-red-200 border border-red-500/40"
                  }`}
                >
                  {selectedState?.isBlocked ? "Unblock User" : "Block User"}
                </button>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
};

export default Users;