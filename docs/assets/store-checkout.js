/**
 * PiWalletSV store checkout — calls store API from purchase buttons.
 */
(function () {
  const cfgEl = document.getElementById("piwalletsv-store-config");
  if (!cfgEl) {
    return;
  }

  const apiUrl = (cfgEl.dataset.apiUrl || "").replace(/\/$/, "");
  const devBanner = cfgEl.dataset.devBanner || "";
  const MAX_QUANTITY = 10;

  if (devBanner && !document.querySelector(".piwalletsv-store-banner")) {
    const banner = document.createElement("div");
    banner.className = "piwalletsv-store-banner";
    banner.textContent = devBanner;
    const main = document.querySelector(".md-content");
    if (main && main.firstChild) {
      main.insertBefore(banner, main.firstChild);
    }
  }

  if (!apiUrl) {
    document.querySelectorAll("[data-store-checkout]").forEach(function (btn) {
      btn.disabled = true;
      btn.title = "Store API URL not configured for this build";
    });
    return;
  }

  (function injectOosStyles() {
    const id = "piwalletsv-store-oos-styles";
    if (document.getElementById(id)) {
      return;
    }
    const el = document.createElement("style");
    el.id = id;
    el.textContent =
      ".md-typeset .piwalletsv-store-actions button.md-button:disabled," +
      ".md-typeset .piwalletsv-store-actions button.md-button.piwalletsv-store-oos{" +
      "cursor:not-allowed!important;filter:grayscale(.45)!important;opacity:.5!important;" +
      "pointer-events:none!important;box-shadow:none!important}";
    document.head.appendChild(el);
  })();

  const stockBySku = {};

  function setBusy(btn, busy) {
    if (btn.classList.contains("piwalletsv-store-oos")) {
      return;
    }
    btn.disabled = busy;
    btn.setAttribute("aria-busy", busy ? "true" : "false");
  }

  function showError(btn, message) {
    let el = btn.parentElement.querySelector(".piwalletsv-store-error");
    if (!el) {
      el = document.createElement("p");
      el.className = "piwalletsv-store-error";
      btn.parentElement.appendChild(el);
    }
    el.textContent = message;
  }

  function selectedShipCountry() {
    const select = document.querySelector("[data-store-ship-country]");
    const country = ((select && select.value) || "").trim().toUpperCase();
    if (!country || country.length !== 2) {
      return null;
    }
    return country;
  }

  function selectedQuantity() {
    const select = document.querySelector("[data-store-quantity]");
    const raw = select ? parseInt(String(select.value || "1"), 10) : 1;
    if (!Number.isFinite(raw) || raw < 1) {
      return 1;
    }
    return Math.min(raw, MAX_QUANTITY);
  }

  function shippingZoneForCountry(country) {
    return country === "US" ? "US" : "international";
  }

  function applyCheckoutEnabled() {
    document.querySelectorAll("[data-store-checkout]").forEach(function (btn) {
      if (btn.classList.contains("piwalletsv-store-oos")) {
        return;
      }
      btn.disabled = false;
      btn.removeAttribute("aria-disabled");
      btn.removeAttribute("title");
    });
  }

  function promptShipCountry() {
    const prefs = document.querySelector(".piwalletsv-store-checkout-prefs");
    const select = document.querySelector("[data-store-ship-country]");
    if (!select) {
      return;
    }
    const box = prefs || select.closest(".piwalletsv-store-ship-country") || select;
    box.classList.add("piwalletsv-store-ship-country--needed");
    let note = box.querySelector(".piwalletsv-store-ship-note");
    if (!note) {
      note = document.createElement("span");
      note.className = "piwalletsv-store-ship-note";
      note.setAttribute("role", "alert");
      box.appendChild(note);
    }
    note.textContent = "Choose where to ship first.";
    box.scrollIntoView({ behavior: "smooth", block: "center" });
    select.focus({ preventScroll: true });
  }

  function clearShipCountryPrompt() {
    const box = document.querySelector(".piwalletsv-store-ship-country--needed");
    if (!box) {
      return;
    }
    box.classList.remove("piwalletsv-store-ship-country--needed");
    const note = box.querySelector(".piwalletsv-store-ship-note");
    if (note) {
      note.remove();
    }
  }

  function applyStockUi() {
    document.querySelectorAll("[data-store-listing]").forEach(function (el) {
      el.hidden = !stockBySku[el.getAttribute("data-store-listing")];
    });

    const qtyWanted = selectedQuantity();

    document.querySelectorAll("[data-store-stock]").forEach(function (el) {
      const sku = el.getAttribute("data-store-stock");
      const info = stockBySku[sku];
      if (!info) {
        el.hidden = true;
        return;
      }
      el.hidden = false;
      const insufficient =
        info.track_inventory &&
        typeof info.available === "number" &&
        info.available < qtyWanted;
      if (!info.track_inventory || (info.in_stock && !insufficient)) {
        el.className = "piwalletsv-store-stock piwalletsv-store-stock--in";
        el.textContent = "IN STOCK";
      } else {
        el.className = "piwalletsv-store-stock piwalletsv-store-stock--out";
        el.textContent = insufficient ? "NOT ENOUGH STOCK" : "OUT OF STOCK";
      }
    });

    document.querySelectorAll("[data-store-follow]").forEach(function (el) {
      const sku = el.getAttribute("data-store-follow");
      const info = stockBySku[sku];
      const oos = info && info.track_inventory && !info.in_stock;
      el.hidden = !oos;
    });

    document.querySelectorAll("[data-store-checkout]").forEach(function (btn) {
      const sku = btn.getAttribute("data-sku");
      const info = stockBySku[sku];
      btn.classList.remove("piwalletsv-store-oos");
      if (!info || !info.track_inventory) {
        return;
      }
      const insufficient =
        typeof info.available === "number" && info.available < qtyWanted;
      if (!info.in_stock || insufficient) {
        btn.disabled = true;
        btn.classList.add("piwalletsv-store-oos");
        btn.setAttribute("aria-disabled", "true");
        btn.title = insufficient ? "Not enough stock for this quantity" : "Out of stock";
      }
    });
    applyCheckoutEnabled();
  }

  async function loadInventory() {
    try {
      const resp = await fetch(apiUrl + "/v1/inventory");
      const data = await resp.json();
      if (!resp.ok) {
        applyCheckoutEnabled();
        return;
      }
      (data.products || []).forEach(function (p) {
        stockBySku[p.sku] = p;
      });
      applyStockUi();
    } catch (_err) {
      applyCheckoutEnabled();
    }
  }

  async function postCheckout(path, sku, shippingZone, country, quantity) {
    const body = { sku: sku, shipping_zone: shippingZone, quantity: quantity };
    if (country) {
      body.country = country;
    }
    const resp = await fetch(apiUrl + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await resp.json().catch(function () {
      return {};
    });
    if (!resp.ok) {
      if (resp.status === 409) {
        throw new Error("Out of stock — this batch is sold out.");
      }
      throw new Error(data.error || "checkout failed");
    }
    return data;
  }

  const countrySelect = document.querySelector("[data-store-ship-country]");
  if (countrySelect) {
    countrySelect.addEventListener("change", clearShipCountryPrompt);
  }
  const quantitySelect = document.querySelector("[data-store-quantity]");
  if (quantitySelect) {
    quantitySelect.addEventListener("change", applyStockUi);
  }
  applyCheckoutEnabled();
  loadInventory();

  document.querySelectorAll("[data-store-checkout]").forEach(function (btn) {
    btn.addEventListener("click", async function () {
      const sku = btn.getAttribute("data-sku");
      const method = btn.getAttribute("data-store-checkout");
      if (!sku || !method) {
        return;
      }
      const country = selectedShipCountry();
      if (!country) {
        promptShipCountry();
        return;
      }
      const quantity = selectedQuantity();
      const zone = shippingZoneForCountry(country);
      setBusy(btn, true);
      try {
        if (method === "stripe") {
          const data = await postCheckout("/v1/checkout/stripe", sku, zone, country, quantity);
          if (data.checkout_url) {
            window.location.href = data.checkout_url;
            return;
          }
          throw new Error("missing checkout URL");
        }
        if (method === "bsv") {
          window.location.href =
            "/store/checkout-bsv/?sku=" +
            encodeURIComponent(sku) +
            "&country=" +
            encodeURIComponent(country) +
            "&quantity=" +
            encodeURIComponent(String(quantity));
          return;
        }
      } catch (err) {
        showError(btn, err.message || String(err));
        setBusy(btn, false);
        applyCheckoutEnabled();
        if ((err.message || "").indexOf("Out of stock") >= 0) {
          loadInventory();
        }
      }
    });
  });

  const successEl = document.getElementById("piwalletsv-order-success");
  if (successEl && apiUrl) {
    const orderId = new URLSearchParams(window.location.search).get("order_id");
    if (!orderId) {
      const note = successEl.querySelector("[data-missing-order-id]");
      if (note) {
        note.hidden = false;
      }
    } else {
      const idEl = document.getElementById("piwalletsv-order-id");
      if (idEl) {
        idEl.textContent = orderId;
      }
      const track = document.getElementById("piwalletsv-track-order");
      if (track) {
        track.href = "/store/order-status/?order_id=" + encodeURIComponent(orderId);
      }

      void (async function loadSuccess() {
        const resp = await fetch(apiUrl + "/v1/orders/" + encodeURIComponent(orderId));
        const data = await resp.json();
        if (!resp.ok) {
          return;
        }
        const statusEl = successEl.querySelector("[data-order-status-label]");
        if (statusEl) {
          if (data.status === "shipped") {
            statusEl.textContent = "Shipped";
          } else if (data.status === "fulfilled") {
            statusEl.textContent = "Ready to ship";
          } else if (data.status === "cancelled") {
            statusEl.textContent = "Cancelled";
          } else if (data.status === "refunded") {
            statusEl.textContent = "Refunded";
          } else {
            statusEl.textContent = "Payment confirmed";
          }
        }
        const trackingNote = successEl.querySelector("[data-tracking-note]");
        if (trackingNote) {
          const safeUrl =
            data.shipment && data.shipment.tracking_url
              ? (function (url) {
                  const raw = String(url || "").trim();
                  if (!/^https:\/\//i.test(raw)) {
                    return "";
                  }
                  try {
                    const parsed = new URL(raw);
                    return parsed.protocol === "https:" ? parsed.href : "";
                  } catch (_err) {
                    return "";
                  }
                })(data.shipment.tracking_url)
              : "";
          trackingNote.hidden = !safeUrl;
          if (!trackingNote.hidden) {
            const link = trackingNote.querySelector("[data-tracking-link]");
            if (link) {
              link.href = safeUrl;
              link.rel = "noopener noreferrer";
              link.target = "_blank";
            }
          }
        }
      })();
    }
  }
})();