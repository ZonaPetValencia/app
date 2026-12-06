-- Ejecuta este archivo en el SQL Editor del proyecto Supabase.
-- El ID de variante se maneja como texto para aceptar IDs UUID o numéricos.

create table if not exists public.administradores (
  usuario_id uuid primary key references auth.users(id) on delete cascade,
  creado_en timestamptz not null default now()
);

alter table public.administradores enable row level security;
revoke all on table public.administradores from public, anon, authenticated;
grant select on table public.administradores to authenticated;

drop policy if exists "admin_can_read_own_access" on public.administradores;
create policy "admin_can_read_own_access"
  on public.administradores
  for select
  to authenticated
  using (usuario_id = (select auth.uid()));

create or replace function public.es_administrador_inventario()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.administradores a
    where a.usuario_id = (select auth.uid())
  );
$$;

revoke all on function public.es_administrador_inventario() from public, anon;
grant execute on function public.es_administrador_inventario() to authenticated;

create table if not exists public.movimientos_inventario (
  id bigint generated always as identity primary key,
  producto_id bigint references public.productos(id) on delete set null,
  variante_id text not null,
  producto_nombre text not null,
  sku text not null,
  cantidad_cambio integer not null,
  cantidad_nueva numeric not null,
  tipo_movimiento text not null default 'ajuste_stock',
  detalles jsonb not null default '{}'::jsonb,
  motivo text not null,
  usuario_id uuid references auth.users(id) on delete set null,
  correo_administrador text,
  created_at timestamptz not null default now()
);

alter table public.movimientos_inventario
  alter column variante_id type text using variante_id::text;

alter table public.movimientos_inventario
  add column if not exists producto_id bigint references public.productos(id) on delete set null;

alter table public.movimientos_inventario
  add column if not exists tipo_movimiento text not null default 'ajuste_stock',
  add column if not exists detalles jsonb not null default '{}'::jsonb;

update public.movimientos_inventario m
  set producto_id = v.producto_id
  from public.variantes_producto v
  where m.producto_id is null
    and m.variante_id = v.id::text;

create index if not exists movimientos_inventario_created_at_idx
  on public.movimientos_inventario (created_at desc);
create index if not exists movimientos_inventario_producto_created_at_idx
  on public.movimientos_inventario (producto_id, created_at desc);

alter table public.movimientos_inventario enable row level security;
revoke all on table public.movimientos_inventario from public, anon, authenticated;
grant select on table public.movimientos_inventario to authenticated;

drop policy if exists "admins_can_read_inventory_movements" on public.movimientos_inventario;
create policy "admins_can_read_inventory_movements"
  on public.movimientos_inventario
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.administradores a
      where a.usuario_id = (select auth.uid())
    )
  );

alter table public.variantes_producto enable row level security;
alter table public.productos enable row level security;

-- Mantiene el catálogo disponible al administrador con sesión iniciada,
-- sin exponer las columnas internas de costos y comisiones.
revoke select on table public.variantes_producto from public, anon, authenticated;
grant select (id, producto_id, sku, color, talla, stock, precio_bcv_usd, activo)
  on public.variantes_producto to anon, authenticated;
grant select (id, nombre, slug, activo)
  on public.categorias to authenticated;
grant select (id, sku_base, categoria_id, nombre, en_catalogo, activo)
  on public.productos to authenticated;
grant select (id, producto_id, color, url_imagen, es_principal, orden)
  on public.imagenes_producto to authenticated;

drop policy if exists "authenticated_can_read_catalog_categories" on public.categorias;
create policy "authenticated_can_read_catalog_categories"
  on public.categorias
  for select
  to authenticated
  using (activo = true);

drop policy if exists "admins_can_read_inventory_categories" on public.categorias;
create policy "admins_can_read_inventory_categories"
  on public.categorias
  for select
  to authenticated
  using (public.es_administrador_inventario());

drop policy if exists "authenticated_can_read_catalog_products" on public.productos;
create policy "authenticated_can_read_catalog_products"
  on public.productos
  for select
  to authenticated
  using (activo = true and en_catalogo = true);

drop policy if exists "authenticated_can_read_catalog_variants" on public.variantes_producto;
create policy "authenticated_can_read_catalog_variants"
  on public.variantes_producto
  for select
  to authenticated
  using (activo = true);

