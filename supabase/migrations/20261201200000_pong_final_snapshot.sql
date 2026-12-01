-- A checkpoint captured before the deadline may arrive after it. Only settle
-- timeout results once the engine has simulated through the final millisecond.
-- Five-goal wins remain immediate. A lease claim must first resume the engine.
do $migration$
declare definition text; marker text;
begin
  definition:=pg_get_functiondef('public.pong_server_sync(uuid,uuid,jsonb)'::regprocedure);
  marker:='checked_at>=room.phase_ends_at';
  if position(marker in definition)=0 then raise exception 'unexpected pong_server_sync'; end if;
  execute replace(definition,marker,$condition$(checked_at>=room.phase_ends_at
    and p_state is not null
    and coalesce((p_state->>'tick')::timestamptz,'-infinity'::timestamptz)
      >=date_trunc('milliseconds',room.phase_ends_at))$condition$);
end
$migration$;
