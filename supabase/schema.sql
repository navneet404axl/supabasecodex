begin;

create table if not exists public.app_config (
  key text primary key,
  value text
);

insert into public.app_config (key, value)
values ('admin_key', 'floor-admin-2026')
on conflict (key) do nothing;

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  nickname text not null,
  coins numeric not null default 1000,
  created_at timestamptz default now()
);

create table if not exists public.markets (
  id uuid primary key default gen_random_uuid(),
  question text not null,
  b numeric not null default 100,
  q_yes numeric not null default 0,
  q_no numeric not null default 0,
  status text not null default 'open' check (status in ('open', 'closed', 'resolved')),
  outcome text check (outcome in ('yes', 'no')),
  is_live boolean not null default false,
  created_at timestamptz default now()
);

create table if not exists public.positions (
  user_id uuid references public.profiles (id),
  market_id uuid references public.markets (id),
  yes_shares numeric default 0,
  no_shares numeric default 0,
  primary key (user_id, market_id)
);

create table if not exists public.trades (
  id bigserial primary key,
  market_id uuid references public.markets (id),
  user_id uuid references public.profiles (id),
  side text check (side in ('yes', 'no')),
  coins_spent numeric,
  shares numeric,
  price_yes_after numeric,
  created_at timestamptz default now()
);

create index if not exists positions_market_id_idx on public.positions (market_id);

alter table public.app_config enable row level security;
alter table public.profiles enable row level security;
alter table public.markets enable row level security;
alter table public.positions enable row level security;
alter table public.trades enable row level security;

revoke all on table public.app_config, public.profiles, public.markets,
  public.positions, public.trades from public, anon, authenticated;
revoke all on sequence public.trades_id_seq from public, anon, authenticated;
grant select on table public.profiles, public.markets, public.positions, public.trades
  to anon, authenticated;

drop policy if exists floor_read_profiles on public.profiles;
create policy floor_read_profiles on public.profiles for select to anon, authenticated using (true);

drop policy if exists floor_read_markets on public.markets;
create policy floor_read_markets on public.markets for select to anon, authenticated using (true);

drop policy if exists floor_read_positions on public.positions;
create policy floor_read_positions on public.positions for select to anon, authenticated using (true);

drop policy if exists floor_read_trades on public.trades;
create policy floor_read_trades on public.trades for select to anon, authenticated using (true);

