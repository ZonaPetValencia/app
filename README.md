# ZonaPet Valencia

Catálogo de productos para mascotas con variantes de color y talla, precio BCV en USD, stock e imágenes. El carrito se almacena en el navegador; no se envían ni guardan pedidos.

## Conexión a Supabase

Completa `SUPABASE_URL` y `SUPABASE_PUBLISHABLE_KEY` en `supabase-config.js` con los datos del proyecto ZonaPet. En el navegador solo debe utilizarse una Publishable key. No uses una clave `service_role` o Secret key.

La aplicación consulta estas tablas:

- `categorias`: `id`, `nombre`, `slug`, `activo`.
- `productos`: `id`, `sku_base`, `categoria_id`, `nombre`, `en_catalogo`, `activo`.
- `variantes_producto`: `id`, `producto_id`, `sku`, `color`, `talla`, `stock`, `precio_bcv_usd`, `activo`.
- `imagenes_producto`: `id`, `producto_id`, `color`, `url_imagen`, `es_principal`, `orden`.

Las políticas RLS deben permitir lectura pública del catálogo. La tabla `variantes_producto` también contiene costos y comisiones: no concedas `SELECT` público a todas sus columnas. Limita el rol `anon` a `id`, `producto_id`, `sku`, `color`, `talla`, `stock`, `precio_bcv_usd` y `activo`, que son los campos usados por la tienda. La app muestra categorías activas, productos activos publicados y variantes activas. El acceso administrativo usa Supabase Auth y las tablas `administradores` y `movimientos_inventario`; no hay integración de pedidos ni de tasas.

Para ver la app localmente, sirve la carpeta con un servidor estático, por ejemplo la extensión Live Server de VS Code, y abre `index.html`. Al publicar, incluye `index.html`, `index-app.js`, `supabase-config.js`, `zonapet.css`, `navigation.js`, `navigation.css` y `logo_zonapet.webp` en la raíz.

## Gestión privada de inventario

El enlace **Inventario** abre un panel para administradores autenticados, separado en las pestañas **Consultar inventario** y **Agregar inventario**. La consulta permite buscar por nombre, código, categoría, color o talla; al seleccionar un producto muestra sus imágenes, variantes, existencias, costos/precios y hasta los últimos 100 movimientos. Desde cada variante activa también se puede ajustar stock indicando un motivo. La existencia inicial positiva se registra como movimiento al crear el producto. No se puede retirar más stock del disponible. Los productos sin ninguna variante activa con existencia positiva se ocultan del catálogo; al reponer una variante vuelven a mostrarse si siguen activos y publicados. El carrito sigue siendo una demostración local y no modifica existencias: las ventas deberán integrarse mediante una operación de servidor segura cuando se implemente el checkout.

La consulta incluye filtros **Mostrar todo el inventario**, **Disponible** y **No disponible** y carga todos los productos aunque no se escriba una búsqueda. Disponible significa que el producto y al menos una variante están activos y tienen stock positivo. El resumen muestra unidades físicas y disponibles, cantidad de productos, inversión a costo y valores potenciales de venta BCV y al mayor, tanto generales como por categoría; cada resultado incluye esos datos por producto. La valuación usa el stock físico (incluidos productos o variantes inactivos) multiplicado por los importes configurados; si un precio no está informado, su valor se calcula como cero y se indica cuántas unidades carecen de ese dato. Todavía no hay análisis de rotación: el carrito no registra ventas y no hay datos de ventas persistidos para calcularlo.

En la ficha de consulta se pueden editar los siete importes monetarios por variante y reemplazar imágenes. El botón de actualización aparece solo cuando hay cambios válidos y cada operación solicita confirmación. Los valores anteriores y nuevos, las URL de imágenes y los cambios de estado se guardan en el historial del producto. **Eliminar producto** lo desactiva y lo oculta del catálogo sin borrar sus variantes, imágenes ni movimientos; se puede reactivar desde la misma ficha.

El mismo panel permite crear productos, agregar una o más variantes y cargar una galería por color. No se solicita un código base del producto: se toma automáticamente el código de la primera variante. Las variantes solicitan código (columna `sku`), color, talla, existencia inicial y tres importes en USD: costo (`costo_usd`), venta (`precio_bcv_usd`) y venta al mayor (`precio_mayor_usd`). Los otros campos monetarios internos de la tabla se guardan en cero. Se puede seleccionar una categoría existente o crear una nueva al guardar el producto. Cada color requiere al menos una imagen; la primera queda como principal. El navegador convierte JPG, PNG o WebP a WebP de calidad 92% sin cambiar las dimensiones, y los archivos se guardan en el bucket público `productos`; solo administradores pueden subirlos o eliminarlos. La calidad 92% es una conversión con pérdida optimizada, no una garantía de compresión matemáticamente sin pérdida.

Para activar el panel:

1. En **Authentication > Users**, confirma que existe la cuenta con el UUID configurado al final de `supabase-inventory.sql`. Si creas otra cuenta, reemplaza ese UUID por el que genere Supabase. Desactiva el registro público de usuarios; la app solo ofrece inicio de sesión.
2. Revisa y ejecuta el archivo `supabase-inventory.sql` completo en el SQL Editor de tu proyecto. El script configura el inventario, el bucket de imágenes y las funciones protegidas de creación, consulta, actualización y resumen agregado de inventario; acepta IDs de variante numéricos o UUID y agrega ese usuario a `administradores`.
3. Inicia sesión desde el enlace **Inventario** de la tienda. Solo las cuentas añadidas a `administradores` pueden consultar o cambiar el inventario. Ejecuta nuevamente el SQL completo cuando incorpores cambios posteriores a las funciones de inventario.

La clave Publishable se usa en el navegador; nunca configures una clave `service_role` o Secret key en la app.
