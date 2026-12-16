import React, { createContext, useContext, useState, useEffect } from "react";
import axiosClient from "../api/axiosClient";

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(() => {
    const saved = localStorage.getItem("smashgear_user");
    return saved ? JSON.parse(saved) : null;
  });
  const [loading, setLoading] = useState(true);

  const saveSession = (token, userData) => {
    if (token) localStorage.setItem("smashgear_token", token);
    if (userData) {
      localStorage.setItem("smashgear_user", JSON.stringify(userData));
      setUser(userData);
    }
  };

  const logout = () => {
    localStorage.removeItem("smashgear_token");
    localStorage.removeItem("smashgear_user");
    setUser(null);
  };

  const refreshUser = async () => {
    const token = localStorage.getItem("smashgear_token");
    if (!token) {
      setLoading(false);
      return;
    }
    try {
      const { data } = await axiosClient.get("/auth/me");
      if (data?.user) {
        localStorage.setItem("smashgear_user", JSON.stringify(data.user));
        setUser(data.user);
      }
    } catch {
      logout();
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshUser();
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isAuthenticated: Boolean(user),
        isAdmin: user?.role === "ADMIN",
        saveSession,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);