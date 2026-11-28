import React, { createContext, useContext, useState, useEffect } from "react";
import {
  api,
  UserRecord,
  getStoredToken,
  getStoredUser,
  setStoredAuth,
  clearStoredAuth,
} from "../services/api";

interface AuthContextType {
  user: UserRecord | null;
  token: string | null;
  loading: boolean;
  login: (token: string, user: UserRecord) => void;
  logout: () => void;
  refreshUser: () => Promise<void>;
  isAdmin: boolean;
  isLawyer: boolean;
  isStaff: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserRecord | null>(getStoredUser());
  const [token, setToken] = useState<string | null>(getStoredToken());
  const [loading, setLoading] = useState(true);

  const refreshUser = async () => {
    const currentToken = getStoredToken();
    if (!currentToken) {
      setUser(null);
      setToken(null);
      setLoading(false);
      return;
    }

    try {
      const profile = await api.auth.me();
      setUser(profile);
      setToken(currentToken);
      setStoredAuth(currentToken, profile);
    } catch (err) {
      console.error("Auth validation failed", err);
      clearStoredAuth();
      setUser(null);
      setToken(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshUser();
  }, []);

  const login = (newToken: string, newUser: UserRecord) => {
    setToken(newToken);
    setUser(newUser);
    setStoredAuth(newToken, newUser);
  };

  const logout = () => {
    clearStoredAuth();
    setToken(null);
    setUser(null);
    window.location.href = "/login";
  };

  const isAdmin = user?.role === "Admin";
  const isLawyer = user?.role === "Lawyer";
  const isStaff = user?.role === "Staff";

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        login,
        logout,
        refreshUser,
        isAdmin,
        isLawyer,
        isStaff,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}

