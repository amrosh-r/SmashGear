import React from "react";
import { useNavigate, useLocation } from "react-router-dom";

const BackButton = ({ fallback = "/", className = "" }) => {
  const navigate = useNavigate();
  const location = useLocation();

  // Home page-il Back button vendaa
  if (location.pathname === "/") return null;

  const handleBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate(fallback);
    }
  };

  return (
    <button
      type="button"
      onClick={handleBack}
      className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-surface-card hover:bg-surface-high border border-card-border text-xs font-bold uppercase tracking-wider text-neutral-300 hover:text-lime transition-colors ${className}`}
    >
      <span className="material-symbols-outlined text-[16px]">arrow_back</span>
      <span>Back</span>
    </button>
  );
};

export default BackButton;