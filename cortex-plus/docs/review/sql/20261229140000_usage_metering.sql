-- K094 • yalnız aday. Tarihsel olayların bağı ve ölçüm kaynağı bilinmiyor.
alter table public.ai_usage_events add column if not exists metering jsonb;
