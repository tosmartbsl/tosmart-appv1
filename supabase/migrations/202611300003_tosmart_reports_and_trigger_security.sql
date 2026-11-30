begin;

create policy expenses_select_for_reports on public.expenses for select to authenticated
  using (public.can_access('finance', 'view') or public.can_access('reports', 'view'));

revoke all on function public.handle_new_auth_user() from public, anon, authenticated;

commit;