drop policy if exists "authenticated_can_read_catalog_images" on public.imagenes_producto;
create policy "authenticated_can_read_catalog_images"
  on public.imagenes_producto
  for select
  to authenticated
  using (true);

drop policy if exists "admins_can_read_inventory_variants" on public.variantes_producto;
create policy "admins_can_read_inventory_variants"
  on public.variantes_producto
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.administradores a
      where a.usuario_id = (select auth.uid())
    )
  );

drop policy if exists "admins_can_read_inventory_products" on public.productos;
create policy "admins_can_read_inventory_products"
  on public.productos
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.administradores a
      where a.usuario_id = (select auth.uid())
    )
  );

-- Los cambios de stock solo se realizan a través de la función validada de abajo.
revoke update on table public.variantes_producto from public, anon, authenticated;

drop function if exists public.ajustar_stock(uuid, integer, text);

create or replace function public.ajustar_stock(
  p_variante_id text,
  p_cambio integer,
  p_motivo text
)
returns numeric
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_variant public.variantes_producto%rowtype;
  v_stock_actual numeric;
  v_stock_nuevo numeric;
  v_producto_nombre text;
  v_motivo text := btrim(coalesce(p_motivo, ''));
begin
  if auth.uid() is null or not exists (
    select 1
    from public.administradores a
    where a.usuario_id = auth.uid()
  ) then
    raise exception 'Se requiere una cuenta administradora'
      using errcode = '42501';
  end if;

  if p_cambio is null or p_cambio = 0 then
    raise exception 'El ajuste debe ser un número entero distinto de cero'
      using errcode = '22023';
  end if;

  if p_variante_id is null or btrim(p_variante_id) = '' then
    raise exception 'Indica una variante válida'
      using errcode = '22023';
  end if;

  if v_motivo = '' or length(v_motivo) > 200 then
    raise exception 'Indica un motivo de hasta 200 caracteres'
      using errcode = '22023';
  end if;

  select *
    into v_variant
    from public.variantes_producto
    where id::text = p_variante_id
    for update;

  if not found or not coalesce(v_variant.activo, false) then
    raise exception 'La variante no existe o no está activa'
      using errcode = '22023';
  end if;

  v_stock_actual := coalesce(v_variant.stock, 0);
  v_stock_nuevo := v_stock_actual + p_cambio;
  if v_stock_nuevo < 0 then
    raise exception 'El ajuste no puede dejar el stock por debajo de cero'
      using errcode = '22023';
  end if;

  select p.nombre
    into v_producto_nombre
    from public.productos p
    where p.id = v_variant.producto_id;

  if v_producto_nombre is null then
    raise exception 'No se encontró el producto asociado a la variante'
      using errcode = '22023';
  end if;

  update public.variantes_producto
    set stock = v_stock_nuevo
    where id::text = p_variante_id;

  insert into public.movimientos_inventario (
    producto_id,
    variante_id,
    producto_nombre,
    sku,
    cantidad_cambio,
    cantidad_nueva,
    tipo_movimiento,
    detalles,
    motivo,
    usuario_id,
    correo_administrador
  ) values (
    v_variant.producto_id,
    v_variant.id::text,
    v_producto_nombre,
    v_variant.sku,
    p_cambio,
    v_stock_nuevo,
    'ajuste_stock',
    jsonb_build_object('cambio', p_cambio, 'existencia_anterior', v_stock_actual, 'existencia_nueva', v_stock_nuevo),
    v_motivo,
    auth.uid(),
    auth.jwt() ->> 'email'
  );

  return v_stock_nuevo;
end;
$$;

revoke all on function public.ajustar_stock(text, integer, text) from public, anon;
grant execute on function public.ajustar_stock(text, integer, text) to authenticated;

