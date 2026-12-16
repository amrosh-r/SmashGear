import React, { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/authContext";
import axiosClient from "../api/axiosClient";
import "../style/pagescss/home.css";

const HERO_IMG = "/images/smashgear-court.svg";

const CATEGORY_CARDS = [
  {
    title: "Rackets",
    defaultQuery: "rackets",
    keywords: ["racket"],
    unit: "Models",
    icon: "sports_tennis",
    desc: "Head-Heavy · Even-Balance · Head-Light speed frames",
  },
  {
    title: "Court Shoes",
    defaultQuery: "shoes",
    keywords: ["shoe", "footwear"],
    unit: "Models",
    icon: "steps",
    desc: "Zero-slip gum soles, lateral stability & shock absorption",
  },
  {
    title: "Strings",
    defaultQuery: "strings",
    keywords: ["string"],
    unit: "Spools",
    icon: "texture",
    desc: "0.65mm – 0.70mm high-repulsion core multifilament",
  },
  {
    title: "Grips & Overgrips",
    defaultQuery: "grips",
    keywords: ["grip"],
    unit: "Varieties",
    icon: "dry_cleaning",
    desc: "Micro-perforated polyurethane with sweat-wicking tack",
  },
];

const Home = () => {
  const { user, isAuthenticated, isAdmin } = useAuth();
  const [totalLive, setTotalLive] = useState(0);
  const [cardsData, setCardsData] = useState(
    CATEGORY_CARDS.map((c) => ({ ...c, count: 0, queryCategory: c.defaultQuery }))
  );
  const [loadingCounts, setLoadingCounts] = useState(true);

  useEffect(() => {
    const fetchLiveCounts = async () => {
      try {
        const [allRes, catRes] = await Promise.allSettled([
          axiosClient.get("/products", { params: { limit: 200 } }),
          axiosClient.get("/categories", {
            params: { onlyActive: "true", limit: 100 },
          }),
        ]);

        const prodPayload = allRes.status === "fulfilled" ? allRes.value?.data : {};
        const allProducts = Array.isArray(prodPayload)
          ? prodPayload
          : prodPayload?.products || prodPayload?.data?.products || [];

        const overallTotal = Number(
          prodPayload?.total ??
            prodPayload?.data?.total ??
            allProducts.length ??
            0
        );
        setTotalLive(overallTotal);

        const catPayload = catRes.status === "fulfilled" ? catRes.value?.data : {};
        const dbCategories = Array.isArray(catPayload)
          ? catPayload
          : catPayload?.categories || catPayload?.data?.categories || [];

        const resolvedCards = await Promise.all(
          CATEGORY_CARDS.map(async (card) => {
            const matchedCat = dbCategories.find((c) => {
              const name = String(c?.name || "").toLowerCase();
              const slug = String(c?.slug || "").toLowerCase();
              return card.keywords.some(
                (kw) => name.includes(kw) || slug.includes(kw)
              );
            });

            const queryVal = matchedCat?.slug || matchedCat?._id || card.defaultQuery;
            const linkSlug = matchedCat?.slug || card.defaultQuery;

            let apiCount = null;
            try {
              const { data } = await axiosClient.get("/products", {
                params: { category: queryVal, limit: 1 },
              });
              if (typeof data?.total === "number") {
                apiCount = data.total;
              } else if (typeof data?.data?.total === "number") {
                apiCount = data.data.total;
              }
            } catch {
              apiCount = null;
            }

            // Backend total കിട്ടാത്തപക്ഷം local products list-ൽ നിന്ന് എണ്ണുന്നു
            const localCount = allProducts.filter((item) => {
              const rawCat =
                item.category ??
                item.category_id ??
                item.categoryId ??
                item.category_slug ??
                "";

              const itemCatId =
                typeof rawCat === "object"
                  ? String(rawCat?._id || rawCat?.id || "")
                  : String(rawCat || "");

              const itemCatSlug =
                typeof rawCat === "object"
                  ? String(rawCat?.slug || "").toLowerCase()
                  : String(item.category_slug || "").toLowerCase();

              const itemCatName =
                typeof rawCat === "object"
                  ? String(rawCat?.name || "").toLowerCase()
                  : "";

              if (matchedCat?._id && itemCatId === String(matchedCat._id)) {
                return true;
              }
              if (matchedCat?.slug && itemCatSlug === String(matchedCat.slug).toLowerCase()) {
                return true;
              }

              const combined = `${itemCatId} ${itemCatSlug} ${itemCatName}`.toLowerCase();
              return card.keywords.some((kw) => combined.includes(kw));
            }).length;

            return {
              ...card,
              queryCategory: linkSlug,
              count: apiCount !== null && apiCount > 0 ? apiCount : localCount,
            };
          })
        );

        setCardsData(resolvedCards);
      } catch (err) {
        console.error("Error resolving category counts:", err);
      } finally {
        setLoadingCounts(false);
      }
    };

    fetchLiveCounts();
  }, []);

  return (
    <div className="home-page flex flex-col w-full">
      {/* Hero Banner */}
      <section className="relative w-full overflow-hidden bg-obsidian -mt-20 pt-20">
        <div className="relative w-full min-h-[640px] lg:min-h-[700px] flex items-center">
          <div
            className="absolute inset-0 bg-cover bg-center bg-no-repeat scale-105"
            style={{ backgroundImage: `url('${HERO_IMG}')` }}
          />
          <div className="absolute inset-0 bg-gradient-to-r from-obsidian via-obsidian/85 to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-t from-surface via-transparent to-obsidian/40" />
          <div className="absolute -top-32 -left-32 w-96 h-96 bg-lime-bright/10 rounded-full blur-[120px] pointer-events-none" />

          <div className="relative z-10 w-full max-w-[1440px] mx-auto px-5 lg:px-12 py-12">
            <div className="max-w-2xl flex flex-col gap-5">
              <div className="inline-flex items-center gap-2 self-start px-3.5 py-1.5 rounded-full bg-surface-high/75 backdrop-blur-md border border-card-border">
                <span className="w-2 h-2 rounded-full bg-lime-bright shadow-[0_0_10px_rgba(176,254,59,0.9)] animate-pulse" />
                <span className="text-[11px] text-lime-bright tracking-widest uppercase font-bold">
                  New Season Drop
                </span>
                <span className="text-neutral-500 text-xs">/</span>
                <span className="text-[11px] text-neutral-300 tracking-wider uppercase font-semibold">
                  Pro Tour 2026
                </span>
              </div>

              <h1 className="text-4xl sm:text-6xl font-extrabold text-white tracking-tight leading-[1.08]">
                Dominate <br />
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-white via-white to-lime-bright">
                  Every Rally.
                </span>
              </h1>

              <p className="text-base sm:text-lg text-neutral-300 max-w-xl leading-relaxed font-body">
                Pro-grade rackets, tournament court footwear, and high-tensile strings engineered for millimeter precision and explosive smash velocity.
              </p>

              <div className="flex flex-wrap items-center gap-4 pt-2">
                <Link
                  to="/shop"
                  className="inline-flex items-center justify-center gap-2 px-8 py-3.5 rounded-full bg-lime hover:bg-lime-bright text-on-lime font-extrabold text-xs tracking-wider uppercase transition-all shadow-[0_0_24px_rgba(149,225,22,0.35)] hover:shadow-[0_0_36px_rgba(176,254,59,0.6)]"
                >
                  <span>Shop Collection</span>
                  <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
                </Link>

                {!isAuthenticated ? (
                  <Link
                    to="/signup"
                    className="inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-full bg-surface-high/70 backdrop-blur-md text-white border border-card-border hover:border-lime/50 font-bold text-xs tracking-wider uppercase transition-all"
                  >
                    <span>Player Sign Up</span>
                    <span className="material-symbols-outlined text-[18px] text-lime-bright">
                      sports_tennis
                    </span>
                  </Link>
                ) : (
                  <Link
                    to={isAdmin ? "/admin/users" : "/profile"}
                    className="inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-full bg-surface-high/70 backdrop-blur-md text-white border border-card-border hover:border-lime/50 font-bold text-xs tracking-wider uppercase transition-all"
                  >
                    <span>{isAdmin ? "Manage Users" : `Profile: ${user?.full_name}`}</span>
                    <span className="material-symbols-outlined text-[18px] text-lime-bright">
                      verified_user
                    </span>
                  </Link>
                )}
              </div>

              <div className="mt-6 pt-4 border-t border-card-border/60 flex flex-wrap items-center gap-y-3 gap-x-6 text-xs text-neutral-400">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-lime-bright text-[18px]">verified</span>
                  <span className="text-white font-bold">350+</span>
                  <span>Pro Athletes</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-lime-bright text-[18px]">
                    precision_manufacturing
                  </span>
                  <span className="text-white font-bold">Same Day</span>
                  <span>Digital Stringing</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-lime-bright text-[18px]">
                    military_tech
                  </span>
                  <span className="text-white font-bold">Official</span>
                  <span>Tournament Supplier</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Category Strip */}
      <section id="categories" className="w-full bg-surface py-14 border-t border-card-border/50">
        <div className="max-w-[1440px] mx-auto px-5 lg:px-12">
          <div className="flex items-center justify-between gap-4 mb-8">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <span className="w-1.5 h-1.5 rounded-full bg-lime-bright" />
                <span className="text-[11px] text-lime-bright tracking-widest uppercase font-bold">
                  Explore by Category
                </span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
                Precision Gear for Every Discipline
              </h2>
            </div>

            {!loadingCounts && (
              <Link
                to="/shop"
                className="px-3.5 py-1.5 rounded-full bg-surface-container border border-card-border text-xs font-mono text-lime-bright hover:border-lime/50 transition-colors"
              >
                {totalLive} {totalLive === 1 ? "Product" : "Products"} Live
              </Link>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {cardsData.map((cat) => (
              <Link
                key={cat.title}
                to={`/shop?category=${encodeURIComponent(cat.queryCategory)}`}
                className="group flex flex-col justify-between p-6 rounded-xl bg-surface-low hover:bg-surface-container border border-card-border/70 hover:border-lime/40 transition-all"
              >
                <div className="flex items-start justify-between">
                  <div className="w-11 h-11 rounded-full bg-surface-high flex items-center justify-center text-lime-bright group-hover:bg-lime group-hover:text-on-lime transition-colors">
                    <span className="material-symbols-outlined text-[22px]">{cat.icon}</span>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-surface-container text-[11px] text-neutral-300 uppercase tracking-wider font-mono">
                    {loadingCounts ? "..." : `${cat.count} ${cat.unit}`}
                  </span>
                </div>

                <div className="mt-8">
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg font-bold text-white group-hover:text-lime-bright transition-colors">
                      {cat.title}
                    </h3>
                    <span className="material-symbols-outlined text-lime-bright text-[20px] group-hover:translate-x-1 transition-transform">
                      arrow_forward
                    </span>
                  </div>
                  <p className="text-xs text-neutral-400 mt-1.5 leading-relaxed font-body">
                    {cat.desc}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};

export default Home;