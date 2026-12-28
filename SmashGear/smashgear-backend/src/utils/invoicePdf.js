import fs from "fs";
import { PDFDocument } from "pdfkit";

const money = (v) => Number(v || 0).toFixed(2);
const inr = (v) => `INR ${money(v)}`;

const drawLogo = (doc, x, y, logoPath) => {
  if (logoPath && fs.existsSync(logoPath)) {
    try {
      doc.image(logoPath, x, y, { fit: [42, 42] });
      return;
    } catch {
      // fallback to vector badge
    }
  }

  doc.save();
  doc.circle(x + 21, y + 21, 20).fillColor("#0E1116").fill();
  doc
    .circle(x + 21, y + 21, 19)
    .lineWidth(1.5)
    .strokeColor("#95E116")
    .stroke();
  doc
    .moveTo(x + 12, y + 27)
    .lineTo(x + 30, y + 15)
    .lineWidth(3)
    .lineCap("round")
    .strokeColor("#95E116")
    .stroke();
  doc.circle(x + 30, y + 13, 2.5).fillColor("#B0FE3B").fill();
  doc.restore();
};

export const streamOrderInvoicePdf = (order, res, options = {}) => {
  const doc = new PDFDocument({ margin: 40, size: "A4" });
  const left = 40;
  const contentWidth = doc.page.width - left * 2;
  const orderNo = String(order?.order_number || order?._id || "ORDER").replace(
    /[^\w-]/g,
    "-"
  );

  const LIME = "#95E116";
  const OBSIDIAN = "#0E1116";
  const SLATE = "#1F2937";
  const MUTED = "#6B7280";

  res.setHeader("Content-Type", "application/pdf");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="SmashGear-Invoice-${orderNo}.pdf"`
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

  const bannerH = 84;
  doc.rect(0, 0, doc.page.width, bannerH).fillColor(OBSIDIAN).fill();
  doc.rect(0, bannerH - 4, doc.page.width, 4).fillColor(LIME).fill();

  drawLogo(doc, left, 20, options.logoPath);

  doc.fontSize(20).fillColor("#FFFFFF").text("SMASHGEAR", left + 54, 22);
  doc
    .fontSize(8.5)
    .fillColor(LIME)
    .text("COURT GEAR · TAX / ORDER INVOICE", left + 54, 46);

  doc.fontSize(9.5).fillColor("#E5E7EB").text(`#${orderNo}`, left, 26, {
    width: contentWidth,
    align: "right",
  });
  doc
    .fontSize(8.5)
    .fillColor("#9CA3AF")
    .text(`Status: ${order?.order_status || "PLACED"}`, left, 44, {
      width: contentWidth,
      align: "right",
    });

  doc.y = bannerH + 22;
  const createdAt = order?.created_at || order?.createdAt || Date.now();
  const addr = order?.shipping_address || {};
  const gap = 14;
  const boxW = (contentWidth - gap) / 2;
  const boxY = doc.y;

  doc
    .roundedRect(left, boxY, boxW, 82, 8)
    .fillColor("#F8FAFC")
    .fill()
    .lineWidth(1)
    .strokeColor("#E2E8F0")
    .stroke();

  doc.fontSize(8).fillColor(MUTED).text("ORDER DETAILS", left + 14, boxY + 12);
  doc
    .fontSize(9.5)
    .fillColor(SLATE)
    .text(`Date: ${new Date(createdAt).toLocaleString("en-IN")}`, left + 14, boxY + 28)
    .text(
      `Payment: ${order?.payment_method || "COD"} (${order?.payment_status || "PENDING"})`,
      left + 14,
      boxY + 45
    )
    .text(
      `AWB: ${order?.tracking?.tracking_number || "Pending"}`,
      left + 14,
      boxY + 62
    );

  const rightX = left + boxW + gap;
  doc
    .roundedRect(rightX, boxY, boxW, 82, 8)
    .fillColor("#F8FAFC")
    .fill()
    .lineWidth(1)
    .strokeColor("#E2E8F0")
    .stroke();

  doc
    .fontSize(8)
    .fillColor(MUTED)
    .text("SHIPPING ADDRESS", rightX + 14, boxY + 12);
  doc
    .fontSize(9.5)
    .fillColor(SLATE)
    .text(
      `${addr.full_name || addr.recipient_name || ""}${
        addr.phone ? ` · ${addr.phone}` : ""
      }`,
      rightX + 14,
      boxY + 28,
      { width: boxW - 28 }
    )
    .text(addr.address_line1 || "", { width: boxW - 28 })
    .text(
      [addr.address_line2, addr.city, addr.state, addr.postal_code]
        .filter(Boolean)
        .join(", "),
      { width: boxW - 28 }
    );

  const tableTop = boxY + 104;
  const colItem = left;
  const colQty = left + contentWidth * 0.54;
  const colUnit = left + contentWidth * 0.65;
  const colTotal = left + contentWidth * 0.81;

  doc.roundedRect(left, tableTop, contentWidth, 26, 6).fillColor(SLATE).fill();
  doc.fontSize(8.5).fillColor("#FFFFFF");
  doc.text("ITEM", colItem + 12, tableTop + 9);
  doc.text("QTY", colQty, tableTop + 9, { width: 42, align: "center" });
  doc.text("UNIT", colUnit, tableTop + 9, { width: 76, align: "right" });
  doc.text("TOTAL", colTotal, tableTop + 9, {
    width: contentWidth * 0.19 - 12,
    align: "right",
  });

  let y = tableTop + 36;
  const items = order?.items || [];

  items.forEach((item, idx) => {
    const qty = Number(item.quantity || 1);
    const unit = Number(item.unit_price ?? item.price ?? 0);
    const lineTotal = Number(item.line_total ?? qty * unit);
    const sizeVal = item.shoe_size || item.size_uk || item.size || "";
    const specs = [
      item.brand || "",
      sizeVal ? `UK ${sizeVal}` : "",
      item.string_tension_lbs ? `${item.string_tension_lbs} lbs` : "",
    ]
      .filter(Boolean)
      .join(" · ");

    const startY = y;
    if (idx % 2 === 1) {
      doc.rect(left, startY - 6, contentWidth, 42).fillColor("#F9FAFB").fill();
    }

    doc
      .fontSize(9.5)
      .fillColor(SLATE)
      .text(item.name || "Court Gear", colItem + 12, startY, {
        width: contentWidth * 0.52,
      });

    let afterTitleY = doc.y;
    if (specs) {
      doc
        .fontSize(8)
        .fillColor(MUTED)
        .text(specs, colItem + 12, afterTitleY + 2, {
          width: contentWidth * 0.52,
        });
      afterTitleY = doc.y;
    }

    doc.fontSize(9.5).fillColor(SLATE);
    doc.text(String(qty), colQty, startY, { width: 42, align: "center" });
    doc.text(inr(unit), colUnit, startY, { width: 76, align: "right" });
    doc.text(inr(lineTotal), colTotal, startY, {
      width: contentWidth * 0.19 - 12,
      align: "right",
    });

    y = Math.max(afterTitleY, startY + 22) + 14;
    doc
      .moveTo(left, y - 6)
      .lineTo(left + contentWidth, y - 6)
      .strokeColor("#E5E7EB")
      .lineWidth(0.6)
      .stroke();
  });

  const pricing = order?.pricing || {};
  const discount = Number(
    pricing.coupon_discount ?? pricing.discount_amount ?? 0
  );
  const boxWidth = 260;
  const boxX = left + contentWidth - boxWidth;
  let ty = y + 12;

  const addRow = (label, value, highlight = false) => {
    doc
      .fontSize(highlight ? 11 : 9.5)
      .fillColor(highlight ? OBSIDIAN : MUTED)
      .text(label, boxX, ty, { width: 135 })
      .fillColor(highlight ? OBSIDIAN : SLATE)
      .text(value, boxX + 135, ty, { width: 125, align: "right" });
    ty += highlight ? 22 : 17;
  };

  addRow("Subtotal", inr(pricing.subtotal));
  addRow("Shipping Fee", inr(pricing.shipping_fee));
  if (Number(pricing.tax_amount || 0) > 0) {
    addRow("Tax", inr(pricing.tax_amount));
  }
  if (discount > 0) {
    const label = order?.coupon_code_snapshot
      ? `Discount (${order.coupon_code_snapshot})`
      : "Discount";
    addRow(label, `-${inr(discount)}`);
  }

  doc
    .roundedRect(boxX - 8, ty + 2, boxWidth + 16, 32, 6)
    .fillColor(OBSIDIAN)
    .fill();
  doc.rect(boxX - 8, ty + 2, 4, 32).fillColor(LIME).fill();

  doc
    .fontSize(10.5)
    .fillColor("#FFFFFF")
    .text("TOTAL AMOUNT", boxX + 4, ty + 12, { width: 120 })
    .fillColor(LIME)
    .text(
      inr(pricing.total_amount ?? order?.total_amount),
      boxX + 124,
      ty + 12,
      { width: 128, align: "right" }
    );

  doc
    .fontSize(8.5)
    .fillColor(MUTED)
    .text(
      "Thank you for playing with SmashGear. Computer-generated invoice.",
      left,
      doc.page.height - 56,
      { width: contentWidth, align: "center" }
    );

  doc.end();
};