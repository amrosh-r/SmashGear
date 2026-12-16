import { PDFDocument } from "pdfkit"; // Supports named export in ESM builds

export const streamOrderInvoicePdf = (order, res) => {
  const doc = new PDFDocument({ margin: 48, size: "A4" });
  const safeFileName = `SmashGear-Invoice-${order.order_number}.pdf`;

  res.setHeader("Content-Type", "application/pdf");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="${safeFileName}"`
  );

  doc.pipe(res);

  // Header
  doc.fontSize(20).text("SMASHGEAR", { continued: true });
  doc.fontSize(11).text("  |  Tax / Order Invoice", { align: "right" });
  doc.moveDown(0.5);
  doc
    .fontSize(10)
    .fillColor("#444444")
    .text(`Invoice / Order No: ${order.order_number}`)
    .text(
      `Order Date: ${new Date(order.created_at).toLocaleString("en-IN")}`
    )
    .text(
      `Order Status: ${order.order_status}  |  Payment: ${order.payment_method} (${order.payment_status})`
    );

  doc.moveDown(1);
  doc.fillColor("#000000").fontSize(11).text("Shipping Address:", { underline: true });
  const addr = order.shipping_address || {};
  doc
    .fontSize(10)
    .text(`${addr.full_name || ""} (${addr.phone || ""})`)
    .text(addr.address_line1 || "")
    .text(
      [addr.address_line2, addr.city, addr.state, addr.postal_code]
        .filter(Boolean)
        .join(", ")
    );

  doc.moveDown(1);
  doc.fontSize(11).text("Items:", { underline: true });
  doc.moveDown(0.4);

  for (const item of order.items || []) {
    const tensionLabel = item.string_tension_lbs
      ? ` [${item.string_tension_lbs} lbs]`
      : "";
    doc
      .fontSize(10)
      .text(
        `${item.name}${tensionLabel} (${item.brand}) — Qty: ${item.quantity} × ₹${item.unit_price} = ₹${item.line_total}`
      );
  }

  doc.moveDown(1);
  const pricing = order.pricing || {};
  doc
    .fontSize(10)
    .text(`Subtotal: ₹${Number(pricing.subtotal || 0).toFixed(2)}`, {
      align: "right",
    })
    .text(`Shipping Fee: ₹${Number(pricing.shipping_fee || 0).toFixed(2)}`, {
      align: "right",
    });

  if (Number(pricing.tax_amount || 0) > 0) {
    doc.text(`Tax: ₹${Number(pricing.tax_amount).toFixed(2)}`, {
      align: "right",
    });
  }

  if (Number(pricing.discount_amount || 0) > 0) {
    doc.text(`Discount: -₹${Number(pricing.discount_amount).toFixed(2)}`, {
      align: "right",
    });
  }

  doc.moveDown(0.4);
  doc
    .fontSize(12)
    .text(`Total Amount: ₹${Number(pricing.total_amount || 0).toFixed(2)}`, {
      align: "right",
    });

  doc.end();
};