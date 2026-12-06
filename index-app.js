(() => {
  const CART_STORAGE_KEY = "zonapet-carrito-v1";
  const elements = {
    cartCount: document.getElementById("cartCount"),
    cartEmpty: document.getElementById("cartEmpty"),
    cartItems: document.getElementById("cartItems"),
    cartTotal: document.getElementById("cartTotal"),
    categoryFilter: document.getElementById("categoryFilter"),
    catalogSummary: document.getElementById("catalogSummary"),
    clearCart: document.getElementById("clearCart"),
    clearSearch: document.getElementById("clearSearch"),
    inventorySection: document.getElementById("inventorySection"),
    inventoryAccess: document.getElementById("inventoryAccess"),
    inventoryAccessMessage: document.getElementById("inventoryAccessMessage"),
    inventoryLoginForm: document.getElementById("inventoryLoginForm"),
    inventoryLoginButton: document.getElementById("inventoryLoginButton"),
    inventoryEmail: document.getElementById("inventoryEmail"),
    inventoryPassword: document.getElementById("inventoryPassword"),
    inventorySignOut: document.getElementById("inventorySignOut"),
    inventoryAdminPanel: document.getElementById("inventoryAdminPanel"),
    inventoryAccountEmail: document.getElementById("inventoryAccountEmail"),
    inventoryStatus: document.getElementById("inventoryStatus"),
    inventoryLoading: document.getElementById("inventoryLoading"),
    inventoryRows: document.getElementById("inventoryRows"),
    inventoryMovementRows: document.getElementById("inventoryMovementRows"),
    shopLayout: document.querySelector(".shop-layout"),
    loadingState: document.getElementById("loadingState"),
    productGrid: document.getElementById("productGrid"),
    searchInput: document.getElementById("searchInput"),
    statusMessage: document.getElementById("statusMessage"),
    toast: document.getElementById("toast")
  };
  const money = new Intl.NumberFormat("es-VE", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
  let catalog = { categories: [], products: [], variants: [], images: [] };
  let productsById = new Map();
  let variantsBySku = new Map();
  let selectedVariants = new Map();
  let cart = readCart();
  let toastTimer;
  let inventoryVisible = false;

  function readCart() {
    try {
      const saved = JSON.parse(localStorage.getItem(CART_STORAGE_KEY) || "[]");
      if (!Array.isArray(saved)) return {};
      return saved.reduce((items, item) => {
        const sku = String(item && item.sku || "").trim();
        const quantity = Number(item && item.quantity);
        if (sku && Number.isInteger(quantity) && quantity > 0) {
          items[sku] = { sku, quantity };
        }
        return items;
      }, {});
    } catch (error) {
      console.warn("No se pudo recuperar el carrito local:", error);
      return {};
    }
  }

  function saveCart() {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(Object.values(cart)));
    } catch (error) {
      console.warn("No se pudo guardar el carrito en este navegador:", error);
      showToast("No se pudo guardar el carrito en este dispositivo.");
    }
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function normalize(value) {
    return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  }

  function isTrue(value) {
    return value === true || String(value).toLowerCase() === "true";
  }

  function safeImageUrl(value) {
    const raw = String(value || "").trim();
    if (!raw || raw.toUpperCase().includes("TU-PROYECTO")) return "";
    try {
      const url = new URL(raw, window.location.href);
      return url.protocol === "https:" || url.protocol === "http:" ? url.href : "";
    } catch (error) {
      return "";
    }
  }

  function getProductVariants(product) {
    return catalog.variants
      .filter(variant => String(variant.producto_id) === String(product.id))
      .sort((a, b) => String(a.sku).localeCompare(String(b.sku), "es"));
  }

  function getProductImages(product, color) {
    const colorKey = normalize(color);
    return catalog.images
      .filter(image =>
        String(image.producto_id) === String(product.id) &&
        normalize(image.color) === colorKey
      )
      .sort((a, b) => {
        const principalOrder = Number(isTrue(b.es_principal)) - Number(isTrue(a.es_principal));
        return principalOrder || Number(a.orden || 0) - Number(b.orden || 0);
      });
  }

  function getImageUrl(product, variant) {
    const images = getProductImages(product, variant ? variant.color : "");
    const selected = images.find(image => safeImageUrl(image.url_imagen));
    return selected ? safeImageUrl(selected.url_imagen) : "";
  }

  function formatPrice(value) {
    const price = parsePrice(value);
    return price === null ? "Precio no disponible" : money.format(price);
  }

  function parsePrice(value) {
    if (value === null || value === undefined || String(value).trim() === "") return null;
    const price = Number(value);
    return Number.isFinite(price) && price >= 0 ? price : null;
  }

  function showToast(message) {
    elements.toast.textContent = message;
    elements.toast.classList.add("is-visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => elements.toast.classList.remove("is-visible"), 2400);
  }

  function showFatalError(error) {
    elements.loadingState.hidden = true;
    elements.statusMessage.hidden = false;
    elements.statusMessage.className = "status-message status-error";
    elements.statusMessage.textContent = error.message || "No se pudo cargar el catálogo.";
  }

  function imagePlaceholder() {
    const placeholder = element("div", "product-image-placeholder");
    const icon = element("i", "bi bi-image");
    icon.setAttribute("aria-hidden", "true");
    placeholder.append(icon);
    return placeholder;
  }

  function renderProductImage(container, product, variant) {
    container.replaceChildren();
    const url = getImageUrl(product, variant);
    if (!url) {
      container.append(imagePlaceholder());
      return;
    }

    const image = element("img", "product-image");
    image.src = url;
    image.alt = `${product.nombre}${variant && variant.color ? `, color ${variant.color}` : ""}`;
    image.loading = "lazy";
    image.addEventListener("error", () => container.replaceChildren(imagePlaceholder()), { once: true });
    container.append(image);
  }

  function createProductCard(product) {
    const category = catalog.categories.find(item => String(item.id) === String(product.categoria_id));
    const variants = getProductVariants(product);
    const card = element("article", "product-card");
    const photo = element("div", "product-photo");
    const content = element("div", "product-content");
    const categoryLabel = element("p", "product-category", category ? category.nombre : "Mascotas");
    const name = element("h3", "product-name", product.nombre);
    const sku = element("p", "product-sku", `Código: ${product.sku_base || "—"}`);
    const variantLabel = element("label", "variant-label", "Color y talla");
    const variantSelect = element("select", "variant-select");
    const variantDetails = element("div", "variant-details");
    const stockText = element("span", "stock-text");
    const price = element("strong", "product-price");
    const addButton = element("button", "add-to-cart");
    const addIcon = element("i", "bi bi-basket-plus");
    const addText = element("span", "", "Agregar al carrito");

    variantLabel.htmlFor = `variant-${product.id}`;
    variantSelect.id = variantLabel.htmlFor;
    variantSelect.setAttribute("aria-label", `Selecciona color y talla para ${product.nombre}`);
    addIcon.setAttribute("aria-hidden", "true");
    addButton.type = "button";
    addButton.append(addIcon, addText);
    addButton.addEventListener("click", () => addToCart(product, getSelectedVariant(product, variantSelect)));

    if (!variants.length) {
      const option = element("option", "", "Sin variantes activas");
      option.value = "";
      option.disabled = true;
      option.selected = true;
      variantSelect.append(option);
      variantSelect.disabled = true;
      stockText.textContent = "Sin variantes disponibles";
      price.textContent = "Precio no disponible";
      addButton.disabled = true;
    } else {
      variants.forEach((variant, index) => {
        const stock = Number(variant.stock);
        const validStock = Number.isFinite(stock) && stock > 0;
        const option = element(
          "option",
          "",
          [variant.color, variant.talla, variant.sku].filter(Boolean).join(" · ")
        );
        option.value = String(variant.sku);
        option.disabled = !validStock;
        variantSelect.append(option);
        if (validStock && !selectedVariants.has(String(product.id))) {
          selectedVariants.set(String(product.id), String(variant.sku));
          variantSelect.value = String(variant.sku);
        }
        if (index === variants.length - 1 && !selectedVariants.has(String(product.id))) {
          variantSelect.value = String(variants[0].sku);
        }
      });

      const updateVariantDetails = () => {
        const variant = getSelectedVariant(product, variantSelect);
        if (!variant) {
          stockText.textContent = "Sin stock disponible";
          price.textContent = "Precio no disponible";
          addButton.disabled = true;
          renderProductImage(photo, product, null);
          return;
        }
        selectedVariants.set(String(product.id), String(variant.sku));
        const stock = Number(variant.stock);
        stockText.textContent = Number.isFinite(stock) && stock > 0 ? `Stock: ${stock}` : "Agotado";
        price.textContent = formatPrice(variant.precio_bcv_usd);
        addButton.disabled = !Number.isFinite(stock) || stock <= 0 || parsePrice(variant.precio_bcv_usd) === null;
        renderProductImage(photo, product, variant);
      };
      variantSelect.addEventListener("change", updateVariantDetails);
      updateVariantDetails();
    }

    variantDetails.append(stockText, price);
    content.append(categoryLabel, name, sku, variantLabel, variantSelect, variantDetails, addButton);
    card.append(photo, content);
    return card;
  }

  function getSelectedVariant(product, select) {
    const sku = select.value || selectedVariants.get(String(product.id));
    return getProductVariants(product).find(variant => String(variant.sku) === String(sku)) || null;
  }

  function renderCategories() {
    elements.categoryFilter.replaceChildren();
    elements.categoryFilter.append(new Option("Todas las categorías", ""));
    catalog.categories.forEach(category => {
      elements.categoryFilter.append(new Option(category.nombre, String(category.id)));
    });
  }

  function getVisibleProducts() {
    const search = normalize(elements.searchInput.value.trim());
    const categoryId = elements.categoryFilter.value;
    return catalog.products.filter(product => {
      if (categoryId && String(product.categoria_id) !== categoryId) return false;
      if (!search) return true;
      const category = catalog.categories.find(item => String(item.id) === String(product.categoria_id));
      const searchable = normalize([
        product.nombre,
        product.sku_base,
        category && category.nombre,
        ...getProductVariants(product).map(variant => `${variant.sku} ${variant.color} ${variant.talla}`)
      ].join(" "));
      return searchable.includes(search);
    });
  }

  function renderProducts() {
    const products = getVisibleProducts();
    elements.productGrid.replaceChildren();
    elements.clearSearch.hidden = !elements.searchInput.value;
    elements.catalogSummary.textContent = `${products.length} ${products.length === 1 ? "producto" : "productos"}`;
    if (!products.length) {
      elements.productGrid.append(element("p", "no-results", "No encontramos productos con esos filtros."));
      return;
    }
    const fragment = document.createDocumentFragment();
    products.forEach(product => fragment.append(createProductCard(product)));
    elements.productGrid.append(fragment);
  }

  function reconcileCart() {
    const updated = {};
    Object.values(cart).forEach(savedItem => {
      const variant = variantsBySku.get(savedItem.sku);
      const product = variant && productsById.get(String(variant.producto_id));
      const stock = Number(variant && variant.stock);
      const price = variant && parsePrice(variant.precio_bcv_usd);
      if (!variant || !product || !Number.isFinite(stock) || stock <= 0 || price === null) return;
      const quantity = Math.min(savedItem.quantity, stock);
      updated[savedItem.sku] = {
        sku: String(variant.sku),
        quantity,
        productId: String(product.id),
        productName: product.nombre,
        color: variant.color || "",
        size: variant.talla || "",
        price,
        stock,
        imageUrl: getImageUrl(product, variant)
      };
    });
    cart = updated;
    saveCart();
  }

  function addToCart(product, variant) {
    if (!variant) {
      showToast("Selecciona una variante disponible.");
      return;
    }
    const stock = Number(variant.stock);
    const price = parsePrice(variant.precio_bcv_usd);
    if (!Number.isFinite(stock) || stock <= 0) {
      showToast("Esta variante está agotada.");
      return;
    }
    if (price === null) {
      showToast("Esta variante no tiene un precio válido.");
      return;
    }

    const sku = String(variant.sku);
    const currentQuantity = cart[sku] ? cart[sku].quantity : 0;
    if (currentQuantity >= stock) {
      showToast("Ya agregaste todo el stock disponible de esta variante.");
      return;
    }
    cart[sku] = {
      sku,
      quantity: currentQuantity + 1,
      productId: String(product.id),
      productName: product.nombre,
      color: variant.color || "",
      size: variant.talla || "",
      price,
      stock,
      imageUrl: getImageUrl(product, variant)
    };
    saveCart();
    renderCart();
    showToast(`${product.nombre} se agregó al carrito.`);
  }

  function updateCartQuantity(sku, delta) {
    const item = cart[sku];
    if (!item) return;
    const quantity = item.quantity + delta;
    if (quantity <= 0) {
      delete cart[sku];
    } else if (quantity <= item.stock) {
      item.quantity = quantity;
    } else {
      showToast("No hay más stock disponible para esta variante.");
      return;
    }
    saveCart();
    renderCart();
  }

  function createCartItem(item) {
    const row = element("article", "cart-item");
    const details = element("div", "cart-item-details");
    const name = element("strong", "cart-item-name", item.productName);
    const variant = element("p", "cart-item-variant", [item.color, item.size, item.sku].filter(Boolean).join(" · "));
    const lineTotal = element("span", "cart-item-price", formatPrice(item.price * item.quantity));
    const controls = element("div", "quantity-controls");
    const decrease = element("button", "quantity-button", "−");
    const quantity = element("span", "quantity-value", String(item.quantity));
    const increase = element("button", "quantity-button", "+");
    const remove = element("button", "remove-item", "Quitar");

    decrease.type = "button";
    decrease.setAttribute("aria-label", `Reducir cantidad de ${item.productName}`);
    decrease.addEventListener("click", () => updateCartQuantity(item.sku, -1));
    increase.type = "button";
    increase.disabled = item.quantity >= item.stock;
    increase.setAttribute("aria-label", `Aumentar cantidad de ${item.productName}`);
    increase.addEventListener("click", () => updateCartQuantity(item.sku, 1));
    remove.type = "button";
    remove.addEventListener("click", () => {
      delete cart[item.sku];
      saveCart();
      renderCart();
    });
    controls.append(decrease, quantity, increase);
    details.append(name, variant, lineTotal, controls, remove);

    if (item.imageUrl) {
      const image = element("img", "cart-item-image");
      image.src = safeImageUrl(item.imageUrl);
      image.alt = "";
      image.loading = "lazy";
      image.addEventListener("error", () => image.remove(), { once: true });
      row.append(image);
    }
    row.append(details);
    return row;
  }

  function renderCart() {
    const items = Object.values(cart);
    const count = items.reduce((total, item) => total + item.quantity, 0);
    const total = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
    elements.cartCount.textContent = String(count);
    elements.cartCount.setAttribute("aria-label", `${count} ${count === 1 ? "unidad" : "unidades"}`);
    elements.cartTotal.textContent = formatPrice(total);
    elements.cartEmpty.hidden = items.length > 0;
    elements.clearCart.disabled = items.length === 0;
    elements.cartItems.replaceChildren();
    const fragment = document.createDocumentFragment();
    items.forEach(item => fragment.append(createCartItem(item)));
    elements.cartItems.append(fragment);
  }

  function showInventoryMessage(container, message, isError) {
    container.hidden = !message;
    container.textContent = message || "";
    container.className = isError ? "status-message status-error" : "status-message";
  }

  function renderInventoryRows(variants, products) {
    const productsById = new Map(products.map(product => [String(product.id), product]));
    elements.inventoryRows.replaceChildren();

    if (!variants.length) {
      const row = element("tr");
      const empty = element("td", "inventory-empty", "No hay variantes activas para mostrar.");
      empty.colSpan = 4;
      row.append(empty);
      elements.inventoryRows.append(row);
      return;
    }

    const fragment = document.createDocumentFragment();
    variants.forEach(variant => {
      const row = element("tr");
      const productCell = element("td");
      const product = productsById.get(String(variant.producto_id));
      productCell.append(element("strong", "", product ? product.nombre : "Producto no encontrado"));
      productCell.append(element(
        "span",
        "inventory-variant-details",
        [variant.color, variant.talla].filter(Boolean).join(" · ") || "Variante"
      ));

      const skuCell = element("td", "", variant.sku || "—");
      const stock = Number(variant.stock);
      const stockCell = element("td", "inventory-stock", Number.isFinite(stock) ? String(stock) : "—");
      const adjustCell = element("td");
      const form = element("form", "inventory-adjustment");
      const operation = element("select");
      operation.setAttribute("aria-label", `Tipo de ajuste para ${variant.sku}`);
      operation.append(new Option("Agregar", "add"), new Option("Retirar", "remove"));
      const quantity = element("input");
      quantity.type = "number";
      quantity.min = "1";
      quantity.step = "1";
      quantity.required = true;
      quantity.value = "1";
      quantity.setAttribute("aria-label", `Cantidad para ${variant.sku}`);
      const reason = element("input");
      reason.type = "text";
      reason.maxLength = 200;
      reason.required = true;
      reason.placeholder = "Motivo";
      reason.setAttribute("aria-label", `Motivo del ajuste para ${variant.sku}`);
      const submit = element("button", "", "Aplicar");
      submit.type = "submit";
      form.addEventListener("submit", async event => {
        event.preventDefault();
        const amount = Number(quantity.value);
        if (!Number.isSafeInteger(amount) || amount <= 0) {
          showInventoryMessage(elements.inventoryStatus, "La cantidad debe ser un entero positivo.", true);
          return;
        }

        submit.disabled = true;
        showInventoryMessage(elements.inventoryStatus, "", false);
        try {
          const change = operation.value === "remove" ? -amount : amount;
          const newStock = await window.ZonaPetDB.ajustarStock(variant.id, change, reason.value);
          const catalogVariant = catalog.variants.find(item => String(item.id) === String(variant.id));
          if (catalogVariant) catalogVariant.stock = newStock;
          reconcileCart();
          renderProducts();
          renderCart();
          await loadInventory();
          showInventoryMessage(
            elements.inventoryStatus,
            `Ajuste guardado. Existencia actual de ${variant.sku}: ${newStock}.`,
            false
          );
        } catch (error) {
          console.error("Error al ajustar el inventario:", error);
          showInventoryMessage(elements.inventoryStatus, error.message, true);
          submit.disabled = false;
        }
      });

      form.append(operation, quantity, reason, submit);
      adjustCell.append(form);
      row.append(productCell, skuCell, stockCell, adjustCell);
      fragment.append(row);
    });
    elements.inventoryRows.append(fragment);
  }

  function renderInventoryMovements(movements) {
    elements.inventoryMovementRows.replaceChildren();
    if (!movements.length) {
      const row = element("tr");
      const empty = element("td", "inventory-empty", "Todavía no hay movimientos de inventario.");
      empty.colSpan = 5;
      row.append(empty);
      elements.inventoryMovementRows.append(row);
      return;
    }

    const fragment = document.createDocumentFragment();
    movements.forEach(movement => {
      const row = element("tr");
      const timestamp = new Date(movement.created_at);
      const date = Number.isNaN(timestamp.getTime())
        ? "—"
        : new Intl.DateTimeFormat("es-VE", { dateStyle: "short", timeStyle: "short" }).format(timestamp);
      const change = Number(movement.cantidad_cambio);
      const changeText = Number.isFinite(change) && change > 0 ? `+${change}` : String(movement.cantidad_cambio);
      const product = element("td");
      product.append(element("strong", "", movement.producto_nombre || "Producto"));
      product.append(element("span", "inventory-variant-details", movement.sku || "—"));
      row.append(
        element("td", "", date),
        product,
        element("td", "", `${changeText} (saldo: ${movement.cantidad_nueva})`),
        element("td", "", movement.motivo || "—"),
        element("td", "", movement.correo_administrador || "—")
      );
      fragment.append(row);
    });
    elements.inventoryMovementRows.append(fragment);
  }

  async function loadInventory() {
    elements.inventoryLoading.hidden = false;
    showInventoryMessage(elements.inventoryStatus, "", false);
    try {
      const [inventory, movements] = await Promise.all([
        window.ZonaPetDB.obtenerInventario(),
        window.ZonaPetDB.obtenerMovimientosInventario()
      ]);
      renderInventoryRows(inventory.variantes_producto, inventory.productos);
      renderInventoryMovements(movements);
    } finally {
      elements.inventoryLoading.hidden = true;
    }
  }

  function resetInventoryAccess() {
    elements.inventoryAccess.hidden = false;
    elements.inventoryAdminPanel.hidden = true;
    elements.inventorySignOut.hidden = true;
    elements.inventoryAccountEmail.textContent = "";
  }

  async function refreshInventoryAccess() {
    if (!window.ZonaPetDB) {
      throw new Error(window.ZONAPET_CONFIG_ERROR || "No se pudo inicializar la conexión con Supabase.");
    }
    const session = await window.ZonaPetDB.obtenerSesion();
    if (!session) {
      resetInventoryAccess();
      showInventoryMessage(elements.inventoryAccessMessage, "", false);
      return;
    }

    const user = await window.ZonaPetDB.obtenerAdministrador();
    if (!user) {
      resetInventoryAccess();
      elements.inventorySignOut.hidden = false;
      showInventoryMessage(
        elements.inventoryAccessMessage,
        "Esta cuenta no tiene permisos de administrador de inventario.",
        true
      );
      return;
    }

    elements.inventoryAccess.hidden = true;
    elements.inventoryAdminPanel.hidden = false;
    elements.inventorySignOut.hidden = false;
    elements.inventoryAccountEmail.textContent = user.email || "Administrador";
    await loadInventory();
  }

  function showInventory() {
    inventoryVisible = true;
    elements.inventorySection.hidden = false;
    elements.shopLayout.hidden = true;
    refreshInventoryAccess().catch(error => {
      console.error("Error al abrir el inventario:", error);
      resetInventoryAccess();
      showInventoryMessage(elements.inventoryAccessMessage, error.message, true);
    });
  }

  function showCatalog() {
    inventoryVisible = false;
    elements.inventorySection.hidden = true;
    elements.shopLayout.hidden = false;
  }

  document.querySelectorAll("#menuPrincipal a").forEach(link => {
    link.addEventListener("click", event => {
      if (link.getAttribute("href") === "#inventario") {
        event.preventDefault();
        showInventory();
      } else if (link.getAttribute("href") === "#catalogo") {
        event.preventDefault();
        showCatalog();
      }
    });
  });

  elements.inventoryLoginForm.addEventListener("submit", async event => {
    event.preventDefault();
    elements.inventoryLoginButton.disabled = true;
    showInventoryMessage(elements.inventoryAccessMessage, "", false);
    try {
      if (!window.ZonaPetDB) {
        throw new Error(window.ZONAPET_CONFIG_ERROR || "No se pudo inicializar la conexión con Supabase.");
      }
      await window.ZonaPetDB.iniciarSesion(elements.inventoryEmail.value.trim(), elements.inventoryPassword.value);
      elements.inventoryPassword.value = "";
      await refreshInventoryAccess();
    } catch (error) {
      console.error("Error al iniciar sesión de inventario:", error);
      showInventoryMessage(elements.inventoryAccessMessage, error.message, true);
    } finally {
      elements.inventoryLoginButton.disabled = false;
    }
  });

  elements.inventorySignOut.addEventListener("click", async () => {
    elements.inventorySignOut.disabled = true;
    try {
      await window.ZonaPetDB.cerrarSesion();
      resetInventoryAccess();
      showInventoryMessage(elements.inventoryAccessMessage, "Sesión cerrada.", false);
    } catch (error) {
      console.error("Error al cerrar sesión de inventario:", error);
      showInventoryMessage(elements.inventoryStatus, error.message, true);
    } finally {
      elements.inventorySignOut.disabled = false;
    }
  });

  if (window.ZonaPetDB) {
    window.ZonaPetDB.onAuthStateChange((_event, session) => {
      window.setTimeout(() => {
        if (!session) {
          resetInventoryAccess();
        } else if (inventoryVisible) {
          refreshInventoryAccess().catch(error => {
            console.error("Error al validar la sesión de inventario:", error);
            resetInventoryAccess();
            showInventoryMessage(elements.inventoryAccessMessage, error.message, true);
          });
        }
      }, 0);
    });
  }

  async function loadCatalog() {
    elements.loadingState.hidden = false;
    elements.statusMessage.hidden = true;
    try {
      if (window.ZONAPET_CONFIG_ERROR) throw new Error(window.ZONAPET_CONFIG_ERROR);
      if (!window.ZonaPetDB) throw new Error("No se pudo inicializar la conexión con Supabase.");

      const data = await window.ZonaPetDB.obtenerCatalogo();
      catalog.categories = data.categorias.filter(item => isTrue(item.activo));
      const activeCategoryIds = new Set(catalog.categories.map(item => String(item.id)));
      catalog.products = data.productos.filter(item =>
        isTrue(item.activo) &&
        isTrue(item.en_catalogo) &&
        activeCategoryIds.has(String(item.categoria_id))
      );
      catalog.variants = data.variantes_producto.filter(item => isTrue(item.activo));
      catalog.images = data.imagenes_producto;
      productsById = new Map(catalog.products.map(product => [String(product.id), product]));
      variantsBySku = new Map(catalog.variants.map(variant => [String(variant.sku), variant]));

      renderCategories();
      reconcileCart();
      renderProducts();
      renderCart();
      elements.loadingState.hidden = true;
      if (!catalog.products.length) {
        elements.statusMessage.hidden = false;
        elements.statusMessage.className = "status-message";
        elements.statusMessage.textContent = "No hay productos activos publicados en el catálogo.";
      }
    } catch (error) {
      console.error("Error al cargar el catálogo de ZonaPet:", error);
      showFatalError(error);
    }
  }

  elements.searchInput.addEventListener("input", renderProducts);
  elements.categoryFilter.addEventListener("change", renderProducts);
  elements.clearSearch.addEventListener("click", () => {
    elements.searchInput.value = "";
    renderProducts();
    elements.searchInput.focus();
  });
  elements.clearCart.addEventListener("click", () => {
    if (!Object.keys(cart).length) return;
    cart = {};
    saveCart();
    renderCart();
    showToast("Carrito vaciado.");
  });

  renderCart();
  loadCatalog();
})();
