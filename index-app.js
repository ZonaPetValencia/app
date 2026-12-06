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
    inventoryTabQuery: document.getElementById("inventoryTabQuery"),
    inventoryTabAdd: document.getElementById("inventoryTabAdd"),
    inventoryQueryPanel: document.getElementById("inventoryQueryPanel"),
    inventoryAddPanel: document.getElementById("inventoryAddPanel"),
    inventoryLoading: document.getElementById("inventoryLoading"),
    inventoryProductSearch: document.getElementById("inventoryProductSearch"),
    inventoryAvailabilityFilter: document.getElementById("inventoryAvailabilityFilter"),
    inventoryProductResultCount: document.getElementById("inventoryProductResultCount"),
    inventoryProductResults: document.getElementById("inventoryProductResults"),
    inventorySummaryCards: document.getElementById("inventorySummaryCards"),
    inventoryCategorySummaryRows: document.getElementById("inventoryCategorySummaryRows"),
    inventoryValuationNote: document.getElementById("inventoryValuationNote"),
    inventoryProductDetailLoading: document.getElementById("inventoryProductDetailLoading"),
    inventoryNoProduct: document.getElementById("inventoryNoProduct"),
    inventoryProductDetails: document.getElementById("inventoryProductDetails"),
    inventoryProductTitle: document.getElementById("inventoryProductTitle"),
    inventoryProductMetadata: document.getElementById("inventoryProductMetadata"),
    inventoryProductStateButton: document.getElementById("inventoryProductStateButton"),
    inventoryProductImages: document.getElementById("inventoryProductImages"),
    inventoryRows: document.getElementById("inventoryRows"),
    inventoryMovementRows: document.getElementById("inventoryMovementRows"),
    productCreateForm: document.getElementById("productCreateForm"),
    productCreateStatus: document.getElementById("productCreateStatus"),
    productCreateSubmit: document.getElementById("productCreateSubmit"),
    productCategory: document.getElementById("newProductCategory"),
    productCategoryNameField: document.getElementById("newProductCategoryNameField"),
    productCategoryName: document.getElementById("newProductCategoryName"),
    productName: document.getElementById("newProductName"),
    productActive: document.getElementById("newProductActive"),
    productPublished: document.getElementById("newProductPublished"),
    productVariantRows: document.getElementById("productVariantRows"),
    addProductVariant: document.getElementById("addProductVariant"),
    productImageGroups: document.getElementById("productImageGroups"),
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
  const productMoneyFields = [
    ["costo_usd", "Costo"],
    ["precio_bcv_usd", "Venta"],
    ["precio_mayor_usd", "Venta al mayor"]
  ];
  const inventoryMoneyFields = [
    ["costo_usd", "Costo"],
    ["envio_importacion_usd", "Envío de importación"],
    ["precio_bcv_usd", "Venta BCV"],
    ["precio_divisa_usd", "Venta en divisas"],
    ["precio_mayor_usd", "Venta al mayor"],
    ["comision_ml_usd", "Comisión ML"],
    ["envio_ml_usd", "Envío ML"]
  ];
  let catalog = { categories: [], products: [], variants: [], images: [] };
  let inventoryData = { categorias: [], productos: [], variantes_producto: [], resumen: null };
  let productsById = new Map();
  let variantsBySku = new Map();
  let selectedVariants = new Map();
  let cart = readCart();
  let toastTimer;
  let inventoryVisible = false;
  let productVariantSequence = 0;
  let selectedInventoryProductId = null;
  let selectedInventoryProduct = null;
  let inventoryDetailRequest = 0;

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

  function hasAvailableVariant(product) {
      return getProductVariants(product).some(variant =>
        isTrue(variant.activo) && Number.isFinite(Number(variant.stock)) && Number(variant.stock) > 0
      );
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
    const color = variant ? variant.color : "";
    const images = getProductImages(product, color)
      .map(image => ({ ...image, safeUrl: safeImageUrl(image.url_imagen) }))
      .filter(image => image.safeUrl);
    container.classList.toggle("has-gallery", images.length > 1);
    const frame = element("div", "product-image-frame");
    if (!images.length) {
      frame.append(imagePlaceholder());
      container.append(frame);
      return;
    }

    const alt = `${product.nombre}${color ? `, color ${color}` : ""}`;
    const mainImage = element("img", "product-image");
    const showImage = (image, selectedButton) => {
      if (!frame.contains(mainImage)) frame.replaceChildren(mainImage);
      mainImage.src = image.safeUrl;
      mainImage.alt = alt;
      if (selectedButton) {
        container.querySelectorAll(".product-image-thumbnail").forEach(button => {
          const selected = button === selectedButton;
          button.setAttribute("aria-pressed", String(selected));
        });
      }
    };
    mainImage.loading = "lazy";
    mainImage.addEventListener("error", () => frame.replaceChildren(imagePlaceholder()), { once: true });
    frame.append(mainImage);
    showImage(images[0], null);
    container.append(frame);

    if (images.length > 1) {
      const thumbnails = element("div", "product-image-thumbnails");
      images.forEach((image, index) => {
        const button = element("button", "product-image-thumbnail");
        const thumbnail = element("img");
        button.type = "button";
        button.setAttribute("aria-label", `Ver imagen ${index + 1} de ${images.length} de ${product.nombre}`);
        button.setAttribute("aria-pressed", String(index === 0));
        thumbnail.src = image.safeUrl;
        thumbnail.alt = "";
        thumbnail.loading = "lazy";
        button.append(thumbnail);
        button.addEventListener("click", () => showImage(image, button));
        thumbnails.append(button);
      });
      container.append(thumbnails);
    }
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
      if (!hasAvailableVariant(product)) return false;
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

  function createProductVariantField(index, fieldName, labelText, type, required) {
    const label = element("label", "product-form-field", labelText);
    const input = element("input");
    input.id = `product-variant-${index}-${fieldName}`;
    input.name = fieldName;
    input.type = type;
    input.required = required;
    if (type === "number") {
      input.min = "0";
      input.step = fieldName === "stock" ? "1" : "0.01";
      if (fieldName === "stock") input.value = "0";
    }
    if (fieldName === "sku") {
      input.maxLength = 120;
      input.autocomplete = "off";
    }
    label.htmlFor = input.id;
    label.append(input);
    return label;
  }

  function getProductVariantRows() {
    return Array.from(elements.productVariantRows.querySelectorAll(".product-variant-row"));
  }

  function updateProductVariantRemoveButtons() {
    const rows = getProductVariantRows();
    rows.forEach(row => {
      row.querySelector(".remove-product-variant").disabled = rows.length === 1;
    });
  }

  function createProductVariantRow() {
    productVariantSequence += 1;
    const index = productVariantSequence;
    const fieldset = element("fieldset", "product-variant-row");
    const legend = element("legend", "", `Variante ${index}`);
    const remove = element("button", "remove-product-variant", "Quitar variante");
    const fields = element("div", "product-variant-fields");
    const sku = createProductVariantField(index, "sku", "Código", "text", true);
    const color = createProductVariantField(index, "color", "Color (opcional)", "text", false);
    const size = createProductVariantField(index, "talla", "Talla (opcional)", "text", false);
    const stock = createProductVariantField(index, "stock", "Existencia inicial", "number", true);

    remove.type = "button";
    remove.addEventListener("click", () => {
      if (getProductVariantRows().length <= 1) return;
      fieldset.remove();
      updateProductVariantRemoveButtons();
      renderProductImageGroups();
    });
    color.querySelector("input").addEventListener("input", renderProductImageGroups);
    fields.append(sku, color, size, stock);
    productMoneyFields.forEach(([name, label]) => {
      fields.append(createProductVariantField(index, name, `${label} (USD)`, "number", true));
    });
    fieldset.append(legend, remove, fields);
    elements.productVariantRows.append(fieldset);
    updateProductVariantRemoveButtons();
    renderProductImageGroups();
  }

  function renderProductCategories(categories) {
    const selectedCategory = elements.productCategory.value;
    elements.productCategory.replaceChildren(new Option("Selecciona una categoría", ""));
    categories.filter(category => isTrue(category.activo)).forEach(category => {
      elements.productCategory.append(new Option(category.nombre, String(category.id)));
    });
    elements.productCategory.append(new Option("Agregar categoría nueva...", "__nueva__"));
    if (categories.some(category => String(category.id) === selectedCategory)) {
      elements.productCategory.value = selectedCategory;
    } else if (selectedCategory === "__nueva__") {
      elements.productCategory.value = selectedCategory;
    }
    updateNewCategoryField();
  }

  function updateNewCategoryField() {
    const isNewCategory = elements.productCategory.value === "__nueva__";
    elements.productCategoryNameField.hidden = !isNewCategory;
    elements.productCategoryName.required = isNewCategory;
    if (!isNewCategory) elements.productCategoryName.value = "";
  }

  function renderProductImageGroups() {
    const colors = new Map();
    getProductVariantRows().forEach(row => {
      const color = row.querySelector('[name="color"]').value.trim();
      const key = normalize(color);
      if (!colors.has(key)) colors.set(key, color);
    });
    if (!colors.size) colors.set("", "");

    const existing = new Map(
      Array.from(elements.productImageGroups.querySelectorAll(".product-image-group"))
        .map(group => [group.dataset.colorKey, group])
    );
    const fragment = document.createDocumentFragment();
    let groupSequence = 0;
    colors.forEach((color, key) => {
      groupSequence += 1;
      let group = existing.get(key);
      if (!group) {
        group = element("div", "product-image-group");
        group.dataset.colorKey = key;
        group.dataset.color = color;
        const label = element("label", "product-form-field");
        const title = element("span", "", `Imágenes para ${color || "sin color"}`);
        const input = element("input");
        input.id = `product-images-${productVariantSequence}-${groupSequence}`;
        input.type = "file";
        input.accept = "image/jpeg,image/png,image/webp";
        input.multiple = true;
        input.required = true;
        input.setAttribute("aria-label", title.textContent);
        label.append(title, input);
        group.append(label);
      } else {
        group.dataset.color = color;
        group.querySelector("span").textContent = `Imágenes para ${color || "sin color"}`;
        group.querySelector("input").setAttribute("aria-label", `Imágenes para ${color || "sin color"}`);
      }
      fragment.append(group);
    });
    elements.productImageGroups.replaceChildren(fragment);
  }

  function formatInventoryMoney(value) {
    return value === null || value === undefined || String(value).trim() === ""
      ? "—"
      : formatPrice(value);
  }

  function formatInventoryQuantity(value) {
    const quantity = Number(value);
    return Number.isFinite(quantity)
      ? new Intl.NumberFormat("es-VE", { maximumFractionDigits: 2 }).format(quantity)
      : "0";
  }

  function renderInventorySummary(summary) {
    const totals = summary && summary.totales ? summary.totales : {};
    const cards = [
      ["Productos en inventario", totals.productos, "count"],
      ["Productos disponibles", totals.productos_disponibles, "count"],
      ["Productos no disponibles", totals.productos_no_disponibles, "count"],
      ["Unidades físicas", totals.unidades_fisicas, "count"],
      ["Unidades disponibles", totals.unidades_disponibles, "count"],
      ["Inversión a costo", totals.valor_costo, "money"],
      ["Venta potencial BCV", totals.valor_venta, "money"],
      ["Venta potencial al mayor", totals.valor_mayor, "money"]
    ];
    elements.inventorySummaryCards.replaceChildren();
    cards.forEach(([label, value, type]) => {
      const card = element("div", "inventory-summary-card");
      card.append(
        element("span", "inventory-summary-card-label", label),
        element("strong", "inventory-summary-card-value", type === "money" ? formatInventoryMoney(value || 0) : formatInventoryQuantity(value))
      );
      elements.inventorySummaryCards.append(card);
    });

    elements.inventoryCategorySummaryRows.replaceChildren();
    const categories = summary && Array.isArray(summary.categorias) ? summary.categorias : [];
    if (!categories.length) {
      const row = element("tr");
      row.append(element("td", "inventory-empty", "No hay categorías con productos registrados."));
      row.firstElementChild.colSpan = 7;
      elements.inventoryCategorySummaryRows.append(row);
    } else {
      const fragment = document.createDocumentFragment();
      categories.forEach(category => {
        const row = element("tr");
        [
          category.categoria_nombre || "Sin categoría",
          formatInventoryQuantity(category.productos),
          formatInventoryQuantity(category.unidades_fisicas),
          formatInventoryQuantity(category.unidades_disponibles),
          formatInventoryMoney(category.valor_costo || 0),
          formatInventoryMoney(category.valor_venta || 0),
          formatInventoryMoney(category.valor_mayor || 0)
        ].forEach(value => row.append(element("td", "", value)));
        fragment.append(row);
      });
      elements.inventoryCategorySummaryRows.append(fragment);
    }

    const missingCost = formatInventoryQuantity(totals.unidades_sin_costo);
    const missingRetail = formatInventoryQuantity(totals.unidades_sin_venta);
    const missingWholesale = formatInventoryQuantity(totals.unidades_sin_mayor);
    elements.inventoryValuationNote.textContent =
      `Valorización basada en existencias físicas. Si falta un precio, esas unidades se contabilizan como $0 en ese valor estimado: sin costo ${missingCost}; sin venta BCV ${missingRetail}; sin precio al mayor ${missingWholesale}. La disponibilidad considera productos y variantes activos; no depende de su publicación en el catálogo.`;
  }

  function renderInventoryPriceEditor(variant) {
    const editor = element("div", "inventory-price-editor");
    const fields = [];
    const updateButton = element("button", "inventory-price-update", "Actualizar valores");
    updateButton.type = "button";
    updateButton.hidden = true;

    inventoryMoneyFields.forEach(([field, label]) => {
      const fieldLabel = element("label", "inventory-price-field");
      const caption = element("span", "", label);
      const input = element("input");
      input.type = "number";
      input.min = "0";
      input.step = "0.01";
      input.value = variant[field] === null || variant[field] === undefined ? "" : String(variant[field]);
      input.dataset.field = field;
      input.dataset.original = input.value;
      input.setAttribute("aria-label", `${label} para el código ${variant.sku}`);
      input.addEventListener("input", updateButtonState);
      fieldLabel.append(caption, input);
      editor.append(fieldLabel);
      fields.push(input);
    });

    function getPendingChanges() {
      const changes = {};
      let dirty = false;
      let valid = true;
      fields.forEach(input => {
        const original = input.dataset.original === "" ? null : Number(input.dataset.original);
        const current = input.value.trim() === "" ? null : Number(input.value);
        const changed = current === null ? original !== null : !Number.isFinite(current) || current !== original;
        if (!changed) return;
        dirty = true;
        if (current === null || !Number.isFinite(current) || current < 0) {
          valid = false;
          return;
        }
        changes[input.dataset.field] = current;
      });
      return { changes, dirty, valid };
    }

    function updateButtonState() {
      const pending = getPendingChanges();
      updateButton.hidden = !pending.dirty;
      updateButton.disabled = !pending.dirty || !pending.valid;
    }

    updateButton.addEventListener("click", async () => {
      const pending = getPendingChanges();
      if (!pending.dirty || !pending.valid) return;
      const summary = Object.entries(pending.changes).map(([field, value]) => {
        const label = inventoryMoneyFields.find(item => item[0] === field)[1];
        return `${label}: ${formatInventoryMoney(variant[field])} → ${formatPrice(value)}`;
      }).join("\n");
      if (!window.confirm(`¿Confirmas actualizar los valores del código ${variant.sku}?\n\n${summary}`)) return;

      updateButton.disabled = true;
      showInventoryMessage(elements.inventoryStatus, "Guardando los valores del producto...", false);
      let updatedVariant;
      try {
        updatedVariant = await window.ZonaPetDB.actualizarValoresVariante(variant.id, pending.changes);
      } catch (error) {
        console.error("Error al actualizar los valores de la variante:", error);
        showInventoryMessage(elements.inventoryStatus, error.message, true);
        updateButtonState();
        return;
      }

      Object.assign(variant, updatedVariant);
      fields.forEach(input => {
        input.dataset.original = input.value;
      });
      updateButton.hidden = true;
      try {
        await Promise.all([loadCatalog(), loadInventory()]);
        showInventoryMessage(elements.inventoryStatus, `Valores del código ${variant.sku} actualizados.`, false);
      } catch (error) {
        console.error("Los valores se guardaron, pero no se pudo actualizar la consulta:", error);
        showInventoryMessage(
          elements.inventoryStatus,
          `Valores guardados. No se pudo actualizar toda la consulta: ${error.message}`,
          true
        );
      }
    });

    editor.append(updateButton);
    return editor;
  }

  function renderInventoryRows(variants, product) {
    elements.inventoryRows.replaceChildren();

    if (!variants.length) {
      const row = element("tr");
      const empty = element("td", "inventory-empty", "Este producto no tiene variantes.");
      empty.colSpan = 5;
      row.append(empty);
      elements.inventoryRows.append(row);
      return;
    }

    const fragment = document.createDocumentFragment();
    variants.forEach(variant => {
      const row = element("tr");
      const codeCell = element("td", "", variant.sku || "—");
      const variantCell = element("td");
      variantCell.append(element("strong", "", variant.color || "Sin color"));
      variantCell.append(element("span", "inventory-variant-details", `Talla: ${variant.talla || "Sin talla"}`));
      if (!isTrue(variant.activo)) {
        variantCell.append(element("span", "inventory-variant-inactive", "Variante inactiva"));
      }
      const stock = Number(variant.stock);
      const stockCell = element("td", "inventory-stock", Number.isFinite(stock) ? String(stock) : "—");
      const pricesCell = element("td");
      pricesCell.append(renderInventoryPriceEditor(variant));
      const adjustCell = element("td");
      if (isTrue(variant.activo) && isTrue(product.activo)) {
        const form = element("form", "inventory-adjustment");
        const operation = element("select");
        operation.setAttribute("aria-label", `Tipo de ajuste para el código ${variant.sku}`);
        operation.append(new Option("Agregar", "add"), new Option("Retirar", "remove"));
        const quantity = element("input");
        quantity.type = "number";
        quantity.min = "1";
        quantity.step = "1";
        quantity.required = true;
        quantity.value = "1";
        quantity.setAttribute("aria-label", `Cantidad para el código ${variant.sku}`);
        const reason = element("input");
        reason.type = "text";
        reason.maxLength = 200;
        reason.required = true;
        reason.placeholder = "Motivo";
        reason.setAttribute("aria-label", `Motivo del ajuste para el código ${variant.sku}`);
        const submit = element("button", "", "Aplicar");
        submit.type = "submit";
        form.addEventListener("submit", async event => {
          event.preventDefault();
          const amount = Number(quantity.value);
          if (!Number.isSafeInteger(amount) || amount <= 0) {
            showInventoryMessage(elements.inventoryStatus, "La cantidad debe ser un entero positivo.", true);
            return;
          }

          const change = operation.value === "remove" ? -amount : amount;
          const action = change < 0 ? `retirar ${amount}` : `agregar ${amount}`;
          if (!window.confirm(`¿Confirmas ${action} unidad(es) del código ${variant.sku}?`)) return;

          submit.disabled = true;
          showInventoryMessage(elements.inventoryStatus, "", false);
          let newStock;
          try {
            newStock = await window.ZonaPetDB.ajustarStock(variant.id, change, reason.value);
          } catch (error) {
            console.error("Error al ajustar el inventario:", error);
            showInventoryMessage(elements.inventoryStatus, error.message, true);
            submit.disabled = false;
            return;
          }

          variant.stock = newStock;
          stockCell.textContent = String(newStock);
          const catalogVariant = catalog.variants.find(item => String(item.id) === String(variant.id));
          if (catalogVariant) catalogVariant.stock = newStock;
          reconcileCart();
          renderProducts();
          renderCart();
          try {
            await loadInventory();
            showInventoryMessage(
              elements.inventoryStatus,
              `Ajuste guardado. Existencia actual del código ${variant.sku}: ${newStock}.`,
              false
            );
          } catch (error) {
            console.error("El ajuste se guardó, pero no se pudo actualizar la consulta:", error);
            showInventoryMessage(
              elements.inventoryStatus,
              `Ajuste guardado con existencia ${newStock}, pero no se pudo actualizar toda la consulta: ${error.message}`,
              true
            );
            submit.disabled = false;
          }
        });

        form.append(operation, quantity, reason, submit);
        adjustCell.append(form);
      } else {
        const message = isTrue(product.activo)
          ? "No se puede ajustar una variante inactiva."
          : "Producto inactivo; reactívalo para ajustar existencias.";
        adjustCell.append(element("span", "inventory-variant-inactive", message));
      }
      row.append(codeCell, variantCell, stockCell, pricesCell, adjustCell);
      fragment.append(row);
    });
    elements.inventoryRows.append(fragment);
  }

  function renderInventoryMovements(movements) {
    elements.inventoryMovementRows.replaceChildren();
    if (!movements.length) {
      const row = element("tr");
      const empty = element("td", "inventory-empty", "Este producto todavía no tiene movimientos registrados.");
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
      const type = movement.tipo_movimiento || "ajuste_stock";
      const actionLabels = {
        ajuste_stock: "Ajuste de existencia",
        existencia_inicial: "Existencia inicial",
        actualizacion_valores: "Valores actualizados",
        actualizacion_imagen: "Imagen reemplazada",
        producto_desactivado: "Producto eliminado",
        producto_reactivado: "Producto reactivado"
      };
      const action = element("td");
      action.append(element("strong", "", actionLabels[type] || "Movimiento"));
      if (type === "ajuste_stock" || type === "existencia_inicial") {
        const changeText = Number.isFinite(change) && change > 0 ? `+${change}` : String(movement.cantidad_cambio);
        action.append(element("span", "inventory-variant-details", `${changeText} · saldo ${movement.cantidad_nueva}`));
      }
      const detail = element("td");
      detail.append(element("span", "", movement.motivo || "—"));
      const movementDetails = movement.detalles || {};
      if (type === "actualizacion_valores") {
        Object.entries(movementDetails).forEach(([field, values]) => {
          const label = inventoryMoneyFields.find(item => item[0] === field);
          if (!label || !values) return;
          detail.append(element(
            "span",
            "inventory-movement-detail",
            `${label[1]}: ${formatInventoryMoney(values.anterior)} → ${formatInventoryMoney(values.nuevo)}`
          ));
        });
      } else if (type === "actualizacion_imagen") {
        detail.append(element(
          "span",
          "inventory-movement-detail",
          `Imagen ${movementDetails.imagen_id || ""}${movementDetails.color ? ` · ${movementDetails.color}` : ""}`
        ));
        [
          ["url_anterior", "Ver anterior"],
          ["url_nueva", "Ver nueva"]
        ].forEach(([field, label]) => {
          const imageUrl = safeImageUrl(movementDetails[field]);
          if (!imageUrl) return;
          const link = element("a", "inventory-movement-link", label);
          link.href = imageUrl;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          detail.append(link);
        });
      }
      row.append(
        element("td", "", date),
        element("td", "", movement.sku || "—"),
        action,
        detail,
        element("td", "", movement.correo_administrador || "—")
      );
      fragment.append(row);
    });
    elements.inventoryMovementRows.append(fragment);
  }

  async function replaceInventoryProductImage(image, product, fileInput, button) {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;
    if (!window.confirm(`¿Confirmas reemplazar la imagen de ${image.color || product.nombre} con "${file.name}"?`)) {
      fileInput.value = "";
      return;
    }

    button.disabled = true;
    button.textContent = "Actualizando...";
    showInventoryMessage(elements.inventoryStatus, "Convirtiendo y subiendo la imagen nueva...", false);
    let uploadedPath;
    try {
      const webp = await convertProductImageToWebp(file);
      uploadedPath = `catalogo/${product.id}/${createProductImageId()}.webp`;
      const imageUrl = await window.ZonaPetDB.subirImagenProducto(uploadedPath, webp);
      await window.ZonaPetDB.actualizarImagenProducto(image.id, imageUrl);
    } catch (error) {
      console.error("Error al reemplazar la imagen del producto:", error);
      let message = error.message;
      if (uploadedPath) {
        try {
          await window.ZonaPetDB.eliminarImagenesProducto([uploadedPath]);
        } catch (cleanupError) {
          console.error("No se pudo limpiar la imagen temporal:", cleanupError);
          message += ` No se pudo limpiar la imagen temporal: ${cleanupError.message}`;
        }
      }
      showInventoryMessage(elements.inventoryStatus, message, true);
      button.disabled = false;
      button.textContent = "Actualizar imagen";
      return;
    }

    try {
      await Promise.all([loadCatalog(), loadInventory()]);
      showInventoryMessage(elements.inventoryStatus, "Imagen actualizada y cambio registrado.", false);
    } catch (error) {
      console.error("La imagen se actualizó, pero no se pudo recargar la consulta:", error);
      showInventoryMessage(
        elements.inventoryStatus,
        `Imagen actualizada y registrada. No se pudo recargar toda la consulta: ${error.message}`,
        true
      );
      button.disabled = false;
      button.textContent = "Actualizar imagen";
    }
  }

  function renderInventoryProductImages(images, product) {
    elements.inventoryProductImages.replaceChildren();
    if (!images.length) {
      elements.inventoryProductImages.append(element("p", "inventory-empty-state", "Este producto no tiene imágenes asociadas."));
      return;
    }

    images.forEach(image => {
      const card = element("figure", "inventory-product-image");
      const imageUrl = safeImageUrl(image.url_imagen);
      if (imageUrl) {
        const photo = element("img");
        photo.src = imageUrl;
        photo.alt = `Imagen de ${image.color || "producto"}${isTrue(image.es_principal) ? ", principal" : ""}`;
        photo.loading = "lazy";
        card.append(photo);
      } else {
        card.append(imagePlaceholder());
      }
      const description = [image.color || "Sin color", isTrue(image.es_principal) ? "Principal" : ""]
        .filter(Boolean)
        .join(" · ");
      card.append(element("figcaption", "", description));
      const replacement = element("label", "inventory-image-replacement");
      const input = element("input");
      const updateButton = element("button", "", "Actualizar imagen");
      input.type = "file";
      input.accept = "image/jpeg,image/png,image/webp";
      input.setAttribute("aria-label", `Seleccionar reemplazo para la imagen ${description}`);
      updateButton.type = "button";
      updateButton.hidden = true;
      input.addEventListener("change", () => {
        updateButton.hidden = !input.files || input.files.length === 0;
      });
      updateButton.addEventListener("click", () => {
        replaceInventoryProductImage(image, product, input, updateButton);
      });
      replacement.append(element("span", "", "Reemplazar imagen"), input, updateButton);
      card.append(replacement);
      elements.inventoryProductImages.append(card);
    });
  }

  async function changeInventoryProductState() {
    const product = selectedInventoryProduct;
    if (!product) return;
    const shouldActivate = !isTrue(product.activo);
    const confirmation = shouldActivate
      ? `¿Confirmas reactivar "${product.nombre}"? Se conservarán su publicación actual y el historial.`
      : `¿Confirmas eliminar "${product.nombre}" del inventario visible?\n\nSe desactivará y dejará de aparecer en el catálogo. Sus variantes, imágenes y movimientos se conservarán; podrás reactivarlo después.`;
    if (!window.confirm(confirmation)) return;

    const button = elements.inventoryProductStateButton;
    button.disabled = true;
    showInventoryMessage(elements.inventoryStatus, shouldActivate ? "Reactivando producto..." : "Desactivando producto...", false);
    try {
      await window.ZonaPetDB.actualizarEstadoProducto(product.id, shouldActivate);
    } catch (error) {
      console.error("No se pudo actualizar el estado del producto:", error);
      showInventoryMessage(elements.inventoryStatus, error.message, true);
      button.disabled = false;
      return;
    }

    product.activo = shouldActivate;
    button.textContent = shouldActivate ? "Eliminar producto" : "Reactivar producto";
    button.dataset.active = String(shouldActivate);
    button.classList.toggle("is-reactivate", !shouldActivate);
    try {
      await Promise.all([loadCatalog(), loadInventory()]);
      showInventoryMessage(
        elements.inventoryStatus,
        shouldActivate ? "Producto reactivado y cambio registrado." : "Producto desactivado y cambio registrado.",
        false
      );
    } catch (error) {
      console.error("El estado se actualizó, pero no se pudo recargar la consulta:", error);
      showInventoryMessage(
        elements.inventoryStatus,
        `Estado actualizado y registrado. No se pudo recargar toda la consulta: ${error.message}`,
        true
      );
      button.disabled = false;
    }
  }

  function renderInventoryProductDetail(detail) {
    const product = detail.producto;
    const variants = Array.isArray(detail.variantes) ? detail.variantes : [];
    const images = Array.isArray(detail.imagenes) ? detail.imagenes : [];
    const movements = Array.isArray(detail.movimientos) ? detail.movimientos : [];
    const category = product.categoria_nombre || "Sin categoría";
    const state = isTrue(product.activo) ? "Activo" : "Inactivo";
    const publication = isTrue(product.en_catalogo) ? "Publicado" : "No publicado";

    selectedInventoryProduct = product;
    elements.inventoryProductTitle.textContent = product.nombre || "Producto";
    elements.inventoryProductMetadata.textContent =
      `ID: ${product.id} · Código: ${product.sku_base || variants[0] && variants[0].sku || "—"} · ${category} · ${state} · ${publication}`;
    elements.inventoryProductDetails.dataset.productId = String(product.id);
    elements.inventoryProductStateButton.textContent = isTrue(product.activo)
      ? "Eliminar producto"
      : "Reactivar producto";
    elements.inventoryProductStateButton.classList.toggle("is-reactivate", !isTrue(product.activo));
    elements.inventoryProductStateButton.dataset.productId = String(product.id);
    elements.inventoryProductStateButton.dataset.active = String(isTrue(product.activo));
    elements.inventoryProductStateButton.disabled = false;
    renderInventoryProductImages(images, product);
    renderInventoryRows(variants, product);
    renderInventoryMovements(movements);
    elements.inventoryNoProduct.hidden = true;
    elements.inventoryProductDetails.hidden = false;
  }

  function renderInventoryProductResults() {
    const query = normalize(elements.inventoryProductSearch.value.trim());
    elements.inventoryProductResults.replaceChildren();
    if (
      !selectedInventoryProductId &&
      elements.inventoryNoProduct.textContent === "El producto seleccionado no coincide con los filtros actuales."
    ) {
      elements.inventoryNoProduct.textContent = "Busca un producto y selecciónalo para consultar su información.";
      elements.inventoryNoProduct.hidden = false;
    }
    const categoriesById = new Map(inventoryData.categorias.map(category => [String(category.id), category]));
    const statsByProduct = new Map(
      (inventoryData.resumen && Array.isArray(inventoryData.resumen.productos)
        ? inventoryData.resumen.productos
        : []
      ).map(item => [String(item.producto_id), item])
    );
    const variantsByProduct = new Map();
    inventoryData.variantes_producto.forEach(variant => {
      const productId = String(variant.producto_id);
      if (!variantsByProduct.has(productId)) variantsByProduct.set(productId, []);
      variantsByProduct.get(productId).push(variant);
    });
    const availabilityFilter = elements.inventoryAvailabilityFilter.value;
    const matches = inventoryData.productos.filter(product => {
      const category = categoriesById.get(String(product.categoria_id));
      const variants = variantsByProduct.get(String(product.id)) || [];
      const stats = statsByProduct.get(String(product.id));
      const availableUnits = Number(stats && stats.unidades_disponibles || 0);
      if (availabilityFilter === "available" && availableUnits <= 0) return false;
      if (availabilityFilter === "unavailable" && availableUnits > 0) return false;
      const searchable = normalize([
        product.nombre,
        product.sku_base,
        category && category.nombre,
        ...variants.map(variant => `${variant.sku} ${variant.color} ${variant.talla}`)
      ].join(" "));
      return !query || searchable.includes(query);
    });

    if (selectedInventoryProductId && !matches.some(product => String(product.id) === selectedInventoryProductId)) {
      selectedInventoryProductId = null;
      selectedInventoryProduct = null;
      inventoryDetailRequest += 1;
      elements.inventoryProductDetails.hidden = true;
      elements.inventoryNoProduct.textContent = "El producto seleccionado no coincide con los filtros actuales.";
      elements.inventoryNoProduct.hidden = false;
    }

    elements.inventoryProductResultCount.textContent =
      `${formatInventoryQuantity(matches.length)} ${matches.length === 1 ? "producto" : "productos"} en los resultados`;
    if (!matches.length) {
      elements.inventoryProductResults.append(
        element("p", "inventory-empty-state", query || availabilityFilter !== "all"
          ? "No se encontraron productos con estos filtros."
          : "No hay productos registrados en el inventario.")
      );
      return;
    }

    matches.sort((a, b) => String(a.nombre || "").localeCompare(String(b.nombre || ""), "es"));
    matches.forEach(product => {
      const category = categoriesById.get(String(product.categoria_id));
      const variants = variantsByProduct.get(String(product.id)) || [];
      const stats = statsByProduct.get(String(product.id)) || {};
      const availableUnits = Number(stats.unidades_disponibles || 0);
      const button = element("button", "inventory-product-result");
      button.type = "button";
      button.setAttribute("role", "listitem");
      button.setAttribute("aria-pressed", String(String(product.id) === selectedInventoryProductId));
      const heading = element("span", "inventory-result-heading");
      const titleRow = element("span", "inventory-result-title-row");
      titleRow.append(
        element("strong", "inventory-result-name", product.nombre || "Producto sin nombre"),
        element(
          "span",
          availableUnits > 0 ? "inventory-availability-badge is-available" : "inventory-availability-badge",
          availableUnits > 0 ? "Disponible" : "No disponible"
        )
      );
      heading.append(titleRow);
      const meta = element(
        "span",
        "inventory-result-meta",
        `${product.sku_base || variants[0] && variants[0].sku || "Sin código"} · ${category ? category.nombre : "Sin categoría"} · ${variants.length} ${variants.length === 1 ? "variante" : "variantes"}${isTrue(product.activo) ? "" : " · Producto inactivo"}`
      );
      const metrics = element(
        "span",
        "inventory-result-metrics",
        `Disponible: ${formatInventoryQuantity(stats.unidades_disponibles)} · Existencia física: ${formatInventoryQuantity(stats.unidades_fisicas)} · Costo: ${formatInventoryMoney(stats.valor_costo || 0)} · Venta BCV: ${formatInventoryMoney(stats.valor_venta || 0)} · Mayor: ${formatInventoryMoney(stats.valor_mayor || 0)}`
      );
      heading.append(meta);
      button.append(heading, metrics);
      button.setAttribute("aria-label", `${product.nombre || "Producto"}, ${availableUnits > 0 ? "disponible" : "no disponible"}`);
      button.addEventListener("click", () => selectInventoryProduct(product.id));
      elements.inventoryProductResults.append(button);
    });
  }

  async function selectInventoryProduct(productId) {
    selectedInventoryProductId = String(productId);
    const requestId = ++inventoryDetailRequest;
    elements.inventoryProductDetails.hidden = true;
    elements.inventoryNoProduct.hidden = true;
    elements.inventoryProductDetailLoading.hidden = false;
    showInventoryMessage(elements.inventoryStatus, "", false);
    renderInventoryProductResults();
    try {
      const detail = await window.ZonaPetDB.obtenerDetalleProducto(selectedInventoryProductId);
      if (requestId !== inventoryDetailRequest) return;
      renderInventoryProductDetail(detail);
    } catch (error) {
      if (requestId !== inventoryDetailRequest) return;
      console.error("Error al consultar el producto:", error);
      showInventoryMessage(elements.inventoryStatus, error.message, true);
      elements.inventoryNoProduct.textContent = "No se pudo cargar el detalle del producto.";
      elements.inventoryNoProduct.hidden = false;
    } finally {
      if (requestId === inventoryDetailRequest) {
        elements.inventoryProductDetailLoading.hidden = true;
      }
    }
  }

  async function convertProductImageToWebp(file) {
    const acceptedTypes = ["image/jpeg", "image/png", "image/webp"];
    if (!acceptedTypes.includes(file.type)) {
      throw new Error(`${file.name}: usa una imagen JPG, PNG o WebP.`);
    }
    if (file.size > 12 * 1024 * 1024) {
      throw new Error(`${file.name}: el tamaño máximo antes de comprimir es 12 MB.`);
    }
    if (typeof window.createImageBitmap !== "function") {
      throw new Error("Este navegador no permite convertir imágenes a WebP.");
    }

    let bitmap;
    try {
      bitmap = await window.createImageBitmap(file);
    } catch (error) {
      throw new Error(`No se pudo leer ${file.name} como imagen.`);
    }

    const canvas = document.createElement("canvas");
    try {
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("No se pudo preparar la conversión de imagen.");
      context.drawImage(bitmap, 0, 0);
      const webp = await new Promise(resolve => canvas.toBlob(resolve, "image/webp", 0.92));
      if (!webp || webp.type !== "image/webp") {
        throw new Error(`No se pudo convertir ${file.name} a WebP.`);
      }
      return webp;
    } finally {
      bitmap.close();
      canvas.width = 0;
      canvas.height = 0;
    }
  }

  function collectNewProductData() {
    const variants = getProductVariantRows().map(row => {
      const variant = {
        sku: row.querySelector('[name="sku"]').value.trim(),
        color: row.querySelector('[name="color"]').value.trim(),
        talla: row.querySelector('[name="talla"]').value.trim(),
        stock: Number(row.querySelector('[name="stock"]').value)
      };
      if (!Number.isSafeInteger(variant.stock) || variant.stock < 0) {
        throw new Error("La existencia inicial debe ser un entero igual o mayor que cero.");
      }
      productMoneyFields.forEach(([name]) => {
        const amount = Number(row.querySelector(`[name="${name}"]`).value);
        if (!Number.isFinite(amount) || amount < 0) {
          throw new Error(`${name} debe ser un importe válido en USD.`);
        }
        variant[name] = amount;
      });
      return variant;
    });

    return {
      product: {
        nombre: elements.productName.value.trim(),
        categoria_id: elements.productCategory.value === "__nueva__" ? "" : elements.productCategory.value,
        categoria_nueva: elements.productCategory.value === "__nueva__"
          ? elements.productCategoryName.value.trim()
          : "",
        en_catalogo: elements.productPublished.checked,
        activo: elements.productActive.checked
      },
      variants
    };
  }

  function getNewProductImageFiles() {
    const images = [];
    Array.from(elements.productImageGroups.querySelectorAll(".product-image-group")).forEach(group => {
      const color = group.dataset.color || "";
      Array.from(group.querySelector("input").files).forEach((file, index) => {
        images.push({
          color,
          file,
          es_principal: index === 0,
          orden: index + 1
        });
      });
    });
    return images;
  }

  function createProductImageId() {
    if (!window.crypto || typeof window.crypto.getRandomValues !== "function") {
      throw new Error("No se pudo generar un nombre seguro para la imagen.");
    }
    const bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);
    return Array.from(bytes, value => value.toString(16).padStart(2, "0")).join("");
  }

  async function uploadNewProductImages(images, uploadedPaths) {
    const imageRows = [];
    const skuPath = normalize(elements.productName.value)
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "producto";

    for (let index = 0; index < images.length; index += 1) {
      const image = images[index];
      showInventoryMessage(
        elements.productCreateStatus,
        `Convirtiendo y subiendo imagen ${index + 1} de ${images.length}...`,
        false
      );
      const webp = await convertProductImageToWebp(image.file);
      const path = `catalogo/${skuPath}/${createProductImageId()}.webp`;
      const url = await window.ZonaPetDB.subirImagenProducto(path, webp);
      uploadedPaths.push(path);
      imageRows.push({
        color: image.color || null,
        url_imagen: url,
        es_principal: image.es_principal,
        orden: image.orden
      });
    }
    return imageRows;
  }

  async function createProduct(event) {
    event.preventDefault();
    if (!elements.productCreateForm.checkValidity()) {
      elements.productCreateForm.reportValidity();
      return;
    }

    let formData;
    let images;
    try {
      formData = collectNewProductData();
      images = getNewProductImageFiles();
      if (!images.length) throw new Error("Agrega al menos una imagen para cada color.");
    } catch (error) {
      showInventoryMessage(elements.productCreateStatus, error.message, true);
      return;
    }

    elements.productCreateSubmit.disabled = true;
    elements.productCreateSubmit.textContent = "Creando producto...";
    showInventoryMessage(elements.productCreateStatus, "Preparando producto e imágenes...", false);
    const uploadedPaths = [];
    let productId;
    try {
      const imageRows = await uploadNewProductImages(images, uploadedPaths);
      productId = await window.ZonaPetDB.crearProducto(formData.product, formData.variants, imageRows);
    } catch (error) {
      console.error("Error al crear el producto:", error);
      let message = error.message;
      if (uploadedPaths.length) {
        try {
          await window.ZonaPetDB.eliminarImagenesProducto(uploadedPaths);
        } catch (cleanupError) {
          console.error("Error al limpiar imágenes de una creación fallida:", cleanupError);
          message += ` No se pudieron limpiar las imágenes temporales: ${cleanupError.message}`;
        }
      }
      showInventoryMessage(elements.productCreateStatus, message, true);
      elements.productCreateSubmit.disabled = false;
      elements.productCreateSubmit.textContent = "Crear producto";
      return;
    }

    elements.productCreateForm.reset();
    updateNewCategoryField();
    elements.productVariantRows.replaceChildren();
    createProductVariantRow();
    showInventoryMessage(elements.productCreateStatus, `Producto creado correctamente (ID ${productId}).`, false);
    try {
      await Promise.all([loadCatalog(), loadInventory()]);
    } catch (error) {
      console.error("El producto fue creado, pero no se pudo actualizar la vista:", error);
      showInventoryMessage(
        elements.productCreateStatus,
        `Producto creado (ID ${productId}), pero no se pudo actualizar la vista: ${error.message}`,
        true
      );
    } finally {
      elements.productCreateSubmit.disabled = false;
      elements.productCreateSubmit.textContent = "Crear producto";
    }
  }

  async function loadInventory() {
    elements.inventoryLoading.hidden = false;
    showInventoryMessage(elements.inventoryStatus, "", false);
    try {
      const inventory = await window.ZonaPetDB.obtenerInventario();
      inventoryData = inventory;
      renderInventorySummary(inventory.resumen);
      renderProductCategories(inventory.categorias);
      renderInventoryProductResults();
      if (
        selectedInventoryProductId &&
        inventory.productos.some(product => String(product.id) === selectedInventoryProductId)
      ) {
        await selectInventoryProduct(selectedInventoryProductId);
      } else {
        selectedInventoryProductId = null;
        elements.inventoryProductDetails.hidden = true;
        elements.inventoryNoProduct.textContent = "Busca un producto y selecciónalo para consultar su información.";
        elements.inventoryNoProduct.hidden = false;
      }
    } finally {
      elements.inventoryLoading.hidden = true;
    }
  }

  function activateInventoryTab(tabName, focusTab) {
    const showQuery = tabName === "query";
    elements.inventoryTabQuery.setAttribute("aria-selected", String(showQuery));
    elements.inventoryTabQuery.tabIndex = showQuery ? 0 : -1;
    elements.inventoryTabAdd.setAttribute("aria-selected", String(!showQuery));
    elements.inventoryTabAdd.tabIndex = showQuery ? -1 : 0;
    elements.inventoryQueryPanel.hidden = !showQuery;
    elements.inventoryAddPanel.hidden = showQuery;
    if (focusTab) {
      (showQuery ? elements.inventoryTabQuery : elements.inventoryTabAdd).focus();
    }
  }

  function resetInventoryAccess() {
    elements.inventoryAccess.hidden = false;
    elements.inventoryAdminPanel.hidden = true;
    elements.inventorySignOut.hidden = true;
    elements.inventoryAccountEmail.textContent = "";
    selectedInventoryProductId = null;
    selectedInventoryProduct = null;
    inventoryDetailRequest += 1;
    elements.inventoryProductDetails.hidden = true;
    elements.inventoryProductDetailLoading.hidden = true;
    elements.inventoryProductResults.replaceChildren();
    elements.inventoryProductSearch.value = "";
    inventoryData = { categorias: [], productos: [], variantes_producto: [], resumen: null };
    activateInventoryTab("query", false);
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

  elements.inventoryTabQuery.addEventListener("click", () => activateInventoryTab("query", false));
  elements.inventoryTabAdd.addEventListener("click", () => activateInventoryTab("add", false));
  elements.inventoryProductStateButton.addEventListener("click", changeInventoryProductState);
  [elements.inventoryTabQuery, elements.inventoryTabAdd].forEach(tab => {
    tab.addEventListener("keydown", event => {
      if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
        event.preventDefault();
        activateInventoryTab(tab === elements.inventoryTabQuery ? "add" : "query", true);
      }
    });
  });
  elements.inventoryProductSearch.addEventListener("input", renderInventoryProductResults);
  elements.inventoryAvailabilityFilter.addEventListener("change", renderInventoryProductResults);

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
  elements.addProductVariant.addEventListener("click", createProductVariantRow);
  elements.productCategory.addEventListener("change", updateNewCategoryField);

  elements.productCreateForm.addEventListener("submit", createProduct);

  createProductVariantRow();
  renderCart();
  loadCatalog();
})();
