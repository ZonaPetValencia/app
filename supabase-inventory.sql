-- Ejecuta este archivo en el SQL Editor del proyecto Supabase.
-- Los identificadores de productos y variantes se asumen UUID.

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

create table if not exists public.movimientos_inventario (
  id bigint generated always as identity primary key,
  variante_id uuid not null,
  producto_nombre text not null,
  sku text not null,
  cantidad_cambio integer not null,
  cantidad_nueva numeric not null,
  motivo text not null,
  usuario_id uuid references auth.users(id) on delete set null,
  correo_administrador text,
  created_at timestamptz not null default now()
);

create index if not exists movimientos_inventario_created_at_idx
  on public.movimientos_inventario (created_at desc);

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

create or replace function public.ajustar_stock(
  p_variante_id uuid,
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

  if v_motivo = '' or length(v_motivo) > 200 then
    raise exception 'Indica un motivo de hasta 200 caracteres'
      using errcode = '22023';
  end if;

  select *
    into v_variant
    from public.variantes_producto
    where id = p_variante_id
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
    where id = p_variante_id;

  insert into public.movimientos_inventario (
    variante_id,
    producto_nombre,
    sku,
    cantidad_cambio,
    cantidad_nueva,
    motivo,
    usuario_id,
    correo_administrador
  ) values (
    v_variant.id,
    v_producto_nombre,
    v_variant.sku,
    p_cambio,
    v_stock_nuevo,
    v_motivo,
    auth.uid(),
    auth.jwt() ->> 'email'
  );

  return v_stock_nuevo;
end;
$$;

revoke all on function public.ajustar_stock(uuid, integer, text) from public, anon;
grant execute on function public.ajustar_stock(uuid, integer, text) to authenticated;

-- La cuenta debe existir en Supabase Dashboard > Authentication > Users.
insert into public.administradores (usuario_id)
values ('3c6f4193-34f5-4bcd-b783-4f724e59b1ac'::uuid)
on conflict (usuario_id) do nothing;
