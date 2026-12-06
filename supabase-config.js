window.ZONAPET_CONFIG = {
  SUPABASE_URL: "https://qicyvihiwlzhuvisjtjc.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_Cs1-JzQPMomlPnht3jGevA_tMQWEIOR"
};

(() => {
  const config = window.ZONAPET_CONFIG;
  if (!config.SUPABASE_URL || !config.SUPABASE_PUBLISHABLE_KEY) {
    window.ZONAPET_CONFIG_ERROR = "Configura la Project URL y la Publishable key en supabase-config.js.";
    return;
  }

  if (!window.supabase || typeof window.supabase.createClient !== "function") {
    window.ZONAPET_CONFIG_ERROR = "No se pudo cargar el cliente de Supabase. Revisa tu conexión a internet.";
    return;
  }

  const db = window.supabase.createClient(config.SUPABASE_URL, config.SUPABASE_PUBLISHABLE_KEY);

  window.ZonaPetDB = {
    async obtenerCatalogo() {
      const tablas = [
        {
          nombre: "categorias",
          consulta: db.from("categorias").select("id,nombre,slug,activo").eq("activo", true).order("nombre")
        },
        {
          nombre: "productos",
          consulta: db.from("productos").select("id,sku_base,categoria_id,nombre,en_catalogo,activo").eq("activo", true).eq("en_catalogo", true).order("nombre")
        },
        {
          nombre: "variantes_producto",
          consulta: db.from("variantes_producto").select("id,producto_id,sku,color,talla,stock,precio_bcv_usd,activo").eq("activo", true).order("sku")
        },
        {
          nombre: "imagenes_producto",
          consulta: db.from("imagenes_producto").select("id,producto_id,color,url_imagen,es_principal,orden").order("orden")
        }
      ];

      const resultados = await Promise.all(tablas.map(({ consulta }) => consulta));
      const datos = {};
      resultados.forEach((resultado, indice) => {
        if (resultado.error) {
          throw new Error(`No se pudo leer ${tablas[indice].nombre} desde Supabase: ${resultado.error.message}`);
        }
        datos[tablas[indice].nombre] = resultado.data || [];
      });

      return datos;
    },

    async obtenerSesion() {
      const { data, error } = await db.auth.getSession();
      if (error) throw new Error(`No se pudo verificar la sesión: ${error.message}`);
      return data.session;
    },

    async iniciarSesion(email, password) {
      const { data, error } = await db.auth.signInWithPassword({ email, password });
      if (error) throw new Error(`No se pudo iniciar sesión: ${error.message}`);
      return data.user;
    },

    async cerrarSesion() {
      const { error } = await db.auth.signOut();
      if (error) throw new Error(`No se pudo cerrar la sesión: ${error.message}`);
    },

    onAuthStateChange(callback) {
      return db.auth.onAuthStateChange(callback);
    },

    async obtenerAdministrador() {
      const { data: userData, error: userError } = await db.auth.getUser();
      if (userError) throw new Error(`No se pudo verificar la cuenta: ${userError.message}`);
      if (!userData.user) return null;

      const { data, error } = await db
        .from("administradores")
        .select("usuario_id")
        .eq("usuario_id", userData.user.id)
        .maybeSingle();
      if (error) throw new Error(`No se pudo validar el acceso administrativo: ${error.message}`);
      return data ? userData.user : null;
    },

    async obtenerInventario() {
      const consultas = [
        {
          nombre: "variantes_producto",
          consulta: db.from("variantes_producto")
            .select("id,producto_id,sku,color,talla,stock,activo")
            .order("sku")
        },
        {
          nombre: "productos",
          consulta: db.from("productos")
            .select("id,sku_base,categoria_id,nombre,en_catalogo,activo")
            .order("nombre")
        },
        {
          nombre: "categorias",
          consulta: db.from("categorias").select("id,nombre,activo").order("nombre")
        },
        {
          nombre: "resumen",
          consulta: db.rpc("obtener_resumen_inventario")
        }
      ];
      const resultados = await Promise.all(consultas.map(({ consulta }) => consulta));
      const datos = {};
      resultados.forEach((resultado, indice) => {
        if (resultado.error) {
          throw new Error(`No se pudo leer ${consultas[indice].nombre} del inventario: ${resultado.error.message}`);
        }
        if (consultas[indice].nombre === "resumen") {
          if (!resultado.data || !Array.isArray(resultado.data.productos) || !Array.isArray(resultado.data.categorias)) {
            throw new Error("Supabase devolvió un resumen de inventario incompleto.");
          }
          datos.resumen = resultado.data;
        } else {
          datos[consultas[indice].nombre] = resultado.data || [];
        }
      });
      return datos;
    },

    async obtenerDetalleProducto(productId) {
      const { data, error } = await db.rpc("obtener_detalle_producto_inventario", {
        p_producto_id: productId
      });
      if (error) throw new Error(`No se pudo consultar el producto: ${error.message}`);
      if (!data || !data.producto) throw new Error("Supabase devolvió un detalle de producto incompleto.");
      return data;
    },

    async actualizarValoresVariante(varianteId, cambios) {
      const { data, error } = await db.rpc("actualizar_valores_variante", {
        p_variante_id: String(varianteId),
        p_cambios: cambios
      });
      if (error) throw new Error(`No se pudieron actualizar los valores: ${error.message}`);
      return data;
    },

    async actualizarImagenProducto(imagenId, urlNueva) {
      const { data, error } = await db.rpc("actualizar_imagen_producto", {
        p_imagen_id: imagenId,
        p_url_nueva: urlNueva
      });
      if (error) throw new Error(`No se pudo actualizar la imagen: ${error.message}`);
      return data;
    },

    async actualizarEstadoProducto(productId, activo) {
      const { data, error } = await db.rpc("actualizar_estado_producto", {
        p_producto_id: productId,
        p_activo: activo
      });
      if (error) throw new Error(`No se pudo cambiar el estado del producto: ${error.message}`);
      return data;
    },

    async subirImagenProducto(path, imageBlob) {
      const { error } = await db.storage.from("productos").upload(path, imageBlob, {
        cacheControl: "31536000",
        contentType: "image/webp",
        upsert: false
      });
      if (error) throw new Error(`No se pudo subir ${path}: ${error.message}`);
      return db.storage.from("productos").getPublicUrl(path).data.publicUrl;
    },

    async eliminarImagenesProducto(paths) {
      if (!paths.length) return;
      const { error } = await db.storage.from("productos").remove(paths);
      if (error) throw new Error(`No se pudieron limpiar las imágenes no asociadas: ${error.message}`);
    },

    async crearProducto(producto, variantes, imagenes) {
      const { data, error } = await db.rpc("crear_producto_con_variantes", {
        p_producto: producto,
        p_variantes: variantes,
        p_imagenes: imagenes
      });
      if (error) throw new Error(`No se pudo crear el producto: ${error.message}`);
      return data;
    },

    async ajustarStock(varianteId, cambio, motivo) {
      const { data, error } = await db.rpc("ajustar_stock", {
        p_variante_id: String(varianteId),
        p_cambio: cambio,
        p_motivo: motivo
      });
      if (error) throw new Error(`No se pudo actualizar el inventario: ${error.message}`);
      return data;
    }
  };
})();