create or replace function public.actualizar_valores_variante(
  p_variante_id text,
  p_cambios jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_variant public.variantes_producto%rowtype;
  v_producto_nombre text;
  v_campo text;
  v_actual numeric;
  v_nuevo numeric;
  v_detalles jsonb := '{}'::jsonb;
  v_campos_permitidos text[] := array[
    'costo_usd',
    'envio_importacion_usd',
    'precio_bcv_usd',
    'precio_divisa_usd',
    'precio_mayor_usd',
    'comision_ml_usd',
    'envio_ml_usd'
  ];
begin
  if not public.es_administrador_inventario() then
    raise exception 'Se requiere una cuenta administradora'
      using errcode = '42501';
  end if;

  if p_variante_id is null or btrim(p_variante_id) = '' then
    raise exception 'Indica una variante válida'
      using errcode = '22023';
  end if;
  if jsonb_typeof(p_cambios) is distinct from 'object'
     or jsonb_object_length(p_cambios) = 0 then
    raise exception 'Indica al menos un valor para actualizar'
      using errcode = '22023';
  end if;

  select *
    into v_variant
    from public.variantes_producto
    where id::text = p_variante_id
    for update;
  if not found then
    raise exception 'La variante no existe'
      using errcode = '22023';
  end if;

  for v_campo in
    select jsonb_object_keys(p_cambios)
  loop
    if not (v_campo = any(v_campos_permitidos)) then
      raise exception 'El campo % no se puede actualizar desde este módulo', v_campo
        using errcode = '22023';
    end if;
    if jsonb_typeof(p_cambios -> v_campo) is distinct from 'number' then
      raise exception 'El campo % debe ser un importe numérico', v_campo
        using errcode = '22023';
    end if;

    v_nuevo := (p_cambios ->> v_campo)::numeric;
    if v_nuevo < 0 then
      raise exception 'El campo % no puede ser negativo', v_campo
        using errcode = '22023';
    end if;

    v_actual := case v_campo
      when 'costo_usd' then v_variant.costo_usd
      when 'envio_importacion_usd' then v_variant.envio_importacion_usd
      when 'precio_bcv_usd' then v_variant.precio_bcv_usd
      when 'precio_divisa_usd' then v_variant.precio_divisa_usd
      when 'precio_mayor_usd' then v_variant.precio_mayor_usd
      when 'comision_ml_usd' then v_variant.comision_ml_usd
      when 'envio_ml_usd' then v_variant.envio_ml_usd
    end;

    if v_actual is distinct from v_nuevo then
      v_detalles := v_detalles || jsonb_build_object(
        v_campo,
        jsonb_build_object('anterior', v_actual, 'nuevo', v_nuevo)
      );
    end if;
  end loop;

  if v_detalles = '{}'::jsonb then
    raise exception 'No hay valores distintos para actualizar'
      using errcode = '22023';
  end if;

  update public.variantes_producto
    set costo_usd = case when p_cambios ? 'costo_usd' then (p_cambios ->> 'costo_usd')::numeric else costo_usd end,
        envio_importacion_usd = case when p_cambios ? 'envio_importacion_usd' then (p_cambios ->> 'envio_importacion_usd')::numeric else envio_importacion_usd end,
        precio_bcv_usd = case when p_cambios ? 'precio_bcv_usd' then (p_cambios ->> 'precio_bcv_usd')::numeric else precio_bcv_usd end,
        precio_divisa_usd = case when p_cambios ? 'precio_divisa_usd' then (p_cambios ->> 'precio_divisa_usd')::numeric else precio_divisa_usd end,
        precio_mayor_usd = case when p_cambios ? 'precio_mayor_usd' then (p_cambios ->> 'precio_mayor_usd')::numeric else precio_mayor_usd end,
        comision_ml_usd = case when p_cambios ? 'comision_ml_usd' then (p_cambios ->> 'comision_ml_usd')::numeric else comision_ml_usd end,
        envio_ml_usd = case when p_cambios ? 'envio_ml_usd' then (p_cambios ->> 'envio_ml_usd')::numeric else envio_ml_usd end
    where id::text = p_variante_id
    returning * into v_variant;

  select p.nombre
    into v_producto_nombre
    from public.productos p
    where p.id = v_variant.producto_id;

  insert into public.movimientos_inventario (
    producto_id,
    variante_id,
    producto_nombre,
    sku,
    cantidad_cambio,
    cantidad_nueva,
    tipo_movimiento,
    detalles,
    motivo,
    usuario_id,
    correo_administrador
  ) values (
    v_variant.producto_id,
    v_variant.id::text,
    coalesce(v_producto_nombre, 'Producto'),
    v_variant.sku,
    0,
    coalesce(v_variant.stock, 0),
    'actualizacion_valores',
    v_detalles,
    'Actualización de costos y precios',
    auth.uid(),
    auth.jwt() ->> 'email'
  );

  return to_jsonb(v_variant);
end;
$$;

revoke all on function public.actualizar_valores_variante(text, jsonb) from public, anon, authenticated;
grant execute on function public.actualizar_valores_variante(text, jsonb) to authenticated;

create or replace function public.actualizar_imagen_producto(
  p_imagen_id bigint,
  p_url_nueva text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_image public.imagenes_producto%rowtype;
  v_url_anterior text;
  v_producto_nombre text;
  v_variante_id text;
  v_sku text;
  v_stock numeric := 0;
begin
  if not public.es_administrador_inventario() then
    raise exception 'Se requiere una cuenta administradora'
      using errcode = '42501';
  end if;
  if p_imagen_id is null
     or p_url_nueva is null
     or length(btrim(p_url_nueva)) > 2048
     or (
       left(lower(btrim(p_url_nueva)), 8) <> 'https://'
       and left(lower(btrim(p_url_nueva)), 7) <> 'http://'
     ) then
    raise exception 'La imagen o su URL no son válidas'
      using errcode = '22023';
  end if;

  select *
    into v_image
    from public.imagenes_producto
    where id = p_imagen_id
    for update;
  if not found then
    raise exception 'La imagen no existe'
      using errcode = '22023';
  end if;
  v_url_anterior := v_image.url_imagen;
  if v_url_anterior = btrim(p_url_nueva) then
    raise exception 'La imagen seleccionada no ha cambiado'
      using errcode = '22023';
  end if;

  update public.imagenes_producto
    set url_imagen = btrim(p_url_nueva)
    where id = p_imagen_id
    returning * into v_image;

  select p.nombre
    into v_producto_nombre
    from public.productos p
    where p.id = v_image.producto_id;

  select v.id::text, v.sku, coalesce(v.stock, 0)
    into v_variante_id, v_sku, v_stock
    from public.variantes_producto v
    where v.producto_id = v_image.producto_id
      and v.color is not distinct from v_image.color
    order by v.id
    limit 1;
  if v_variante_id is null then
    select v.id::text, v.sku, coalesce(v.stock, 0)
      into v_variante_id, v_sku, v_stock
      from public.variantes_producto v
      where v.producto_id = v_image.producto_id
      order by v.id
      limit 1;
  end if;
  if v_variante_id is null then
    v_variante_id := 'imagen-' || p_imagen_id::text;
    v_sku := 'IMAGEN';
  end if;

  insert into public.movimientos_inventario (
    producto_id,
    variante_id,
    producto_nombre,
    sku,
    cantidad_cambio,
    cantidad_nueva,
    tipo_movimiento,
    detalles,
    motivo,
    usuario_id,
    correo_administrador
  ) values (
    v_image.producto_id,
    v_variante_id,
    coalesce(v_producto_nombre, 'Producto'),
    coalesce(v_sku, 'IMAGEN'),
    0,
    coalesce(v_stock, 0),
    'actualizacion_imagen',
    jsonb_build_object(
      'imagen_id', p_imagen_id,
      'color', v_image.color,
      'url_anterior', v_url_anterior,
      'url_nueva', v_image.url_imagen
    ),
    'Imagen de producto reemplazada',
    auth.uid(),
    auth.jwt() ->> 'email'
  );

  return to_jsonb(v_image);
end;
$$;

revoke all on function public.actualizar_imagen_producto(bigint, text) from public, anon, authenticated;
grant execute on function public.actualizar_imagen_producto(bigint, text) to authenticated;

create or replace function public.actualizar_estado_producto(
  p_producto_id bigint,
  p_activo boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product public.productos%rowtype;
  v_variant_id text;
  v_sku text;
  v_stock numeric := 0;
  v_tipo text;
begin
  if not public.es_administrador_inventario() then
    raise exception 'Se requiere una cuenta administradora'
      using errcode = '42501';
  end if;
  if p_producto_id is null or p_activo is null then
    raise exception 'Indica un estado de producto válido'
      using errcode = '22023';
  end if;

  select *
    into v_product
    from public.productos
    where id = p_producto_id
    for update;
  if not found then
    raise exception 'El producto no existe'
      using errcode = '22023';
  end if;
  if v_product.activo is not distinct from p_activo then
    raise exception 'El producto ya tiene ese estado'
      using errcode = '22023';
  end if;

  select v.id::text, v.sku, coalesce(v.stock, 0)
    into v_variant_id, v_sku, v_stock
    from public.variantes_producto v
    where v.producto_id = p_producto_id
    order by v.id
    limit 1;
  if v_variant_id is null then
    v_variant_id := 'producto-' || p_producto_id::text;
    v_sku := coalesce(v_product.sku_base, 'PRODUCTO');
  end if;

  update public.productos
    set activo = p_activo
    where id = p_producto_id
    returning * into v_product;

  v_tipo := case when p_activo then 'producto_reactivado' else 'producto_desactivado' end;
  insert into public.movimientos_inventario (
    producto_id,
    variante_id,
    producto_nombre,
    sku,
    cantidad_cambio,
    cantidad_nueva,
    tipo_movimiento,
    detalles,
    motivo,
    usuario_id,
    correo_administrador
  ) values (
    p_producto_id,
    v_variant_id,
    v_product.nombre,
    coalesce(v_sku, 'PRODUCTO'),
    0,
    coalesce(v_stock, 0),
    v_tipo,
    jsonb_build_object('activo', jsonb_build_object('anterior', not p_activo, 'nuevo', p_activo)),
    case when p_activo then 'Producto reactivado' else 'Producto desactivado' end,
    auth.uid(),
    auth.jwt() ->> 'email'
  );

  return to_jsonb(v_product);
end;
$$;

revoke all on function public.actualizar_estado_producto(bigint, boolean) from public, anon, authenticated;
grant execute on function public.actualizar_estado_producto(bigint, boolean) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('productos', 'productos', true, 26214400, array['image/webp'])
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "public_can_read_product_images" on storage.objects;
create policy "public_can_read_product_images"
  on storage.objects
  for select
  to public
  using (bucket_id = 'productos');

drop policy if exists "admins_can_upload_product_images" on storage.objects;
create policy "admins_can_upload_product_images"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'productos'
    and public.es_administrador_inventario()
  );

drop policy if exists "admins_can_delete_product_images" on storage.objects;
create policy "admins_can_delete_product_images"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'productos'
    and public.es_administrador_inventario()
  );

revoke insert, update, delete
  on table public.productos, public.variantes_producto, public.imagenes_producto
  from public, anon, authenticated;

create or replace function public.crear_producto_con_variantes(
  p_producto jsonb,
  p_variantes jsonb,
  p_imagenes jsonb
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_producto_id bigint;
  v_categoria_id bigint;
  v_variante jsonb;
  v_imagen jsonb;
  v_variante_id text;
  v_campo text;
  v_monto numeric;
  v_stock integer;
  v_sku_base text;
  v_nombre text;
  v_categoria_nombre text;
  v_categoria_slug text;
  v_categoria_slug_base text;
  v_slug_suffix integer := 2;
  v_campos_monetarios text[] := array[
    'costo_usd',
    'precio_bcv_usd',
    'precio_mayor_usd'
  ];
begin
  if auth.uid() is null or not exists (
    select 1
    from public.administradores a
    where a.usuario_id = auth.uid()
  ) then
    raise exception 'Se requiere una cuenta administradora'
      using errcode = '42501';
  end if;

  if jsonb_typeof(p_producto) is distinct from 'object' then
    raise exception 'Los datos del producto no son válidos'
      using errcode = '22023';
  end if;
  if jsonb_typeof(p_variantes) is distinct from 'array'
     or jsonb_typeof(p_imagenes) is distinct from 'array' then
    raise exception 'Las variantes y las imágenes deben enviarse como listas'
      using errcode = '22023';
  end if;
  if jsonb_array_length(p_variantes) = 0 or jsonb_array_length(p_imagenes) = 0 then
    raise exception 'Agrega al menos una variante y una imagen'
      using errcode = '22023';
  end if;

  v_sku_base := btrim(coalesce(
    nullif(p_producto ->> 'sku_base', ''),
    p_variantes -> 0 ->> 'sku',
    ''
  ));
  v_nombre := btrim(coalesce(p_producto ->> 'nombre', ''));
  if v_sku_base = '' or v_nombre = '' then
    raise exception 'El nombre del producto y el código de su primera variante son obligatorios'
      using errcode = '22023';
  end if;

  if nullif(btrim(coalesce(p_producto ->> 'categoria_id', '')), '') is null then
    v_categoria_nombre := btrim(coalesce(p_producto ->> 'categoria_nueva', ''));
    if v_categoria_nombre = '' or length(v_categoria_nombre) > 120 then
      raise exception 'Selecciona una categoría o indica una nueva de hasta 120 caracteres'
        using errcode = '22023';
    end if;

    select c.id
      into v_categoria_id
      from public.categorias c
      where lower(btrim(c.nombre)) = lower(v_categoria_nombre)
      order by c.id
      limit 1;

    if v_categoria_id is null then
      v_categoria_slug_base := trim(both '-' from regexp_replace(
        translate(
          lower(v_categoria_nombre),
          'áéíóúüñ',
          'aeiouun'
        ),
        '[^a-z0-9]+',
        '-',
        'g'
      ));
      if v_categoria_slug_base = '' then
        v_categoria_slug_base := 'categoria';
      end if;
      v_categoria_slug := v_categoria_slug_base;
      while exists (
        select 1
        from public.categorias c
        where c.slug = v_categoria_slug
      ) loop
        v_categoria_slug := v_categoria_slug_base || '-' || v_slug_suffix::text;
        v_slug_suffix := v_slug_suffix + 1;
      end loop;

      insert into public.categorias (nombre, slug, activo)
      values (v_categoria_nombre, v_categoria_slug, true)
      returning id into v_categoria_id;
    else
      update public.categorias
        set activo = true
        where id = v_categoria_id;
    end if;
  else
    v_categoria_id := (p_producto ->> 'categoria_id')::bigint;
    if not exists (
      select 1
      from public.categorias c
      where c.id = v_categoria_id
        and c.activo = true
    ) then
      raise exception 'La categoría no existe o no está activa'
        using errcode = '22023';
    end if;
  end if;

  insert into public.productos (sku_base, categoria_id, nombre, en_catalogo, activo)
  values (
    v_sku_base,
    v_categoria_id,
    v_nombre,
    coalesce((p_producto ->> 'en_catalogo')::boolean, true),
    coalesce((p_producto ->> 'activo')::boolean, true)
  )
  returning id into v_producto_id;

  for v_variante in
    select value from jsonb_array_elements(p_variantes) as product_variants(value)
  loop
    if jsonb_typeof(v_variante) <> 'object'
       or nullif(btrim(coalesce(v_variante ->> 'sku', '')), '') is null
       or nullif(btrim(coalesce(v_variante ->> 'stock', '')), '') is null then
      raise exception 'Cada variante requiere código y existencia'
        using errcode = '22023';
    end if;

    v_stock := (v_variante ->> 'stock')::integer;
    if v_stock < 0 then
      raise exception 'La existencia inicial no puede ser negativa'
        using errcode = '22023';
    end if;

    foreach v_campo in array v_campos_monetarios
    loop
      if nullif(btrim(coalesce(v_variante ->> v_campo, '')), '') is null then
        raise exception 'El campo % es obligatorio para cada variante', v_campo
          using errcode = '22023';
      end if;
      v_monto := (v_variante ->> v_campo)::numeric;
      if v_monto < 0 then
        raise exception 'El campo % no puede ser negativo', v_campo
          using errcode = '22023';
      end if;
    end loop;

    insert into public.variantes_producto (
      producto_id,
      sku,
      color,
      talla,
      stock,
      costo_usd,
      envio_importacion_usd,
      precio_bcv_usd,
      precio_divisa_usd,
      precio_mayor_usd,
      comision_ml_usd,
      envio_ml_usd,
      activo
    ) values (
      v_producto_id,
      btrim(v_variante ->> 'sku'),
      nullif(btrim(coalesce(v_variante ->> 'color', '')), ''),
      nullif(btrim(coalesce(v_variante ->> 'talla', '')), ''),
      v_stock,
      (v_variante ->> 'costo_usd')::numeric,
      0,
      (v_variante ->> 'precio_bcv_usd')::numeric,
      0,
      (v_variante ->> 'precio_mayor_usd')::numeric,
      0,
      0,
      true
    )
    returning id::text into v_variante_id;

    if v_stock > 0 then
      insert into public.movimientos_inventario (
        producto_id,
        variante_id,
        producto_nombre,
        sku,
        cantidad_cambio,
        cantidad_nueva,
        tipo_movimiento,
        detalles,
        motivo,
        usuario_id,
        correo_administrador
      ) values (
        v_producto_id,
        v_variante_id,
        v_nombre,
        btrim(v_variante ->> 'sku'),
        v_stock,
        v_stock,
        'existencia_inicial',
        jsonb_build_object('existencia_inicial', v_stock),
        'Existencia inicial al crear el producto',
        auth.uid(),
        auth.jwt() ->> 'email'
      );
    end if;
  end loop;

  if exists (
    select 1
    from (
      select distinct translate(
        lower(nullif(btrim(coalesce(variant_rows.value ->> 'color', '')), '')),
        'áéíóúüñ',
        'aeiouun'
      ) as color
      from jsonb_array_elements(p_variantes) as variant_rows(value)
    ) variant_colors
    where not exists (
      select 1
      from jsonb_array_elements(p_imagenes) as product_images(value)
      where translate(
        lower(nullif(btrim(coalesce(product_images.value ->> 'color', '')), '')),
        'áéíóúüñ',
        'aeiouun'
      )
        is not distinct from variant_colors.color
    )
  ) then
    raise exception 'Agrega al menos una imagen por cada color de variante'
      using errcode = '22023';
  end if;

  for v_imagen in
    select value from jsonb_array_elements(p_imagenes) as product_images(value)
  loop
    if jsonb_typeof(v_imagen) <> 'object'
       or nullif(btrim(coalesce(v_imagen ->> 'url_imagen', '')), '') is null then
      raise exception 'Cada imagen debe tener una URL válida'
        using errcode = '22023';
    end if;

    insert into public.imagenes_producto (
      producto_id,
      color,
      url_imagen,
      es_principal,
      orden
    ) values (
      v_producto_id,
      nullif(btrim(coalesce(v_imagen ->> 'color', '')), ''),
      btrim(v_imagen ->> 'url_imagen'),
      coalesce((v_imagen ->> 'es_principal')::boolean, false),
      coalesce((v_imagen ->> 'orden')::integer, 1)
    );
  end loop;

  return v_producto_id;
end;
$$;

revoke all on function public.crear_producto_con_variantes(jsonb, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.crear_producto_con_variantes(jsonb, jsonb, jsonb) to authenticated;

create or replace function public.obtener_detalle_producto_inventario(
  p_producto_id bigint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_detalle jsonb;
begin
  if not public.es_administrador_inventario() then
    raise exception 'Se requiere una cuenta administradora'
      using errcode = '42501';
  end if;

  if p_producto_id is null then
    raise exception 'Indica un producto válido'
      using errcode = '22023';
  end if;

  select jsonb_build_object(
    'producto', to_jsonb(p) || jsonb_build_object('categoria_nombre', c.nombre),
    'variantes', coalesce((
      select jsonb_agg(to_jsonb(v) order by v.sku)
      from public.variantes_producto v
      where v.producto_id = p.id
    ), '[]'::jsonb),
    'imagenes', coalesce((
      select jsonb_agg(to_jsonb(i) order by i.orden, i.id)
      from public.imagenes_producto i
      where i.producto_id = p.id
    ), '[]'::jsonb),
    'movimientos', coalesce((
      select jsonb_agg(to_jsonb(recent_moves) order by recent_moves.created_at desc)
      from (
        select m.*
        from public.movimientos_inventario m
        where m.producto_id = p.id
        order by m.created_at desc
        limit 100
      ) recent_moves
    ), '[]'::jsonb)
  )
    into v_detalle
    from public.productos p
    left join public.categorias c on c.id = p.categoria_id
    where p.id = p_producto_id;

  if v_detalle is null then
    raise exception 'No se encontró el producto solicitado'
      using errcode = '22023';
  end if;

  return v_detalle;
end;
$$;

revoke all on function public.obtener_detalle_producto_inventario(bigint) from public, anon, authenticated;
grant execute on function public.obtener_detalle_producto_inventario(bigint) to authenticated;

create or replace function public.obtener_resumen_inventario()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_resumen jsonb;
begin
  if not public.es_administrador_inventario() then
    raise exception 'Se requiere una cuenta administradora'
      using errcode = '42501';
  end if;

  with product_stats as (
    select
      p.id as producto_id,
      p.nombre as producto_nombre,
      p.sku_base,
      p.categoria_id,
      coalesce(c.nombre, 'Sin categoría') as categoria_nombre,
      coalesce(p.activo, false) as producto_activo,
      coalesce(p.en_catalogo, false) as en_catalogo,
      count(v.id) as variantes,
      coalesce(sum(greatest(coalesce(v.stock, 0), 0)), 0) as unidades_fisicas,
      coalesce(sum(
        case
          when coalesce(p.activo, false) and coalesce(v.activo, false)
            then greatest(coalesce(v.stock, 0), 0)
          else 0
        end
      ), 0) as unidades_disponibles,
      coalesce(sum(greatest(coalesce(v.stock, 0), 0) * coalesce(v.costo_usd, 0)), 0) as valor_costo,
      coalesce(sum(greatest(coalesce(v.stock, 0), 0) * coalesce(v.precio_bcv_usd, 0)), 0) as valor_venta,
      coalesce(sum(greatest(coalesce(v.stock, 0), 0) * coalesce(v.precio_mayor_usd, 0)), 0) as valor_mayor,
      coalesce(sum(
        case when coalesce(v.stock, 0) > 0 and v.costo_usd is null then v.stock else 0 end
      ), 0) as unidades_sin_costo,
      coalesce(sum(
        case when coalesce(v.stock, 0) > 0 and v.precio_bcv_usd is null then v.stock else 0 end
      ), 0) as unidades_sin_venta,
      coalesce(sum(
        case when coalesce(v.stock, 0) > 0 and v.precio_mayor_usd is null then v.stock else 0 end
      ), 0) as unidades_sin_mayor
    from public.productos p
    left join public.categorias c on c.id = p.categoria_id
    left join public.variantes_producto v on v.producto_id = p.id
    group by p.id, p.nombre, p.sku_base, p.categoria_id, p.activo, p.en_catalogo, c.nombre
  ),
  category_stats as (
    select
      categoria_id,
      categoria_nombre,
      count(*) as productos,
      coalesce(sum(unidades_fisicas), 0) as unidades_fisicas,
      coalesce(sum(unidades_disponibles), 0) as unidades_disponibles,
      coalesce(sum(valor_costo), 0) as valor_costo,
      coalesce(sum(valor_venta), 0) as valor_venta,
      coalesce(sum(valor_mayor), 0) as valor_mayor
    from product_stats
    group by categoria_id, categoria_nombre
  )
  select jsonb_build_object(
    'totales', (
      select jsonb_build_object(
        'productos', count(*),
        'productos_disponibles', count(*) filter (where unidades_disponibles > 0),
        'productos_no_disponibles', count(*) filter (where unidades_disponibles <= 0),
        'unidades_fisicas', coalesce(sum(unidades_fisicas), 0),
        'unidades_disponibles', coalesce(sum(unidades_disponibles), 0),
        'valor_costo', coalesce(sum(valor_costo), 0),
        'valor_venta', coalesce(sum(valor_venta), 0),
        'valor_mayor', coalesce(sum(valor_mayor), 0),
        'unidades_sin_costo', coalesce(sum(unidades_sin_costo), 0),
        'unidades_sin_venta', coalesce(sum(unidades_sin_venta), 0),
        'unidades_sin_mayor', coalesce(sum(unidades_sin_mayor), 0)
      )
      from product_stats
    ),
    'categorias', coalesce((
      select jsonb_agg(to_jsonb(category_stats) order by categoria_nombre)
      from category_stats
    ), '[]'::jsonb),
    'productos', coalesce((
      select jsonb_agg(to_jsonb(product_stats) order by producto_nombre, producto_id)
      from product_stats
    ), '[]'::jsonb)
  )
    into v_resumen;

  return v_resumen;
end;
$$;

revoke all on function public.obtener_resumen_inventario() from public, anon, authenticated;
grant execute on function public.obtener_resumen_inventario() to authenticated;

-- La cuenta debe existir en Supabase Dashboard > Authentication > Users.
insert into public.administradores (usuario_id)
values ('3c6f4193-34f5-4bcd-b783-4f724e59b1ac'::uuid)
on conflict (usuario_id) do nothing;
