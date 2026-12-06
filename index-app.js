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
