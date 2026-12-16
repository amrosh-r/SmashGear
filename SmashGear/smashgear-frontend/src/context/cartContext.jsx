import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
} from "react";
import axiosClient from "../api/axiosClient";
import { useAuth } from "./authContext";

const CartContext = createContext(null);
const DEMO_BAG_KEY = "smashgear_demo_bag";

const readDemoBag = () => {
  try {
    const raw = JSON.parse(localStorage.getItem(DEMO_BAG_KEY) || "[]");
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
};

export const CartProvider = ({ children }) => {
  const { isAuthenticated, isAdmin, loading: authLoading } = useAuth();
  const [items, setItems] = useState([]);
  const [demoItems, setDemoItems] = useState(() => readDemoBag());
  const [loading, setLoading] = useState(false);

  const refreshCart = useCallback(async () => {
    setDemoItems(readDemoBag());

    if (authLoading) {
      return;
    }

    if (!isAuthenticated || isAdmin) {
      setItems([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const { data } = await axiosClient.get("/cart");
      const root = data?.data || data || {};
      const cartObj = root.cart || root;
      const list = Array.isArray(cartObj.items)
        ? cartObj.items
        : Array.isArray(root.items)
        ? root.items
        : [];
      setItems(list);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, isAdmin, authLoading]);

  useEffect(() => {
    refreshCart();
    const handleUpdate = () => refreshCart();
    window.addEventListener("smashgear:bag-updated", handleUpdate);
    window.addEventListener("storage", handleUpdate);
    return () => {
      window.removeEventListener("smashgear:bag-updated", handleUpdate);
      window.removeEventListener("storage", handleUpdate);
    };
  }, [refreshCart]);

  const addDemoItem = useCallback((product, quantity = 1) => {
    const current = readDemoBag();
    const pid = product?._id || product?.id;
    const idx = current.findIndex((i) => (i._id || i.id) === pid);
    if (idx > -1) {
      current[idx].quantity =
        Number(current[idx].quantity || 1) + Number(quantity || 1);
    } else {
      current.push({
        _id: pid,
        name: product?.name || "Court Gear",
        price_paise: product?.price_paise || 0,
        images: product?.images || [],
        quantity: Number(quantity || 1),
      });
    }
    localStorage.setItem(DEMO_BAG_KEY, JSON.stringify(current));
    setDemoItems(current);
    window.dispatchEvent(new Event("smashgear:bag-updated"));
  }, []);

  const clearDemoBag = useCallback(() => {
    localStorage.removeItem(DEMO_BAG_KEY);
    setDemoItems([]);
    window.dispatchEvent(new Event("smashgear:bag-updated"));
  }, []);

  const totalCount =
    items.reduce((sum, item) => sum + Number(item.quantity || 1), 0) +
    demoItems.reduce((sum, item) => sum + Number(item.quantity || 1), 0);

  return (
    <CartContext.Provider
      value={{
        items,
        demoItems,
        loading,
        totalCount,
        refreshCart,
        addDemoItem,
        clearDemoBag,
      }}
    >
      {children}
    </CartContext.Provider>
  );
};

export const useCart = () => {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error("useCart must be used within a CartProvider");
  }
  return ctx;
};