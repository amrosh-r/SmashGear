import React, { useState, useEffect, useCallback, useRef } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import axiosClient from "../api/axiosClient";
import { useAuth } from "../context/authContext";
import "../style/pagescss/profile.css";

const PRESET_LABELS = ["HOME", "WORK", "OTHER"];

const emptyAddressForm = {
  labelType: "HOME",
  customLabel: "",
  full_name: "",
  phone: "",
  address_line1: "",
  address_line2: "",
  city: "",
  state: "Kerala",
  pincode: "",
  is_default: false,
};

const Profile = () => {
  const { refreshUser } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const didInitRef = useRef(false);

  const [profile, setProfile] = useState(null);
  const [addresses, setAddresses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [showAddressForm, setShowAddressForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [addrForm, setAddrForm] = useState(emptyAddressForm);
  const [savingAddr, setSavingAddr] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deletingAddr, setDeletingAddr] = useState(false);

  const handleGoBack = () => {
    if (location.state?.from) {
      navigate(location.state.from);
    } else if (window.history.length > 2) {
      navigate(-1);
    } else {
      navigate("/");
    }
  };

  const loadProfileAndAddresses = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [profileRes, addrRes] = await Promise.all([
        axiosClient.get("/users/profile"),
        axiosClient.get("/addresses"),
      ]);
      const loadedProfile = profileRes.data?.profile || null;
      const loadedAddresses = addrRes.data?.addresses || [];

      setProfile(loadedProfile);
      setAddresses(loadedAddresses);

      if (!didInitRef.current) {
        didInitRef.current = true;
        if (location.state?.openAddAddress || loadedAddresses.length === 0) {
          setEditingId(null);
          setAddrForm({
            ...emptyAddressForm,
            full_name: loadedProfile?.full_name || "",
            phone: loadedProfile?.phone || "",
            is_default: loadedAddresses.length === 0,
          });
          setShowAddressForm(true);
        }
      }
    } catch (err) {
      setError(err.response?.data?.message || "Failed to load profile.");
    } finally {
      setLoading(false);
    }
  }, [location.state?.openAddAddress]);

  useEffect(() => {
    loadProfileAndAddresses();
  }, [loadProfileAndAddresses]);

  const openAddAddress = () => {
    setEditingId(null);
    setAddrForm({
      ...emptyAddressForm,
      full_name: profile?.full_name || "",
      phone: profile?.phone || "",
      is_default: addresses.length === 0,
    });
    setShowAddressForm(true);
    setError("");
    setNotice("");
  };

  const openEditAddress = (addr) => {
    const rawLabel = String(addr.label || "HOME").trim().toUpperCase();
    const isHomeOrWork = rawLabel === "HOME" || rawLabel === "WORK";

    setEditingId(addr._id);
    setAddrForm({
      labelType: isHomeOrWork ? rawLabel : "OTHER",
      customLabel: isHomeOrWork || rawLabel === "OTHER" ? "" : rawLabel,
      full_name: addr.full_name || addr.recipient_name || "",
      phone: addr.phone || "",
      address_line1: addr.address_line1 || addr.address_line_1 || "",
      address_line2: addr.address_line2 || addr.address_line_2 || "",
      city: addr.city || "",
      state: addr.state || "Kerala",
      pincode: addr.pincode || addr.pin_code || "",
      is_default: Boolean(addr.is_default),
    });
    setShowAddressForm(true);
    setError("");
    setNotice("");
  };

  const handleAddrChange = (e) => {
    const { name, value, type, checked } = e.target;
    const nextValue =
      type === "checkbox"
        ? checked
        : name === "customLabel"
        ? value.toUpperCase()
        : value;

    setAddrForm((prev) => ({
      ...prev,
      [name]: nextValue,
    }));
  };

  const getFinalLabel = () => {
    if (addrForm.labelType === "OTHER") {
      const typed = addrForm.customLabel.trim().toUpperCase();
      return typed || "OTHER";
    }
    return addrForm.labelType;
  };

  const validateAddress = () => {
    if (!addrForm.full_name.trim() || addrForm.full_name.trim().length < 2) {
      return "Recipient full name is required.";
    }
    if (!/^[6-9][0-9]{9}$/.test(addrForm.phone.trim())) {
      return "Enter a valid 10-digit Indian mobile number.";
    }
    if (!addrForm.address_line1.trim()) {
      return "Address line 1 is required.";
    }
    if (!addrForm.city.trim() || !addrForm.state.trim()) {
      return "City and state are required.";
    }
    if (!/^[1-9][0-9]{5}$/.test(addrForm.pincode.trim())) {
      return "Enter a valid 6-digit Indian PIN code.";
    }
    return "";
  };

  const handleSaveAddress = async (e) => {
    e.preventDefault();
    setError("");
    setNotice("");

    const validationErr = validateAddress();
    if (validationErr) {
      setError(validationErr);
      return;
    }

    setSavingAddr(true);
    try {
      const payload = {
        label: getFinalLabel(),
        full_name: addrForm.full_name.trim(),
        phone: addrForm.phone.trim(),
        address_line1: addrForm.address_line1.trim(),
        address_line2: addrForm.address_line2.trim(),
        city: addrForm.city.trim(),
        state: addrForm.state.trim(),
        pincode: addrForm.pincode.trim(),
        is_default: Boolean(addrForm.is_default),
      };

      if (editingId) {
        await axiosClient.patch(`/addresses/${editingId}`, payload);
        setNotice("Delivery address updated.");
      } else {
        await axiosClient.post("/addresses", payload);
        setNotice("Delivery address saved.");
      }

      setShowAddressForm(false);
      setEditingId(null);
      await loadProfileAndAddresses();
      await refreshUser();
    } catch (err) {
      const firstDetail = err.response?.data?.errors?.[0]?.message;
      setError(
        firstDetail || err.response?.data?.message || "Failed to save address."
      );
    } finally {
      setSavingAddr(false);
    }
  };

  const handleSetDefault = async (addressId) => {
    setError("");
    setNotice("");
    try {
      await axiosClient.patch(`/addresses/${addressId}/default`);
      setNotice("Default delivery address updated.");
      await loadProfileAndAddresses();
    } catch (err) {
      setError(err.response?.data?.message || "Could not update default address.");
    }
  };

  const confirmDeleteAddress = async () => {
    if (!deleteTarget?._id) return;
    setDeletingAddr(true);
    setError("");
    setNotice("");
    try {
      await axiosClient.delete(`/addresses/${deleteTarget._id}`);
      setNotice("Address removed.");
      setDeleteTarget(null);
      await loadProfileAndAddresses();
    } catch (err) {
      setError(err.response?.data?.message || "Could not remove address.");
      setDeleteTarget(null);
    } finally {
      setDeletingAddr(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-obsidian text-neutral-400 px-5 lg:px-12 pt-24 pb-16 text-center font-mono text-sm">
        LOADING PLAYER TERMINAL...
      </div>
    );
  }

  const defaultAddress =
    addresses.find((a) => a.is_default) || addresses[0] || null;
  const walletInr = ((profile?.wallet_balance_paise ?? 0) / 100).toLocaleString(
    "en-IN",
    { minimumFractionDigits: 2, maximumFractionDigits: 2 }
  );

  return (
    <div className="min-h-screen bg-obsidian text-white pt-24 pb-10">
      <div className="profile-page max-w-[1200px] mx-auto px-5 lg:px-12 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="w-2 h-2 rounded-full bg-lime-bright shadow-[0_0_8px_rgba(176,254,59,0.8)]" />
              <span className="text-[11px] text-lime-bright tracking-widest uppercase font-bold">
                Athlete Terminal
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
              Account &amp; Court Profile
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-3 self-start sm:self-auto">
            <button
              type="button"
              onClick={handleGoBack}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-full bg-surface-card hover:bg-surface-high text-neutral-200 hover:text-white border border-card-border font-bold text-xs tracking-wider uppercase transition-all"
            >
              <span className="material-symbols-outlined text-[16px]">
                arrow_back
              </span>
              <span>Back</span>
            </button>

            <Link
              to="/orders"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-surface-card hover:bg-surface-high text-neutral-200 hover:text-white border border-card-border font-bold text-xs tracking-wider uppercase transition-all"
            >
              <span className="material-symbols-outlined text-[16px]">
                receipt_long
              </span>
              <span>My Orders</span>
            </Link>

            <Link
              to="/profile/edit"
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-lime hover:bg-lime-bright text-on-lime font-extrabold text-xs tracking-wider uppercase shadow-[0_0_20px_rgba(149,225,22,0.35)] transition-all"
            >
              <span className="material-symbols-outlined text-[16px]">tune</span>
              <span>Edit Profile &amp; Security</span>
            </Link>
          </div>
        </div>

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

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <section className="lg:col-span-2 p-6 sm:p-7 rounded-2xl bg-surface-card border border-card-border shadow-xl">
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5">
              {profile?.profile_image_url ? (
                <img
                  src={profile.profile_image_url}
                  alt={profile.full_name}
                  className="w-20 h-20 rounded-full object-cover border-2 border-lime/60 shrink-0"
                  onError={(e) => {
                    e.currentTarget.style.display = "none";
                  }}
                />
              ) : (
                <div className="w-20 h-20 rounded-full bg-lime text-on-lime font-extrabold text-2xl flex items-center justify-center shrink-0 shadow-[0_0_20px_rgba(149,225,22,0.3)]">
                  {(profile?.full_name || "U").charAt(0).toUpperCase()}
                </div>
              )}

              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="text-xl sm:text-2xl font-extrabold text-white truncate">
                    {profile?.full_name}
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-full bg-lime/15 text-lime-bright text-[10px] font-mono font-bold uppercase tracking-wider">
                    {profile?.role || "CUSTOMER"}
                  </span>
                  {profile?.is_verified && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-surface-high text-neutral-200 text-[10px] font-semibold uppercase tracking-wider">
                      <span className="material-symbols-outlined text-[13px] text-lime-bright">
                        verified
                      </span>
                      Verified
                    </span>
                  )}
                </div>

                <div className="mt-2 space-y-1 text-sm text-neutral-400 font-body">
                  <p className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-[16px] text-neutral-500">
                      mail
                    </span>
                    <span className="text-neutral-200">{profile?.email}</span>
                  </p>
                  <p className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-[16px] text-neutral-500">
                      call
                    </span>
                    <span className="text-neutral-200 font-mono">
                      {profile?.phone || "Not linked"}
                    </span>
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-6 pt-5 border-t border-card-border/70">
              <div className="text-[10px] font-mono font-bold tracking-widest text-neutral-400 uppercase mb-1.5">
                DEFAULT DISPATCH ADDRESS
              </div>
              {defaultAddress ? (
                <p className="text-sm text-neutral-200 leading-relaxed font-body">
                  <span className="px-2 py-0.5 rounded bg-surface-high text-lime-bright text-[11px] font-mono font-bold mr-2">
                    {String(defaultAddress.label || "HOME").toUpperCase()}
                  </span>
                  <strong>
                    {defaultAddress.full_name || defaultAddress.recipient_name}
                  </strong>{" "}
                  ({defaultAddress.phone}) —{" "}
                  {defaultAddress.address_line1 || defaultAddress.address_line_1}
                  {defaultAddress.address_line2 || defaultAddress.address_line_2
                    ? `, ${
                        defaultAddress.address_line2 ||
                        defaultAddress.address_line_2
                      }`
                    : ""}
                  , {defaultAddress.city}, {defaultAddress.state} -{" "}
                  <span className="font-mono">
                    {defaultAddress.pincode || defaultAddress.pin_code}
                  </span>
                </p>
              ) : (
                <p className="text-sm text-neutral-500">
                  No default address configured yet. Add a delivery address below.
                </p>
              )}
            </div>
          </section>

          <section className="p-6 sm:p-7 rounded-2xl bg-gradient-to-br from-surface-card to-obsidian border border-card-border flex flex-col justify-between shadow-xl">
            <div>
              <div className="flex items-center justify-between mb-4">
                <span className="text-[11px] font-mono font-bold tracking-widest text-neutral-400 uppercase">
                  COURT WALLET BALANCE
                </span>
                <span className="material-symbols-outlined text-lime-bright text-[22px]">
                  account_balance_wallet
                </span>
              </div>
              <div className="text-3xl font-extrabold text-white font-mono tracking-tight">
                ₹{walletInr}
              </div>
              <p className="text-xs text-neutral-400 mt-2 leading-relaxed font-body">
                Instant refund credits and tournament gear checkout balance in INR.
              </p>
            </div>

            <div className="mt-6 pt-4 border-t border-card-border/70 flex items-center justify-between text-[11px] font-mono text-neutral-400">
              <span>SAVED ADDRESSES</span>
              <span className="text-lime-bright font-bold">
                {addresses.length}
              </span>
            </div>
          </section>
        </div>

        <section className="p-6 sm:p-7 rounded-2xl bg-surface-card border border-card-border shadow-xl">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
            <div>
              <h3 className="text-lg font-extrabold text-white tracking-tight">
                Saved Delivery Addresses ({addresses.length})
              </h3>
              <p className="text-xs text-neutral-400 mt-0.5 font-body">
                Manage your court, home, or office shipping locations.
              </p>
            </div>

            <button
              type="button"
              onClick={openAddAddress}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-surface-high hover:bg-lime hover:text-on-lime text-white border border-card-border text-xs font-bold uppercase tracking-wider transition-all self-start sm:self-auto"
            >
              <span className="material-symbols-outlined text-[16px]">add</span>
              <span>Add Address</span>
            </button>
          </div>

          {showAddressForm && (
            <form
              onSubmit={handleSaveAddress}
              className="mb-6 p-5 sm:p-6 rounded-xl bg-obsidian border border-card-border space-y-4"
              noValidate
            >
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-extrabold uppercase tracking-wider text-lime-bright">
                  {editingId ? "Edit Delivery Address" : "New Delivery Address"}
                </h4>
                <button
                  type="button"
                  onClick={() => {
                    setShowAddressForm(false);
                    setEditingId(null);
                  }}
                  className="text-xs text-neutral-400 hover:text-white"
                >
                  Close ✕
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[10px] font-bold tracking-widest text-neutral-400 uppercase mb-1.5">
                    LABEL (HOME / WORK / OTHER)
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {PRESET_LABELS.map((lbl) => {
                      const active = addrForm.labelType === lbl;
                      return (
                        <button
                          key={lbl}
                          type="button"
                          onClick={() =>
                            setAddrForm((prev) => ({
                              ...prev,
                              labelType: lbl,
                              customLabel:
                                lbl === "OTHER" ? prev.customLabel : "",
                            }))
                          }
                          className={`py-2.5 px-2 rounded-xl font-mono text-xs font-extrabold uppercase tracking-wider border transition-all ${
                            active
                              ? "bg-lime text-on-lime border-lime shadow-[0_0_12px_rgba(149,225,22,0.3)]"
                              : "bg-surface-card text-neutral-300 border-card-border hover:border-neutral-500 hover:text-white"
                          }`}
                        >
                          {lbl}
                        </button>
                      );
                    })}
                  </div>

                  {addrForm.labelType === "OTHER" && (
                    <input
                      type="text"
                      name="customLabel"
                      value={addrForm.customLabel}
                      onChange={handleAddrChange}
                      placeholder="TYPE CUSTOM LABEL (E.G. COURT)"
                      className="mt-2 w-full bg-surface-card text-white font-mono uppercase px-3.5 py-2 rounded-xl border border-lime/60 focus:outline-none focus:border-lime text-xs"
                    />
                  )}
                </div>

                <div>
                  <label className="block text-[10px] font-bold tracking-widest text-neutral-400 uppercase mb-1.5">
                    RECIPIENT FULL NAME
                  </label>
                  <input
                    type="text"
                    name="full_name"
                    value={addrForm.full_name}
                    onChange={handleAddrChange}
                    className="w-full bg-surface-card text-white px-3.5 py-2.5 rounded-xl border border-card-border focus:outline-none focus:border-lime text-sm"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold tracking-widest text-neutral-400 uppercase mb-1.5">
                    10-DIGIT MOBILE NUMBER
                  </label>
                  <input
                    type="tel"
                    name="phone"
                    value={addrForm.phone}
                    onChange={handleAddrChange}
                    placeholder="9876543210"
                    className="w-full bg-surface-card text-white font-mono px-3.5 py-2.5 rounded-xl border border-card-border focus:outline-none focus:border-lime text-sm"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold tracking-widest text-neutral-400 uppercase mb-1.5">
                    6-DIGIT PIN CODE
                  </label>
                  <input
                    type="text"
                    name="pincode"
                    maxLength={6}
                    value={addrForm.pincode}
                    onChange={handleAddrChange}
                    placeholder="682001"
                    className="w-full bg-surface-card text-white font-mono px-3.5 py-2.5 rounded-xl border border-card-border focus:outline-none focus:border-lime text-sm"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold tracking-widest text-neutral-400 uppercase mb-1.5">
                    CITY
                  </label>
                  <input
                    type="text"
                    name="city"
                    value={addrForm.city}
                    onChange={handleAddrChange}
                    placeholder="Kochi"
                    className="w-full bg-surface-card text-white px-3.5 py-2.5 rounded-xl border border-card-border focus:outline-none focus:border-lime text-sm"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold tracking-widest text-neutral-400 uppercase mb-1.5">
                    STATE
                  </label>
                  <input
                    type="text"
                    name="state"
                    value={addrForm.state}
                    onChange={handleAddrChange}
                    placeholder="Kerala"
                    className="w-full bg-surface-card text-white px-3.5 py-2.5 rounded-xl border border-card-border focus:outline-none focus:border-lime text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-bold tracking-widest text-neutral-400 uppercase mb-1.5">
                    ADDRESS LINE 1
                  </label>
                  <input
                    type="text"
                    name="address_line1"
                    value={addrForm.address_line1}
                    onChange={handleAddrChange}
                    placeholder="House / Flat / Street"
                    className="w-full bg-surface-card text-white px-3.5 py-2.5 rounded-xl border border-card-border focus:outline-none focus:border-lime text-sm"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold tracking-widest text-neutral-400 uppercase mb-1.5">
                    ADDRESS LINE 2 / LANDMARK (OPTIONAL)
                  </label>
                  <input
                    type="text"
                    name="address_line2"
                    value={addrForm.address_line2}
                    onChange={handleAddrChange}
                    placeholder="Near Indoor Stadium"
                    className="w-full bg-surface-card text-white px-3.5 py-2.5 rounded-xl border border-card-border focus:outline-none focus:border-lime text-sm"
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2.5 text-xs text-neutral-300 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  name="is_default"
                  checked={addrForm.is_default}
                  onChange={handleAddrChange}
                  className="accent-[#95E116] w-4 h-4"
                />
                <span>Set as default delivery address</span>
              </label>

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="submit"
                  disabled={savingAddr}
                  className="px-6 py-2.5 rounded-full bg-lime hover:bg-lime-bright text-on-lime font-extrabold text-xs uppercase tracking-wider transition-all"
                >
                  {savingAddr
                    ? "Saving..."
                    : editingId
                    ? "Update Address"
                    : "Save Address"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowAddressForm(false);
                    setEditingId(null);
                  }}
                  className="px-5 py-2.5 rounded-full bg-surface-high text-neutral-300 hover:text-white text-xs font-bold uppercase tracking-wider"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          {addresses.length === 0 ? (
            <div className="p-8 rounded-xl bg-obsidian border border-dashed border-card-border text-center text-sm text-neutral-400">
              No saved addresses yet. Click{" "}
              <strong className="text-white">+ Add Address</strong> to add your
              delivery location.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {addresses.map((addr) => {
                const name = addr.full_name || addr.recipient_name;
                const line1 = addr.address_line1 || addr.address_line_1;
                const line2 = addr.address_line2 || addr.address_line_2;
                const pin = addr.pincode || addr.pin_code;

                return (
                  <div
                    key={addr._id}
                    className={`p-5 rounded-xl border transition-all flex flex-col justify-between gap-4 ${
                      addr.is_default
                        ? "bg-obsidian border-lime/60 shadow-[0_0_20px_rgba(149,225,22,0.08)]"
                        : "bg-obsidian/70 border-card-border"
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <span className="text-xs font-mono font-bold uppercase tracking-wider text-white">
                          {String(addr.label || "HOME").toUpperCase()}
                        </span>
                        {addr.is_default && (
                          <span className="px-2.5 py-0.5 rounded-full bg-lime text-on-lime text-[10px] font-extrabold uppercase tracking-wider">
                            Default
                          </span>
                        )}
                      </div>

                      <p className="text-sm font-bold text-white">
                        {name}{" "}
                        <span className="text-neutral-400 font-mono font-normal text-xs">
                          · {addr.phone}
                        </span>
                      </p>
                      <p className="text-xs text-neutral-400 mt-1.5 leading-relaxed font-body">
                        {line1}
                        {line2 ? `, ${line2}` : ""}, {addr.city}, {addr.state} -{" "}
                        <span className="text-neutral-200 font-mono">
                          {pin}
                        </span>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-card-border/60">
                      {!addr.is_default && (
                        <button
                          type="button"
                          onClick={() => handleSetDefault(addr._id)}
                          className="px-3 py-1.5 rounded-full bg-surface-high hover:bg-lime hover:text-on-lime text-neutral-200 text-[11px] font-bold uppercase tracking-wider transition-colors"
                        >
                          Set Default
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditAddress(addr)}
                        className="px-3 py-1.5 rounded-full bg-surface-card hover:bg-surface-high text-neutral-200 border border-card-border text-[11px] font-bold uppercase tracking-wider transition-colors"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(addr)}
                        className="px-3 py-1.5 rounded-full bg-red-950/50 hover:bg-red-900/70 text-red-300 border border-red-500/30 text-[11px] font-bold uppercase tracking-wider transition-colors ml-auto"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {deleteTarget && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm px-4"
            onClick={() => !deletingAddr && setDeleteTarget(null)}
          >
            <div
              className="w-full max-w-md rounded-2xl bg-surface-card border border-card-border p-6 shadow-2xl space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-red-950/80 border border-red-500/40 flex items-center justify-center text-red-400 shrink-0">
                  <span className="material-symbols-outlined text-[20px]">
                    delete
                  </span>
                </div>
                <div>
                  <h4 className="text-base font-extrabold text-white">
                    Remove Delivery Address?
                  </h4>
                  <p className="text-xs text-neutral-400 font-mono uppercase">
                    {String(deleteTarget.label || "HOME").toUpperCase()} ·{" "}
                    {deleteTarget.city}
                  </p>
                </div>
              </div>

              <p className="text-xs text-neutral-300 leading-relaxed font-body">
                Are you sure you want to delete{" "}
                <strong className="text-white">
                  {deleteTarget.full_name || deleteTarget.recipient_name}
                </strong>
                &apos;s address (
                {deleteTarget.address_line1 || deleteTarget.address_line_1})?
                This action cannot be undone.
              </p>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={deletingAddr}
                  onClick={() => setDeleteTarget(null)}
                  className="px-4 py-2 rounded-full bg-surface-high hover:bg-neutral-700 text-neutral-200 text-xs font-bold uppercase tracking-wider transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deletingAddr}
                  onClick={confirmDeleteAddress}
                  className="px-5 py-2 rounded-full bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white text-xs font-extrabold uppercase tracking-wider transition-colors"
                >
                  {deletingAddr ? "Deleting..." : "Yes, Delete"}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default Profile;