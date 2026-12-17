import React, { useState } from "react";
import axiosClient from "../api/axiosClient";

const OrderReturnBox = ({ order, onUpdated }) => {
  const [openForm, setOpenForm] = useState(false);
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");

  if (!order) return null;

  const orderStatus = String(order.order_status || "").toUpperCase();
  const returnStatus = order.return_request?.status || "NONE";
  const isDelivered = orderStatus === "DELIVERED";

  if (returnStatus !== "NONE") {
    const statusMessage =
      orderStatus === "RETURNED" || returnStatus === "COMPLETED"
        ? "Returned item received and return completed."
        : returnStatus === "APPROVED"
        ? "Your return request approved"
        : returnStatus === "REJECTED"
        ? "Your return request was rejected."
        : "Your return request is under review.";

    return (
      <div className="p-3.5 rounded-xl bg-surface-card border border-card-border text-xs space-y-1">
        <div className="font-mono uppercase text-[10px] text-lime-bright font-bold">
          Return Status · {orderStatus === "RETURNED" ? "RETURNED" : returnStatus}
        </div>
        <div className="font-semibold text-white">{statusMessage}</div>
        {order.return_request?.reason && (
          <div className="text-neutral-300">
            Reason: {order.return_request.reason}
          </div>
        )}
      </div>
    );
  }

  if (!isDelivered) return null;

  const handleSubmitReturn = async (e) => {
    e.preventDefault();
    setErr("");
    setMsg("");

    const trimmedReason = reason.trim();
    if (!trimmedReason) {
      setErr("Please enter a reason for returning this order.");
      return;
    }

    setSubmitting(true);
    try {
      const { data } = await axiosClient.patch(`/orders/${order._id}/return`, {
        reason: trimmedReason,
      });
      setMsg(data?.message || "Return request submitted.");
      setOpenForm(false);
      setReason("");
      if (typeof onUpdated === "function") {
        await onUpdated(data?.order);
      }
    } catch (error) {
      setErr(
        error.response?.data?.message || "Failed to submit return request."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-2.5 text-xs">
      {msg && (
        <div className="p-3 rounded-xl bg-lime/10 border border-lime/40 text-lime-bright">
          {msg}
        </div>
      )}

      {!openForm ? (
        <button
          type="button"
          onClick={() => {
            setErr("");
            setOpenForm(true);
          }}
          className="px-4 py-2 rounded-full bg-surface-high hover:bg-neutral-700 border border-card-border text-white font-bold"
        >
          Request Return
        </button>
      ) : (
        <form
          onSubmit={handleSubmitReturn}
          className="p-4 rounded-2xl bg-surface-card border border-card-border space-y-3"
        >
          <div className="font-mono uppercase text-[10px] text-lime-bright font-bold">
            Return Request · #{order.order_number || order._id}
          </div>

          {err && (
            <div className="p-2.5 rounded-lg bg-red-950/60 border border-red-500/40 text-red-200">
              {err}
            </div>
          )}

          <textarea
            rows={2}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Why are you returning this order? (e.g. size issue, damaged item)"
            className="w-full bg-obsidian text-white px-3.5 py-2 rounded-xl border border-card-border focus:outline-none focus:border-lime"
          />

          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-full bg-lime hover:bg-lime-bright disabled:opacity-40 text-on-lime font-extrabold uppercase"
            >
              {submitting ? "Submitting..." : "Submit Return"}
            </button>
            <button
              type="button"
              onClick={() => {
                setOpenForm(false);
                setErr("");
              }}
              className="px-3.5 py-2 rounded-full bg-obsidian text-neutral-300 hover:text-white font-bold"
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
};

export default OrderReturnBox;