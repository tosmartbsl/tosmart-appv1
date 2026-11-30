begin;

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_is_first_profile boolean;
begin
  perform pg_catalog.pg_advisory_xact_lock(9142026);
  select not exists (select 1 from public.profiles) into v_is_first_profile;

  insert into public.profiles (user_id, email, full_name, role)
  values (
    new.id,
    lower(coalesce(new.email, '')),
    coalesce(nullif(new.raw_user_meta_data ->> 'full_name', ''), split_part(coalesce(new.email, ''), '@', 1)),
    case when v_is_first_profile then 'Super Admin' else 'Kasir' end
  )
  on conflict (user_id) do update
    set email = excluded.email,
        full_name = case when public.profiles.full_name = '' then excluded.full_name else public.profiles.full_name end,
        updated_at = now();
  return new;
end;
$$;

create policy products_insert_allowed on public.products for insert to authenticated
  with check (public.can_access('inventory', 'all') or public.can_access('catalog', 'all'));
create policy products_delete_allowed on public.products for delete to authenticated
  using (public.can_access('inventory', 'all') or public.can_access('catalog', 'all'));
create policy product_purchase_units_manage_allowed on public.product_purchase_units for all to authenticated
  using (public.can_access('catalog', 'all')) with check (public.can_access('catalog', 'all'));
grant insert (name, sku, category_id, price, cost, stock, min_stock, active, color, unit) on public.products to authenticated;
grant delete on public.products to authenticated;
grant insert, update, delete on public.product_purchase_units to authenticated;

create or replace function public.record_sale(
  p_items jsonb,
  p_payment text,
  p_cash_received numeric default null,
  p_customer_name text default 'Pelanggan umum',
  p_customer_phone text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_invoice text;
  v_sale_id bigint;
  v_total numeric(14,2) := 0;
  v_has_tosco boolean := false;
  v_line record;
  v_cashier_name text;
begin
  if v_user_id is null or not public.can_access('pos', 'all') then
    raise exception 'Tidak memiliki akses untuk membuat transaksi.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 100 then
    raise exception 'Daftar item transaksi tidak valid.' using errcode = '22023';
  end if;
  if p_payment not in ('Tunai', 'QRIS', 'Debit') then
    raise exception 'Metode pembayaran tidak valid.' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_items) as line(value)
    where jsonb_typeof(line.value) <> 'object'
      or coalesce(line.value ->> 'product_id', '') !~ '^[0-9]+$'
      or coalesce(line.value ->> 'quantity', '') !~ '^[0-9]+([.][0-9]{1,3})?$'
      or (line.value ->> 'quantity')::numeric <= 0
      or (line.value ->> 'quantity')::numeric > 10000
  ) then
    raise exception 'Jumlah item transaksi tidak valid.' using errcode = '22023';
  end if;

  perform product.id
  from public.products as product
  join (
    select (line.value ->> 'product_id')::bigint as product_id
    from jsonb_array_elements(p_items) as line(value)
    group by (line.value ->> 'product_id')::bigint
  ) as requested on requested.product_id = product.id
  order by product.id
  for update;

  if (
    select count(distinct (line.value ->> 'product_id')::bigint)
    from jsonb_array_elements(p_items) as line(value)
  ) <> (
    select count(*) from public.products as product
    where product.id in (
      select distinct (line.value ->> 'product_id')::bigint
      from jsonb_array_elements(p_items) as line(value)
    ) and product.active = true
  ) then
    raise exception 'Produk tidak ditemukan atau tidak aktif.' using errcode = '22023';
  end if;

  for v_line in
    select product.id, product.name, product.sku, category.name as category_name, product.unit,
      product.price, product.stock, sum((line.value ->> 'quantity')::numeric) as quantity
    from jsonb_array_elements(p_items) as line(value)
    join public.products as product on product.id = (line.value ->> 'product_id')::bigint and product.active = true
    join public.categories as category on category.id = product.category_id
    group by product.id, product.name, product.sku, category.name, product.unit, product.price, product.stock
    order by product.id
  loop
    if v_line.stock < v_line.quantity then
      raise exception 'Stok % tidak mencukupi.', v_line.name using errcode = '23514';
    end if;
    v_total := v_total + v_line.price * v_line.quantity;
    if lower(v_line.category_name) = 'tosco' then v_has_tosco := true; end if;
  end loop;

  if p_payment = 'Tunai' and coalesce(p_cash_received, 0) < v_total then
    raise exception 'Uang tunai yang diterima kurang dari total transaksi.' using errcode = '23514';
  end if;

  v_invoice := 'TRX-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  select coalesce(profile.full_name, split_part(profile.email, '@', 1), 'Kasir Tosmart')
    into v_cashier_name from public.profiles as profile where profile.user_id = v_user_id;
  insert into public.sales (
    invoice, cashier_id, cashier_name, customer_name, customer_phone, payment, total,
    cash_received, change, status, order_status, has_tosco_items
  ) values (
    v_invoice, v_user_id, coalesce(v_cashier_name, 'Kasir Tosmart'),
    coalesce(nullif(btrim(p_customer_name), ''), 'Pelanggan umum'), coalesce(btrim(p_customer_phone), ''),
    p_payment, v_total, case when p_payment = 'Tunai' then p_cash_received else null end,
    case when p_payment = 'Tunai' then p_cash_received - v_total else null end,
    'Selesai', case when v_has_tosco then 'waiting' else null end, v_has_tosco
  ) returning id into v_sale_id;

  for v_line in
    select product.id, product.name, product.sku, category.name as category_name, product.unit,
      product.price, product.stock, sum((line.value ->> 'quantity')::numeric) as quantity
    from jsonb_array_elements(p_items) as line(value)
    join public.products as product on product.id = (line.value ->> 'product_id')::bigint and product.active = true
    join public.categories as category on category.id = product.category_id
    group by product.id, product.name, product.sku, category.name, product.unit, product.price, product.stock
    order by product.id
  loop
    update public.products set stock = stock - v_line.quantity, updated_at = now()
    where id = v_line.id and stock >= v_line.quantity;
    if not found then raise exception 'Stok % berubah. Muat ulang lalu coba kembali.', v_line.name using errcode = '23514'; end if;
    insert into public.sale_items (sale_id, product_id, product_name, sku, category_name, unit, quantity, unit_price)
      values (v_sale_id, v_line.id, v_line.name, v_line.sku, v_line.category_name, v_line.unit, v_line.quantity, v_line.price);
    insert into public.inventory_movements (product_id, product_name, sku, kind, quantity, reason, actor_id)
      values (v_line.id, v_line.name, v_line.sku, 'Penjualan', -v_line.quantity, v_invoice, v_user_id);
  end loop;

  if nullif(btrim(p_customer_phone), '') is not null then
    update public.customers
      set purchases_total = purchases_total + v_total,
          points = points + floor(v_total / 1000)::bigint
    where phone = btrim(p_customer_phone);
  end if;

  return jsonb_build_object('id', v_sale_id, 'invoice', v_invoice, 'total', v_total, 'created_at', now());
