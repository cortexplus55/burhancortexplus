-- Yalnız K062 eklerini kaldırır. Bildirimleri, izinleri ve cihaz kayıtlarını korur.
BEGIN;
DROP TRIGGER IF EXISTS guard_education_notice ON public.in_app_notifications;
DROP FUNCTION IF EXISTS public.guard_education_notice();
COMMIT;
