import React from "react";
import { Link } from "react-router-dom";

const Footer = () => {
  return (
    <footer className="bg-surface-card border-t border-card-border/80 mt-16">
      <div className="max-w-[1440px] mx-auto px-5 lg:px-12 py-12 grid grid-cols-1 md:grid-cols-3 gap-8">
        {/* Brand */}
        <div className="space-y-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-full bg-obsidian border border-lime/50 flex items-center justify-center">
              <span className="material-symbols-outlined text-lime text-lg">
                sports_tennis
              </span>
            </div>
            <div>
              <div className="text-lg font-extrabold tracking-tight text-white flex items-center gap-1.5">
                SmashGear
                <span className="w-2 h-2 rounded-full bg-lime inline-block" />
              </div>
              <div className="text-[9px] font-bold tracking-[0.22em] text-neutral-400 uppercase">
                PREMIUM COURT GEAR
              </div>
            </div>
          </div>
          <p className="text-xs text-neutral-400 leading-relaxed max-w-xs">
            Tournament-grade badminton rackets, court shoes, strings, and grips engineered for precision play.
          </p>
        </div>

        {/* Catalog Links */}
        <div>
          <h4 className="text-xs font-mono font-bold uppercase tracking-widest text-lime-bright mb-3">
            Court Catalog
          </h4>
          <ul className="space-y-2 text-xs text-neutral-300">
            <li><Link to="/shop?category=rackets" className="hover:text-lime-bright">Rackets</Link></li>
            <li><Link to="/shop?category=shoes" className="hover:text-lime-bright">Court Shoes</Link></li>
            <li><Link to="/shop?category=strings" className="hover:text-lime-bright">Strings &amp; Tensioning</Link></li>
            <li><Link to="/shop?category=grips" className="hover:text-lime-bright">Overgrips &amp; Accessories</Link></li>
          </ul>
        </div>

        {/* Account & Support */}
        <div>
          <h4 className="text-xs font-mono font-bold uppercase tracking-widest text-lime-bright mb-3">
            Player Terminal
          </h4>
          <ul className="space-y-2 text-xs text-neutral-300">
            <li><Link to="/orders" className="hover:text-lime-bright">My Orders</Link></li>
            <li><Link to="/wishlist" className="hover:text-lime-bright">Saved Gear Wishlist</Link></li>
            <li><Link to="/cart" className="hover:text-lime-bright">Court Bag</Link></li>
            <li><Link to="/profile" className="hover:text-lime-bright">Account &amp; Addresses</Link></li>
          </ul>
        </div>
      </div>

      <div className="border-t border-card-border/60 py-4 px-5 lg:px-12 text-center text-[11px] font-mono text-neutral-500">
        © {new Date().getFullYear()} SmashGear Court Equipment. All rights reserved.
      </div>
    </footer>
  );
};

export default Footer;