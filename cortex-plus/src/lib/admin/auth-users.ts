import "server-only";
import type { SupabaseClient, User } from "@supabase/supabase-js";

/** Kimlik listesinin sayfa boyu (Supabase en çok 1000) ve üst sınırı (20 sayfa = 20.000 hesap). */
export const AUTH_USERS_PAGE = 1000;
export const AUTH_USERS_MAX_PAGES = 20;

/**
 * Bütün kimlikleri sayfalayarak okur (G2, 17 Aralık 2026). Yönetimdeki e-posta araması yalnız ilk 1000 hesabı
 * görüyordu; 1000'i geçen öğrenci aranınca bulunamıyordu. Okuma düşerse o ana kadar okunanlar döner.
 */
export async function listAllAuthUsers(service: SupabaseClient, maxPages = AUTH_USERS_MAX_PAGES): Promise<User[]> {
  const users: User[] = [];
  for (let page = 1; page <= maxPages; page += 1) {
    const { data, error } = await service.auth.admin.listUsers({ page, perPage: AUTH_USERS_PAGE });
    if (error || !data) break;
    users.push(...data.users);
    if (data.users.length < AUTH_USERS_PAGE) break;
  }
  return users;
}
