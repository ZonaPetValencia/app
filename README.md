# ZonaPet Valencia

Catálogo de productos para mascotas con variantes de color y talla, precio BCV en USD, stock e imágenes. El carrito se almacena en el navegador; no se envían ni guardan pedidos.

## Conexión a Supabase

Completa `SUPABASE_URL` y `SUPABASE_PUBLISHABLE_KEY` en `supabase-config.js` con los datos del proyecto ZonaPet. En el navegador solo debe utilizarse una Publishable key. No uses una clave `service_role` o Secret key.

La aplicación consulta estas tablas:

- `categorias`: `id`, `nombre`, `slug`, `activo`.
- `productos`: `id`, `sku_base`, `categoria_id`, `nombre`, `en_catalogo`, `activo`.
- `variantes_producto`: `id`, `producto_id`, `sku`, `color`, `talla`, `stock`, `precio_bcv_usd`, `activo`.
- `imagenes_producto`: `id`, `producto_id`, `color`, `url_imagen`, `es_principal`, `orden`.

Las políticas RLS deben permitir lectura pública del catálogo. La tabla `variantes_producto` también contiene costos y comisiones: no concedas `SELECT` público a todas sus columnas. Limita el rol `anon` a `id`, `producto_id`, `sku`, `color`, `talla`, `stock`, `precio_bcv_usd` y `activo`, que son los campos usados por la tienda. La app muestra categorías activas, productos activos publicados y variantes activas. No se conectan tablas de usuarios, pedidos ni configuración de tasas.

Para ver la app localmente, sirve la carpeta con un servidor estático, por ejemplo la extensión Live Server de VS Code, y abre `index.html`. Al publicar, incluye `index.html`, `index-app.js`, `supabase-config.js`, `zonapet.css`, `navigation.js` y `navigation.css`.
