-- The trigger maintains the private search key when an authenticated salon member renames a salon.
-- Run it as its trusted owner so the invoker need not have EXECUTE on the private helper.
alter function private.salons_set_search_name() security definer;
alter function private.salons_set_search_name() set search_path = '';
