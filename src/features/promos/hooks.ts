import { useQuery } from '@tanstack/react-query';
import { useApiMutation } from '@/shared/hooks';
import { promoApi } from './api';
import { fetchPromosPage, type PromosPageQuery } from './promosGraphql';
import { useAuth } from '@/shared/auth/AuthContext';
import type { PromoDetail } from './types';

/** Server-side cursor-paginated promotions via GraphQL entities.promotions. */
export const usePromosPage = (q: PromosPageQuery) =>
  useQuery({
    queryKey: ['promos', 'page', q],
    queryFn: () => fetchPromosPage(q),
    placeholderData: (prev) => prev,
    retry: false,
    staleTime: 15_000,
  });
export const usePromos = () => useQuery({ queryKey: ['promos', 'list'], queryFn: promoApi.list });
export const usePromo = (id: string) => useQuery({ queryKey: ['promos', 'detail', id], queryFn: () => promoApi.get(id) });
export const usePromoLookups = (requested: readonly ('products' | 'categories' | 'retailers')[] = ['products', 'categories', 'retailers']) => ({
  products: useQuery({ queryKey: ['promos', 'products'], queryFn: promoApi.products, enabled: requested.includes('products'), staleTime: 60000 }),
  categories: useQuery({ queryKey: ['promos', 'categories'], queryFn: promoApi.categories, enabled: requested.includes('categories'), staleTime: 60000 }),
  retailers: useQuery({ queryKey: ['promos', 'retailers'], queryFn: promoApi.retailers, enabled: requested.includes('retailers'), staleTime: 60000 }),
});
export const usePromoTargets = (promotion: PromoDetail | undefined) => {
  const { user } = useAuth();
  const scope = [user?.id, user?.role, promotion?.id];
  const enabled = !!promotion && !!user;
  return {
    products: useQuery({ queryKey: ['promos', 'applied-products', ...scope, promotion?.productIds, promotion?.productRules],
      queryFn: async () => [...new Map((await promoApi.appliedProducts(promotion!)).map(product => [product.id, product])).values()], enabled }),
    retailers: useQuery({ queryKey: ['promos', 'applied-retailers', ...scope, promotion?.retailerIds],
      queryFn: () => promoApi.appliedRetailers(promotion!.retailerIds), enabled }),
    categories: useQuery({ queryKey: ['promos', 'applied-categories', ...scope, promotion?.categoryIds],
      queryFn: async () => (await promoApi.categories()).filter(c => promotion!.categoryIds.includes(c.id)),
      enabled: enabled && !!promotion.categoryIds.length }),
  };
};
export const useCreatePromo = (draft?: PromoDetail) => useApiMutation(draft ? (input: Parameters<typeof promoApi.create>[0]) => promoApi.updateDraft(draft, input) : promoApi.create, { success: (p) => p.isActive ? `Đã lưu và kích hoạt ${p.name}.` : `Đã lưu nháp ${p.name}. Kích hoạt khi sẵn sàng áp dụng.` });
export const usePausePromo = () => useApiMutation(promoApi.pause, { success: (p) => `Đã tạm dừng ${p.name}. Đơn mới tính giá không còn khuyến mãi này.` });
export const useActivatePromo = () => useApiMutation(promoApi.activate, { success: (p) => `Đã kích hoạt lại ${p.name}.` });
export const usePromoUsage = (code: string | undefined, filters: Parameters<typeof promoApi.usage>[1]) =>
  useQuery({
    queryKey: ['promos', 'usage', code, filters],
    queryFn: () => promoApi.usage(code!, filters),
    enabled: !!code,
  });
