import { PDFDocument } from "pdfkit";

const money = (v) => Number(v || 0).toFixed(2);

export const streamOrderInvoicePdf = (order, res) => {
  const doc = new PDFDocument({ margin: 48, size: "A4" });
  const contentWidth = doc.page.width - 96; // 48px left + 48px right margin
  const orderNo = String(order?.order_number || order?._id || "ORDER").replace(
    /[^\w-]/g,
    "-"
  );
  const safeFileName = `SmashGear-Invoice-${orderNo}.pdf`;

  res.setHeader("Content-Type", "application/pdf");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="${safeFileName}"`
  );

  doc.on("error", (err) => {
    if (!res.headersSent) {
      res.status(500).json({ message: "Failed to generate PDF invoice." });
    } else {
      res.destroy(err);
    }
  });

  res.on("close", () => {
    if (!doc.writableEnded) doc.end();
  });

  doc.pipe(res);

  // Header (fixed width prevents clipping/alignment glitches)
  const topY = doc.y;
  doc.fontSize(20).fillColor("#111111").text("SMASHGEAR", 48, topY);
  doc
    .fontSize(10)
    .fillColor("#555555")
    .text("Tax / Order Invoice", 48, topY + 6, {
      width: contentWidth,
      align: "right",
    });

  doc.moveDown(1.2);
  const createdAt = order?.created_at || order?.createdAt || Date.now();
  doc
    .fontSize(10)
    .fillColor("#444444")
    .text(`Invoice / Order No: ${order?.order_number || order?._id || "N/A"}`)
    .text(`Order Date: ${new Date(createdAt).toLocaleString("en-IN")}`)
    .text(
      `Status: ${order?.order_status || "PLACED"}  |  Payment: ${
        order?.payment_method || "COD"
      } (${order?.payment_status || "PENDING"})`
    );

  // Shipping Address
  doc.moveDown(1);
  doc
    .fillColor("#000000")
    .fontSize(11)
    .text("Shipping Address", { underline: true });
  const addr = order?.shipping_address || {};
  doc
    .fontSize(10)
    .fillColor("#222222")
    .text(
      `${addr.full_name || addr.recipient_name || ""} ${
        addr.phone ? `(${addr.phone})` : ""
      }`.trim()
    )
    .text(addr.address_line1 || "")
    .text(
      [addr.address_line2, addr.city, addr.state, addr.postal_code]
        .filter(Boolean)
        .join(", ")
    );

  // Items
  doc.moveDown(1);
  doc.fillColor("#000000").fontSize(11).text("Items", { underline: true });
  doc.moveDown(0.4);

  for (const item of order?.items || []) {
    const specs = [
      item.shoe_size ? `Size: ${item.shoe_size}` : "",
      item.string_tension_lbs ? `${item.string_tension_lbs} lbs` : "",
    ]
      .filter(Boolean)
      .join(", ");
    const brandPart = item.brand ? ` (${item.brand})` : "";
    const specPart = specs ? ` [${specs}]` : "";
    const qty = Number(item.quantity || 1);
    const unit = Number(item.unit_price ?? item.price ?? 0);
    const lineTotal = Number(item.line_total ?? qty * unit);

    doc
      .fontSize(10)
      .fillColor("#111111")
      .text(
        `${item.name || "Court Gear"}${brandPart}${specPart} — Qty: ${qty} × ₹${money(
          unit
        )} = ₹${money(lineTotal)}`
      );
  }

  // Pricing Summary
  doc.moveDown(1);
  const pricing = order?.pricing || {};
  const discount = Number(
    pricing.coupon_discount ?? pricing.discount_amount ?? 0
  );

  doc
    .fontSize(10)
    .fillColor("#222222")
    .text(`Subtotal: ₹${money(pricing.subtotal)}`, {
      width: contentWidth,
      align: "right",
    })
    .text(`Shipping Fee: ₹${money(pricing.shipping_fee)}`, {
      width: contentWidth,
      align: "right",
    });

  if (Number(pricing.tax_amount || 0) > 0) {
    doc.text(`Tax: ₹${money(pricing.tax_amount)}`, {
      width: contentWidth,
      align: "right",
    });
  }

  if (discount > 0) {
    const label = order?.coupon_code_snapshot
      ? `Discount (${order.coupon_code_snapshot})`
      : "Discount";
    doc.text(`${label}: -₹${money(discount)}`, {
      width: contentWidth,
      align: "right",
    });
  }

  doc.moveDown(0.4);
  doc
    .fontSize(12)
    .fillColor("#000000")
    .text(
      `Total Amount: ₹${money(pricing.total_amount ?? order?.total_amount)}`,
      { width: contentWidth, align: "right" }
    );

  doc.end();
};