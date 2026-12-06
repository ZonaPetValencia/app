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
    }
  };
})();