end;
$$;

create or replace function public.update_order_status(p_sale_id bigint, p_status text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_updated integer;
begin
  if auth.uid() is null or not public.can_access('orders', 'all') then
    raise exception 'Tidak memiliki akses untuk memperbarui pesanan.' using errcode = '42501';
  end if;
  if p_status not in ('waiting', 'ready', 'completed') then
    raise exception 'Status pesanan tidak valid.' using errcode = '22023';
  end if;
  update public.sales set order_status = p_status
    where id = p_sale_id and has_tosco_items = true;
  get diagnostics v_updated = row_count;
  if v_updated = 0 then raise exception 'Pesanan tidak ditemukan.' using errcode = 'P0002'; end if;
  return true;
end;
$$;

create or replace function public.adjust_inventory(
  p_product_id bigint,
  p_delta numeric,
  p_kind text,
  p_reason text default '',
  p_warehouse text default 'Gudang Utama'
)
returns numeric
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product public.products%rowtype;
  v_stock numeric(14,3);
begin
  if auth.uid() is null or not public.can_access('inventory', 'all') then
    raise exception 'Tidak memiliki akses untuk mengubah stok.' using errcode = '42501';
  end if;
  if p_delta = 0 or abs(p_delta) > 1000000 or p_kind not in ('Tambah stok', 'Kurangi stok', 'Atur stok') then
    raise exception 'Perubahan stok tidak valid.' using errcode = '22023';
  end if;
  select * into v_product from public.products where id = p_product_id for update;
  if not found then raise exception 'Produk tidak ditemukan.' using errcode = 'P0002'; end if;
  v_stock := v_product.stock + p_delta;
  if v_stock < 0 then raise exception 'Stok tidak mencukupi.' using errcode = '23514'; end if;
  update public.products set stock = v_stock, updated_at = now() where id = p_product_id;
  insert into public.inventory_movements (product_id, product_name, sku, kind, quantity, reason, warehouse, actor_id)
    values (v_product.id, v_product.name, v_product.sku, p_kind, p_delta, coalesce(nullif(btrim(p_reason), ''), 'Penyesuaian stok'), coalesce(nullif(btrim(p_warehouse), ''), 'Gudang Utama'), auth.uid());
  return v_stock;
end;
$$;

create or replace function public.transfer_inventory(
  p_product_id bigint,
  p_quantity numeric,
  p_source text,
  p_destination text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product public.products%rowtype;
  v_group uuid := gen_random_uuid();
begin
  if auth.uid() is null or not public.can_access('inventory', 'all') then
    raise exception 'Tidak memiliki akses untuk mentransfer stok.' using errcode = '42501';
  end if;
  if p_quantity <= 0 or p_quantity > 1000000 or nullif(btrim(p_source), '') is null or nullif(btrim(p_destination), '') is null or btrim(p_source) = btrim(p_destination) then
    raise exception 'Rincian transfer tidak valid.' using errcode = '22023';
  end if;
  select * into v_product from public.products where id = p_product_id for update;
  if not found then raise exception 'Produk tidak ditemukan.' using errcode = 'P0002'; end if;
  if v_product.stock < p_quantity then raise exception 'Stok tidak mencukupi untuk transfer.' using errcode = '23514'; end if;
  insert into public.inventory_movements (movement_group, product_id, product_name, sku, kind, quantity, reason, warehouse, actor_id)
    values
      (v_group, v_product.id, v_product.name, v_product.sku, 'Transfer keluar', -p_quantity, btrim(p_source) || ' → ' || btrim(p_destination), btrim(p_source), auth.uid()),
      (v_group, v_product.id, v_product.name, v_product.sku, 'Transfer masuk', p_quantity, btrim(p_source) || ' → ' || btrim(p_destination), btrim(p_destination), auth.uid());
  return true;
end;
$$;

create or replace function public.create_purchase(p_supplier text, p_note text, p_items jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_purchase_id text;
  v_total numeric(14,2) := 0;
  v_line record;
  v_count integer;
begin
  if auth.uid() is null or not public.can_access('purchases', 'all') then
    raise exception 'Tidak memiliki akses untuk membuat pesanan pembelian.' using errcode = '42501';
  end if;
  if nullif(btrim(p_supplier), '') is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 100 then
    raise exception 'Vendor dan item pesanan wajib diisi.' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_items) as line(value)
    where jsonb_typeof(line.value) <> 'object'
      or coalesce(line.value ->> 'product_id', '') !~ '^[0-9]+$'
      or coalesce(line.value ->> 'quantity', '') !~ '^[0-9]+([.][0-9]{1,3})?$'
      or coalesce(line.value ->> 'purchase_price', '') !~ '^[0-9]+([.][0-9]{1,2})?$'
      or coalesce(line.value ->> 'conversion_factor', '') !~ '^[0-9]+([.][0-9]{1,3})?$'
      or (line.value ->> 'quantity')::numeric <= 0
      or (line.value ->> 'purchase_price')::numeric <= 0
      or (line.value ->> 'conversion_factor')::numeric < 0.001
  ) then
    raise exception 'Jumlah, konversi, atau harga pembelian tidak valid.' using errcode = '22023';
  end if;
  if (select count(*) from jsonb_array_elements(p_items)) <> (select count(distinct (line.value ->> 'product_id')::bigint) from jsonb_array_elements(p_items) as line(value)) then
    raise exception 'Produk yang sama tidak boleh dicantumkan dua kali.' using errcode = '22023';
  end if;

  for v_line in
    select product.id, product.name, product.sku, product.unit,
      (line.value ->> 'quantity')::numeric as quantity,
      (line.value ->> 'conversion_factor')::numeric as conversion_factor,
      (line.value ->> 'purchase_price')::numeric as purchase_price,
      nullif(line.value ->> 'selling_price', '')::numeric as selling_price,
      coalesce(line.value ->> 'selling_price_unit', 'purchase') as selling_price_unit,
      coalesce(line.value ->> 'purchase_unit', product.unit) as purchase_unit
    from jsonb_array_elements(p_items) as line(value)
    join public.products as product on product.id = (line.value ->> 'product_id')::bigint and product.active = true
    order by product.id
  loop
    if v_line.purchase_unit = v_line.unit then
      if v_line.conversion_factor <> 1 then raise exception 'Konversi satuan stok dasar harus 1.' using errcode = '22023'; end if;
    elsif not exists (
      select 1 from public.product_purchase_units as unit_option
      where unit_option.product_id = v_line.id and lower(unit_option.name) = lower(v_line.purchase_unit)
        and unit_option.factor = v_line.conversion_factor
    ) then
      raise exception 'Satuan beli produk % tidak terdaftar.', v_line.name using errcode = '22023';
    end if;
    if v_line.selling_price is not null and (v_line.selling_price <= 0 or v_line.selling_price_unit not in ('purchase', 'stock')) then
      raise exception 'Harga jual tidak valid.' using errcode = '22023';
    end if;
    v_total := v_total + v_line.quantity * v_line.purchase_price;
  end loop;
  select count(*) into v_count from jsonb_array_elements(p_items) as line(value)
    join public.products as product on product.id = (line.value ->> 'product_id')::bigint and product.active = true;
  if v_count <> jsonb_array_length(p_items) then raise exception 'Produk tidak ditemukan atau tidak aktif.' using errcode = '22023'; end if;

  v_purchase_id := 'PO-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  insert into public.purchases (id, supplier, note, status, total, created_by)
    values (v_purchase_id, btrim(p_supplier), nullif(btrim(coalesce(p_note, '')), ''), 'Pending', v_total, auth.uid());
  insert into public.purchase_items (
    purchase_id, product_id, product_name, sku, quantity, received, purchase_unit, stock_unit,
    conversion_factor, purchase_price, selling_price, selling_price_unit
  )
  select v_purchase_id, product.id, product.name, product.sku,
    (line.value ->> 'quantity')::numeric, 0,
    coalesce(line.value ->> 'purchase_unit', product.unit), product.unit,
    (line.value ->> 'conversion_factor')::numeric,
    (line.value ->> 'purchase_price')::numeric,
    nullif(line.value ->> 'selling_price', '')::numeric,
    case when nullif(line.value ->> 'selling_price', '') is null then null else coalesce(line.value ->> 'selling_price_unit', 'purchase') end
  from jsonb_array_elements(p_items) as line(value)
  join public.products as product on product.id = (line.value ->> 'product_id')::bigint;
  return jsonb_build_object('id', v_purchase_id, 'total', v_total, 'status', 'Pending');
end;
$$;

create or replace function public.approve_purchase(p_purchase_id text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_updated integer;
begin
  if auth.uid() is null or not public.can_access('purchases', 'all') then
    raise exception 'Tidak memiliki akses untuk menyetujui pembelian.' using errcode = '42501';
  end if;
  update public.purchases set status = 'Approved', updated_at = now()
    where id = p_purchase_id and status in ('Draft', 'Pending');
  get diagnostics v_updated = row_count;
  if v_updated = 0 then raise exception 'Pesanan tidak ditemukan atau tidak dapat disetujui.' using errcode = 'P0002'; end if;
  return true;
end;
$$;

create or replace function public.receive_purchase_item(
  p_purchase_id text,
  p_product_id bigint,
  p_quantity numeric,
  p_warehouse text default 'Gudang Utama'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_purchase public.purchases%rowtype;
  v_item public.purchase_items%rowtype;
  v_product public.products%rowtype;
  v_added numeric(14,3);
  v_new_stock numeric(14,3);
  v_new_cost numeric(14,2);
  v_next_price numeric(14,2);
  v_next_status text;
begin
  if auth.uid() is null or not public.can_access('purchases', 'all') then
    raise exception 'Tidak memiliki akses untuk menerima barang.' using errcode = '42501';
  end if;
  if p_quantity <= 0 or p_quantity > 1000000 then raise exception 'Jumlah penerimaan tidak valid.' using errcode = '22023'; end if;
  select * into v_purchase from public.purchases where id = p_purchase_id for update;
  if not found or v_purchase.status not in ('Approved', 'Ordered', 'Partially Received') then
    raise exception 'Pesanan belum disetujui atau tidak dapat diterima.' using errcode = '23514';
  end if;
  select * into v_item from public.purchase_items
    where purchase_id = p_purchase_id and product_id = p_product_id for update;
  if not found then raise exception 'Produk tidak termasuk dalam pesanan.' using errcode = 'P0002'; end if;
  if p_quantity > v_item.quantity - v_item.received then raise exception 'Jumlah penerimaan melebihi sisa pesanan.' using errcode = '23514'; end if;
  select * into v_product from public.products where id = p_product_id for update;
  v_added := p_quantity * v_item.conversion_factor;
  v_new_stock := v_product.stock + v_added;
  v_new_cost := case when v_new_stock = 0 then v_product.cost
    else round(((v_product.stock * v_product.cost) + (p_quantity * v_item.purchase_price)) / v_new_stock, 2) end;
  v_next_price := case when v_item.selling_price is null then v_product.price
    when v_item.selling_price_unit = 'purchase' then round(v_item.selling_price / v_item.conversion_factor, 2)
    else v_item.selling_price end;
  update public.products set stock = v_new_stock, cost = v_new_cost, price = v_next_price, active = true, updated_at = now()
    where id = p_product_id;
  update public.purchase_items set received = received + p_quantity
    where purchase_id = p_purchase_id and product_id = p_product_id;
  insert into public.inventory_movements (product_id, product_name, sku, kind, quantity, reason, warehouse, actor_id)
    values (v_product.id, v_product.name, v_product.sku, 'Penerimaan pembelian', v_added,
      p_purchase_id || ' · ' || p_quantity || ' ' || v_item.purchase_unit,
      coalesce(nullif(btrim(p_warehouse), ''), 'Gudang Utama'), auth.uid());
  if not exists (select 1 from public.purchase_items where purchase_id = p_purchase_id and received < quantity) then
    v_next_status := 'Received';
  else
    v_next_status := 'Partially Received';
  end if;
  update public.purchases set status = v_next_status, updated_at = now() where id = p_purchase_id;
  return jsonb_build_object('purchase_id', p_purchase_id, 'product_id', p_product_id, 'received', v_item.received + p_quantity,
    'stock_added', v_added, 'stock', v_new_stock, 'cost', v_new_cost, 'price', v_next_price, 'status', v_next_status);
end;
$$;

create or replace function public.return_sale(p_sale_id bigint)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sale public.sales%rowtype;
  v_item record;
begin
  if auth.uid() is null or not public.can_access('sales', 'all') then
    raise exception 'Tidak memiliki akses untuk memproses retur.' using errcode = '42501';
  end if;
  select * into v_sale from public.sales where id = p_sale_id for update;
  if not found or v_sale.status <> 'Selesai' then raise exception 'Transaksi tidak ditemukan atau sudah diretur.' using errcode = '23514'; end if;
  for v_item in select * from public.sale_items where sale_id = p_sale_id and product_id is not null order by product_id loop
    update public.products set stock = stock + v_item.quantity, updated_at = now() where id = v_item.product_id;
    insert into public.inventory_movements (product_id, product_name, sku, kind, quantity, reason, actor_id)
      values (v_item.product_id, v_item.product_name, v_item.sku, 'Retur penjualan', v_item.quantity, v_sale.invoice, auth.uid());
  end loop;
  update public.sales set status = 'Diretur' where id = p_sale_id;
  return true;
end;
$$;

revoke all on function public.record_sale(jsonb, text, numeric, text, text) from public, anon;
revoke all on function public.update_order_status(bigint, text) from public, anon;
revoke all on function public.adjust_inventory(bigint, numeric, text, text, text) from public, anon;
revoke all on function public.transfer_inventory(bigint, numeric, text, text) from public, anon;
revoke all on function public.create_purchase(text, text, jsonb) from public, anon;
revoke all on function public.approve_purchase(text) from public, anon;
revoke all on function public.receive_purchase_item(text, bigint, numeric, text) from public, anon;
revoke all on function public.return_sale(bigint) from public, anon;
grant execute on function public.record_sale(jsonb, text, numeric, text, text) to authenticated;
grant execute on function public.update_order_status(bigint, text) to authenticated;
grant execute on function public.adjust_inventory(bigint, numeric, text, text, text) to authenticated;
grant execute on function public.transfer_inventory(bigint, numeric, text, text) to authenticated;
grant execute on function public.create_purchase(text, text, jsonb) to authenticated;
grant execute on function public.approve_purchase(text) to authenticated;
grant execute on function public.receive_purchase_item(text, bigint, numeric, text) to authenticated;
grant execute on function public.return_sale(bigint) to authenticated;

commit;
