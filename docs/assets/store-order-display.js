/**
 * Shared order line-item display helpers (quantity, unit price, subtotal).
 */
(function (global) {
  function orderQuantity(data) {
    data = data || {};
    return Math.max(parseInt(data.quantity, 10) || 1, 1);
  }

  function orderUnitCents(data) {
    data = data || {};
    if (data.price_usd_cents != null) {
      return Number(data.price_usd_cents);
    }
    if (data.unit_price_usd_cents != null) {
      return Number(data.unit_price_usd_cents);
    }
    const qty = orderQuantity(data);
    if (data.item_subtotal_cents != null && qty > 0) {
      return Math.round(Number(data.item_subtotal_cents) / qty);
    }
    return null;
  }

  function formatProductName(name) {
    return (
      String(name || "")
        .replace(/\s*\(Round\s*1\)\s*/gi, " ")
        .replace(/\s+/g, " ")
        .trim() || "\u2014"
    );
  }

  /** @deprecated Use formatProductName; quantity is always a separate row. */
  function formatProductWithQty(name, _qty) {
    return formatProductName(name);
  }

  function shouldShowUsdBreakdown(data) {
    data = data || {};
    return (
      data.item_subtotal_cents != null ||
      data.total_cents != null ||
      data.shipping_cents != null ||
      data.tax_cents != null
    );
  }

  function formatUsd(cents) {
    if (cents == null) {
      return "\u2014";
    }
    return "$" + (Number(cents) / 100).toFixed(2);
  }

  function itemSubtotalCents(data) {
    data = data || {};
    if (data.item_subtotal_cents != null) {
      return Number(data.item_subtotal_cents);
    }
    const unit = orderUnitCents(data);
    if (unit != null) {
      return unit * orderQuantity(data);
    }
    return null;
  }

  global.PiWalletStoreOrderDisplay = {
    orderQuantity: orderQuantity,
    orderUnitCents: orderUnitCents,
    itemSubtotalCents: itemSubtotalCents,
    formatProductName: formatProductName,
    formatProductWithQty: formatProductWithQty,
    shouldShowUsdBreakdown: shouldShowUsdBreakdown,
    formatUsd: formatUsd,
  };
})(typeof window !== "undefined" ? window : globalThis);