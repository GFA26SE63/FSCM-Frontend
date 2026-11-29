import { http, del, get, post, put } from '@/shared/api/http';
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
    const result = await get<ProductPage>('/products', {
      page,
      pageSize: 100,
    });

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
  return get<ProductPage>('/products', {
    page: params.page,
    pageSize: params.pageSize,
    ...(params.search ? { search: params.search } : {}),
    ...(params.status ? { status: params.status } : {}),
    ...(params.categoryId ? { categoryId: params.categoryId } : {}),
  });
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

  categories: () =>
    get<CategoryOption[]>('/categories', {
      includeInactive: true,
    }),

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
