/** Đọc searchParams (Next 16: giá trị có thể là mảng). */
export type SearchParams = Record<string, string | string[] | undefined>;
export const first = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v) || undefined;
