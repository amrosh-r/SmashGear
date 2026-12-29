import React from "react";
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  Outlet,
  useLocation,
} from "react-router-dom";
import { AuthProvider, useAuth } from "./context/authContext.jsx";
import { CartProvider } from "./context/cartContext.jsx";
import Navbar from "./components/Navbar.jsx";
import Footer from "./components/Footer.jsx";
import BackButton from "./components/BackButton.jsx";

// Auth Pages
import Login from "./auth/login.jsx";
import Signup from "./auth/signup.jsx";
import ForgotPassword from "./auth/forgotpassword.jsx";
import Otp from "./auth/otp.jsx";
import ResetPassword from "./auth/resetpassword.jsx";

// Storefront & User Pages
import Home from "./pages/home.jsx";
import Shop from "./pages/shop.jsx";
import Products from "./pages/products.jsx";
import ProductDetails from "./pages/productDetails.jsx";
import Cart from "./pages/cart.jsx";
import Checkout from "./pages/checkout.jsx";
import Wishlist from "./pages/wishlist.jsx";
import Orders from "./pages/orders.jsx";
import Profile from "./pages/profile.jsx";
import EditProfile from "./pages/editProfile.jsx";

// Admin Layout & Pages
import AdminLayout from "./components/AdminLayout.jsx";
import UsersAdmin from "./admin/users.jsx";
import CategoriesAdmin from "./admin/categories.jsx";
import BrandsAdmin from "./admin/brands.jsx";
import ProductsAdmin from "./admin/products.jsx";
import OrdersAdmin from "./admin/orders.jsx";
import CouponsAdmin from "./admin/coupons.jsx";
import DashboardAdmin from "./admin/dashboard.jsx";
import ReturnsRefundsAdmin from "./admin/returns-refunds.jsx";

const StorefrontLayout = () => (
  <div className="min-h-screen bg-obsidian text-white flex flex-col">
    <Navbar />
    <main className="flex-1">
      <div className="max-w-[1240px] mx-auto px-5 lg:px-12 pt-24 pb-2 relative z-20">
        <BackButton />
      </div>
      <Outlet />
    </main>
    <Footer />
  </div>
);

const ProtectedRoute = ({ children }) => {
  const { isAuthenticated, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen bg-obsidian text-white flex items-center justify-center font-mono text-xs">
        CHECKING SESSION...
      </div>
    );
  }
  return isAuthenticated ? (
    children
  ) : (
    <Navigate to="/login" replace state={{ from: location }} />
  );
};

const AdminRoute = ({ children }) => {
  const { user, isAuthenticated, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen bg-obsidian text-white flex items-center justify-center font-mono text-xs">
        VERIFYING ADMIN ACCESS...
      </div>
    );
  }
  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }
  const isAdmin = String(user?.role || "").toUpperCase() === "ADMIN";
  return isAdmin ? children : <Navigate to="/" replace />;
};

const AppRoutes = () => {
  return (
    <Routes>
      {/* Auth Routes */}
      <Route path="/login" element={<Login />} />
      <Route path="/signup" element={<Signup />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/otp" element={<Otp />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route
        path="/resetpassword"
        element={<Navigate to="/reset-password" replace />}
      />

      {/* Storefront & User Routes */}
      <Route element={<StorefrontLayout />}>
        <Route path="/" element={<Home />} />
        <Route path="/shop" element={<Shop />} />
        <Route path="/products" element={<Products />} />
        <Route path="/products/:id" element={<ProductDetails />} />

        <Route
          path="/cart"
          element={
            <ProtectedRoute>
              <Cart />
            </ProtectedRoute>
          }
        />
        <Route
          path="/checkout"
          element={
            <ProtectedRoute>
              <Checkout />
            </ProtectedRoute>
          }
        />
        <Route
          path="/wishlist"
          element={
            <ProtectedRoute>
              <Wishlist />
            </ProtectedRoute>
          }
        />
        <Route
          path="/orders"
          element={
            <ProtectedRoute>
              <Orders />
            </ProtectedRoute>
          }
        />
        <Route
          path="/profile"
          element={
            <ProtectedRoute>
              <Profile />
            </ProtectedRoute>
          }
        />
        <Route
          path="/profile/edit"
          element={
            <ProtectedRoute>
              <EditProfile />
            </ProtectedRoute>
          }
        />
      </Route>

      {/* Admin Console Routes */}
      <Route
        path="/admin"
        element={
          <AdminRoute>
            <AdminLayout />
          </AdminRoute>
        }
      >
       <Route index element={<Navigate to="/admin/dashboard" replace />} />
        <Route path="users" element={<UsersAdmin />} />
        <Route path="categories" element={<CategoriesAdmin />} />
        <Route path="brands" element={<BrandsAdmin />} />
        <Route path="products" element={<ProductsAdmin />} />
        <Route path="orders" element={<OrdersAdmin />} />
        <Route path="coupons" element={<CouponsAdmin />} />
        <Route path="dashboard" element={<DashboardAdmin />} />
        <Route path="returns-refunds" element={<ReturnsRefundsAdmin />} />
      </Route>

      {/* Fallback */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
};

const App = () => {
  return (
    <BrowserRouter>
      <AuthProvider>
        <CartProvider>
          <AppRoutes />
        </CartProvider>
      </AuthProvider>
    </BrowserRouter>
  );
};

export default App;