create or replace function public.set_nickname(p_nickname text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_nickname text := btrim(p_nickname);
begin
  if v_user_id is null then
    raise exception 'Sign in before setting a nickname.';
  end if;
  if v_nickname is null or char_length(v_nickname) not between 1 and 20 then
    raise exception 'Nickname must be between 1 and 20 characters.';
  end if;

  insert into public.profiles (id, nickname)
  values (v_user_id, v_nickname)
  on conflict (id) do update set nickname = excluded.nickname;
end;
$$;

create or replace function public.trade(p_market_id uuid, p_side text, p_coins numeric)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_market public.markets%rowtype;
  v_coins numeric;
  v_q_yes numeric;
  v_q_no numeric;
  v_other_minus_side numeric;
  v_scaled_spend numeric;
  v_other_term numeric;
  v_shift numeric;
  v_shares numeric;
  v_price_gap numeric;
  v_price_yes numeric;
begin
  if v_user_id is null then
    raise exception 'Sign in before trading.';
  end if;
  if p_side is null or p_side not in ('yes', 'no') then
    raise exception 'Trade side must be yes or no.';
  end if;
  if p_coins is null or p_coins not between 1 and 500 then
    raise exception 'Spend between 1 and 500 coins per trade.';
  end if;

  select * into v_market from public.markets where id = p_market_id for update;
  if not found then
    raise exception 'Market not found.';
  end if;
  if v_market.status <> 'open' then
    raise exception 'Market is not open for trading.';
  end if;
  if v_market.b <= 0 or v_market.b >= 'Infinity'::numeric then
    raise exception 'Market liquidity must be positive and finite.';
  end if;

  select coins into v_coins from public.profiles where id = v_user_id for update;
  if not found then
    raise exception 'Pick a nickname before trading.';
  end if;
  if v_coins < p_coins then
    raise exception 'Insufficient coins.';
  end if;

  v_q_yes := v_market.q_yes;
  v_q_no := v_market.q_no;
  v_other_minus_side := case when p_side = 'yes' then v_q_no - v_q_yes else v_q_yes - v_q_no end;
  v_scaled_spend := p_coins / v_market.b;

  -- With x = q_side/b, y = q_other/b and k = spend/b, the inverse LMSR term
  -- exp((C + spend)/b) - exp(y) equals exp(x + k) + exp(y + k) * (1 - exp(-k)).
  -- Factor out exp(x + k), then shift both remaining log terms by their shared max.
  v_other_term := v_other_minus_side / v_market.b + ln(1 - exp(-v_scaled_spend));
  v_shift := greatest(0, v_other_term);
  v_shares := p_coins + v_market.b * (
    v_shift + ln(exp(-v_shift) + exp(v_other_term - v_shift))
  );

  if p_side = 'yes' then
    v_q_yes := v_q_yes + v_shares;
  else
    v_q_no := v_q_no + v_shares;
  end if;

  v_price_gap := (v_q_no - v_q_yes) / v_market.b;
  if v_price_gap > 0 then
    v_price_yes := exp(-v_price_gap) / (1 + exp(-v_price_gap));
  else
    v_price_yes := 1 / (1 + exp(v_price_gap));
  end if;

  update public.markets set q_yes = v_q_yes, q_no = v_q_no where id = p_market_id;
  update public.profiles set coins = coins - p_coins where id = v_user_id
  returning coins into v_coins;

  insert into public.positions as pos (user_id, market_id, yes_shares, no_shares)
  values (
    v_user_id,
    p_market_id,
    case when p_side = 'yes' then v_shares else 0 end,
    case when p_side = 'no' then v_shares else 0 end
  )
  on conflict (user_id, market_id) do update
  set yes_shares = pos.yes_shares + excluded.yes_shares,
      no_shares = pos.no_shares + excluded.no_shares;

  insert into public.trades (market_id, user_id, side, coins_spent, shares, price_yes_after)
  values (p_market_id, v_user_id, p_side, p_coins, v_shares, v_price_yes);

  return json_build_object('shares', v_shares, 'price_yes', v_price_yes, 'coins_left', v_coins);
end;
$$;

create or replace function public.create_market(p_key text, p_question text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_market_id uuid;
begin
  -- Locking this row serializes host actions, including switches between live markets.
  perform 1 from public.app_config where key = 'admin_key' and value = p_key for update;
  if not found then
    raise exception 'Invalid admin key.';
  end if;
  if p_question is null or btrim(p_question) = '' then
    raise exception 'Enter a market question.';
  end if;

  insert into public.markets (question) values (btrim(p_question)) returning id into v_market_id;
  update public.markets set is_live = (id = v_market_id)
  where is_live is distinct from (id = v_market_id);
  return v_market_id;
end;
$$;

create or replace function public.set_live(p_key text, p_market_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform 1 from public.app_config where key = 'admin_key' and value = p_key for update;
  if not found then
    raise exception 'Invalid admin key.';
  end if;

  perform 1 from public.markets where id = p_market_id;
  if not found then
    raise exception 'Market not found.';
  end if;
  update public.markets set is_live = (id = p_market_id)
  where is_live is distinct from (id = p_market_id);
end;
$$;

create or replace function public.close_market(p_key text, p_market_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
begin
  perform 1 from public.app_config where key = 'admin_key' and value = p_key for update;
  if not found then
    raise exception 'Invalid admin key.';
  end if;

  select status into v_status from public.markets where id = p_market_id for update;
  if not found then
    raise exception 'Market not found.';
  end if;
  if v_status = 'resolved' then
    raise exception 'A resolved market cannot be closed.';
  end if;
  if v_status = 'open' then
    update public.markets set status = 'closed' where id = p_market_id;
  end if;
end;
$$;

create or replace function public.resolve_market(p_key text, p_market_id uuid, p_outcome text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
begin
  perform 1 from public.app_config where key = 'admin_key' and value = p_key for update;
  if not found then
    raise exception 'Invalid admin key.';
  end if;
  if p_outcome is null or p_outcome not in ('yes', 'no') then
    raise exception 'Outcome must be yes or no.';
  end if;

  select status into v_status from public.markets where id = p_market_id for update;
  if not found then
    raise exception 'Market not found.';
  end if;
  if v_status = 'resolved' then
    raise exception 'Market is already resolved.';
  end if;

  update public.markets set status = 'resolved', outcome = p_outcome where id = p_market_id;

  update public.profiles as pr
  set coins = pr.coins + case when p_outcome = 'yes' then pos.yes_shares else pos.no_shares end
  from public.positions as pos
  where pos.market_id = p_market_id and pos.user_id = pr.id
    and case when p_outcome = 'yes' then pos.yes_shares else pos.no_shares end > 0;
end;
$$;

revoke execute on function public.set_nickname(text), public.trade(uuid, text, numeric),
  public.create_market(text, text), public.set_live(text, uuid),
  public.close_market(text, uuid), public.resolve_market(text, uuid, text) from public;
grant execute on function public.set_nickname(text), public.trade(uuid, text, numeric),
  public.create_market(text, text), public.set_live(text, uuid),
  public.close_market(text, uuid), public.resolve_market(text, uuid, text) to anon, authenticated;

do $$
declare
  v_table text;
begin
  if not exists (select 1 from pg_catalog.pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;

  foreach v_table in array array['markets', 'trades', 'profiles'] loop
    if not exists (
      select 1 from pg_catalog.pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = v_table
    ) then
      execute format('alter publication supabase_realtime add table public.%I', v_table);
    end if;
  end loop;
end;
$$;

commit;

/* LMSR sanity check: spend 100 coins on YES from 50/50.
   Expect cost_delta = 100, shares about 148.988, and price_yes about 0.816.
with input as (
  select 100::numeric as b, 100::numeric as spend
), purchase as (
  select b, spend + b * ln(2 - exp(-spend / b)) as shares
  from input
)
select shares,
       shares + b * ln(1 + exp(-shares / b)) - b * ln(2::numeric) as cost_delta,
       1 / (1 + exp(-shares / b)) as price_yes
from purchase;
*/
