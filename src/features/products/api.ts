import { graphql } from '@/shared/api/graphql';
import { fetchCategoriesGraphql } from '@/features/categories/categoriesGraphql';
import { http, del, post, put } from '@/shared/api/http';
import { ApiError } from '@/shared/api/errors';

import type {
  CategoryOption,
  CreateProductInput,
  Product,
  ProductFields,
  ProductPage,
  ProductPrice,
} from './types';

import { fetchProductDetail } from './productsGraphql';

const path = (id: string) =>
  '/products/' + encodeURIComponent(id);

/** Fetch all products via sequential page loop. Used by consumers that need the complete collection (MLOR, SKU redirect). */
async function listAll(): Promise<Product[]> {
  const products: Product[] = [];

  for (let page = 1; ; page += 1) {
    const result = await listPage({ page, pageSize: 50 });

    products.push(...result.items);

    if (
      page >= result.totalPages ||
      result.items.length === 0
    ) {
      break;
    }
  }

  return products;
}

/** Fetch a single page of products. Used by the Products list screen for server-side pagination. */
async function listPage(params: {
  page: number;
  pageSize: number;
  search?: string;
  status?: string;
  categoryId?: string;
}): Promise<ProductPage> {
  const data = await graphql<{ entities: { productReads: ProductPage } }>(`
    query ProductReads($page: Int!, $pageSize: Int!, $search: String, $status: String, $categoryId: UUID) {
      entities { productReads(page: $page, pageSize: $pageSize, search: $search, status: $status, categoryId: $categoryId) {
        page pageSize totalCount totalPages
        items {
          id productCategoryId categoryCode categoryName replacesProductId sku name unit shelfLifeHours
          nearDateThresholdHours status currentUnitPrice imageUrl publishedAt inactivatedAt createdAt updatedAt
        }
      } }
    }
  `, params);
  return data.entities.productReads;
}

export const productApi = {
  listAll,
  listPage,

  get: fetchProductDetail,

  uploadImage: async ({ id, file }: { id: string; file: File }): Promise<Product> => {
    const body = new FormData();
    body.append('file', file);
    const response = await http.post<Product>(path(id) + '/image', body,
      { headers: { 'Content-Type': undefined }, timeout: 60_000 });
    return response.data;
  },

  categories: async (): Promise<CategoryOption[]> =>
    (await fetchCategoriesGraphql()).map(row => ({ ...row, parentCategoryId: row.parentCategoryId ?? null })),

  create: (input: CreateProductInput) =>
    post<Product>('/products', input),

  update: ({
    id,
    ...input
  }: ProductFields & { id: string }) =>
    put<Product>(path(id), input),

  remove: (id: string) =>
    del<void>(path(id)),

  publish: (id: string) =>
    post<Product>(path(id) + '/publish'),

  inactivate: (id: string) =>
    post<void>(path(id) + '/inactivate'),

  setPrice: async ({
    id,
    unitPrice,
  }: {
    id: string;
    unitPrice: number;
  }): Promise<ProductPrice> => {
    const current = await productApi.get(id);
    if (current.status !== 'Draft') {
      throw new ApiError(409, 'Giá đã khóa', 'Chỉ bản nháp được chỉnh giá. Hãy tạo bản mới từ sản phẩm đã đăng bán.');
    }
    return post<ProductPrice>(
      path(id) + '/prices',
      { unitPrice },
    );
  },

  replacement: ({ id, ...input }: Omit<CreateProductInput, 'productCategoryId'> & { id: string }) =>
    post<Product>(path(id) + '/replacement', input),

  clone: ({ id, ...input }: CreateProductInput & { id: string }) =>
    post<Product>(
      path(id) + '/clone',
      input,
    ),
};
