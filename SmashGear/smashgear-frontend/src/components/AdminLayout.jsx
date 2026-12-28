import React, { useState } from "react";
import { NavLink, Link, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "../context/authContext.jsx";

const ADMIN_NAV = [
  { to: "/admin/dashboard", label: "Dashboard", icon: "dashboard" },
  { to: "/admin/products", label: "Products", icon: "inventory_2" },
  { to: "/admin/categories", label: "Categories", icon: "category" },
  { to: "/admin/brands", label: "Brands", icon: "verified" },
  { to: "/admin/orders", label: "Orders", icon: "local_shipping" },
  {
    to: "/admin/returns-refunds",
    label: "Returns & Refunds",
    icon: "assignment_return",
  },
  { to: "/admin/coupons", label: "Coupons", icon: "confirmation_number" },
  { to: "/admin/users", label: "Customers", icon: "group" },
];

const AdminLayout = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = () => {
    logout();
    navigate("/login", { replace: true });
  };

  const SidebarContent = () => (
    <div className="flex flex-col h-full justify-between p-5">
      <div>
        <div className="flex items-center justify-between pb-6 mb-6 border-b border-card-border/70">
          <Link to="/admin/dashboard" className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-obsidian border border-lime/50 flex items-center justify-center">
              <span className="material-symbols-outlined text-lime text-lg">
                sports_tennis
              </span>
            </div>
            <div>
              <div className="text-lg font-extrabold text-white tracking-tight flex items-center gap-1.5">
                SmashGear
                <span className="w-1.5 h-1.5 rounded-full bg-lime" />
              </div>
              <div className="text-[9px] font-mono font-bold tracking-[0.2em] text-lime-bright uppercase">
                ADMIN CONSOLE
              </div>
            </div>
          </Link>

          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden text-neutral-400 hover:text-white p-1"
            aria-label="Close menu"
          >
            ✕
          </button>
        </div>

        <div className="text-[10px] font-mono font-bold tracking-widest text-neutral-500 uppercase px-3 mb-2.5">
          MANAGEMENT
        </div>

        <nav className="space-y-1">
          {ADMIN_NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-extrabold uppercase tracking-wider transition-all ${
                  isActive
                    ? "bg-lime text-on-lime shadow-[0_0_18px_rgba(149,225,22,0.3)]"
                    : "text-neutral-300 bg-transparent hover:bg-surface-high hover:text-white"
                }`
              }
            >
              <span className="material-symbols-outlined text-[19px]">
                {item.icon}
              </span>
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>
      </div>

      <div className="pt-5 border-t border-card-border/70 space-y-3">
        <div className="px-3 py-2.5 rounded-xl bg-obsidian border border-card-border">
          <div className="text-xs font-bold text-white truncate">
            {user?.full_name || "Admin"}
          </div>
          <div className="text-[11px] font-mono text-neutral-400 truncate">
            {user?.email || ""}
          </div>
        </div>

        <button
          type="button"
          onClick={handleLogout}
          className="flex items-center justify-center gap-2 w-full py-2.5 px-3 rounded-xl bg-red-950/60 hover:bg-red-900/70 text-red-300 border border-red-500/30 text-xs font-bold uppercase tracking-wider transition-colors"
        >
          <span className="material-symbols-outlined text-[16px]">logout</span>
          <span>Logout</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-obsidian text-[#E0E3E8] flex flex-col lg:flex-row">
      {/* Mobile Top Header */}
      <header className="lg:hidden flex items-center justify-between px-5 py-3.5 bg-surface-card border-b border-card-border sticky top-0 z-30">
        <div className="flex items-center gap-2.5">
          <span className="w-2 h-2 rounded-full bg-lime" />
          <span className="text-sm font-extrabold text-white tracking-tight">
            SmashGear Admin
          </span>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-high border border-card-border text-xs font-bold text-white"
        >
          <span className="material-symbols-outlined text-[18px]">menu</span>
          <span>Menu</span>
        </button>
      </header>

      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 bg-surface-card border-r border-card-border sticky top-0 h-screen overflow-y-auto">
        <SidebarContent />
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-black/75 backdrop-blur-sm flex"
          onClick={() => setMobileOpen(false)}
        >
          <aside
            className="w-64 bg-surface-card border-r border-card-border h-full overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <SidebarContent />
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 p-5 sm:p-6 lg:p-8 overflow-x-hidden">
        <Outlet />
      </main>
    </div>
  );
};

export default AdminLayout;