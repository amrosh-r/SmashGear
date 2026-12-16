import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
} from "react";
import axiosClient from "../api/axiosClient";

const AuthContext = createContext(null);

const TOKEN_KEY = "smashgear_token";
const USER_KEY = "smashgear_user";
const DEMO_BAG_KEY = "smashgear_demo_bag";

const clearDemoStorage = () => {
  localStorage.removeItem(DEMO_BAG_KEY);
  window.dispatchEvent(new Event("smashgear:bag-updated"));
};

const readStoredUser = () => {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

export const AuthProvider = ({ children }) => {
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY) || null);
  const [user, setUser] = useState(() => readStoredUser());
  const [loading, setLoading] = useState(true);

  const clearLocalSession = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    clearDemoStorage();
    setToken(null);
    setUser(null);
  }, []);

  const saveSession = useCallback((newToken, userData) => {
    if (newToken) {
      localStorage.setItem(TOKEN_KEY, newToken);
      setToken(newToken);
    }
    if (userData) {
      localStorage.setItem(USER_KEY, JSON.stringify(userData));
      setUser(userData);
    }
    clearDemoStorage();
  }, []);

  const refreshUser = useCallback(async () => {
    const activeToken = localStorage.getItem(TOKEN_KEY);
    if (!activeToken) {
      setUser(null);
      setLoading(false);
      return null;
    }

    try {
      let rawUser = null;
      try {
        const { data } = await axiosClient.get("/users/profile");
        rawUser = data?.profile || data?.user || data?.data?.profile || null;
      } catch (profileErr) {
        if (profileErr?.response?.status === 401) {
          throw profileErr;
        }
        const { data } = await axiosClient.get("/auth/me");
        rawUser = data?.user || data?.data?.user || null;
      }

      if (rawUser) {
        setUser((prev) => {
          const merged = { ...(prev || {}), ...rawUser };
          try {
            localStorage.setItem(USER_KEY, JSON.stringify(merged));
          } catch {
            // Ignore localStorage quota errors for base64 avatars
          }
          return merged;
        });
      }
      return rawUser;
    } catch {
      clearLocalSession();
      return null;
    } finally {
      setLoading(false);
    }
  }, [clearLocalSession]);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  useEffect(() => {
    const handleStorageChange = (e) => {
      if (e.key === TOKEN_KEY || e.key === USER_KEY) {
        setToken(localStorage.getItem(TOKEN_KEY) || null);
        setUser(readStoredUser());
      }
    };
    window.addEventListener("storage", handleStorageChange);
    return () => window.removeEventListener("storage", handleStorageChange);
  }, []);

  const logout = useCallback(async () => {
    try {
      await axiosClient.post("/auth/logout");
    } catch {
      // Ignore network or token errors during logout cleanup
    } finally {
      clearLocalSession();
    }
  }, [clearLocalSession]);

  const isAuthenticated = Boolean(token && user);
  const isAdmin = String(user?.role || "").toUpperCase() === "ADMIN";

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        isAuthenticated,
        isAdmin,
        saveSession,
        refreshUser,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
};