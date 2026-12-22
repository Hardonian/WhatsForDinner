import { z } from 'zod';
export type Plan = 'free' | 'premium' | 'partner';
export type Role = 'owner' | 'adult' | 'teen' | 'child';
export type RecipeSource = 'curated' | 'partner' | 'user';
export interface RequestContext {
    user?: {
        id: string;
        email: string;
        plan: Plan;
        role?: 'admin' | 'user';
    };
    flags?: Record<string, boolean>;
}
export interface PaginationParams {
    page?: number;
    limit?: number;
}
export interface PaginatedResponse<T> {
    data: T[];
    pagination: {
        page: number;
        limit: number;
        total: number;
        totalPages: number;
    };
}
export declare const paginationSchema: z.ZodObject<{
    page: z.ZodDefault<z.ZodCoercedNumber<unknown>>;
    limit: z.ZodDefault<z.ZodCoercedNumber<unknown>>;
}, z.core.$strip>;
export declare const dateRangeSchema: z.ZodObject<{
    from: z.ZodOptional<z.ZodCoercedDate<unknown>>;
    to: z.ZodOptional<z.ZodCoercedDate<unknown>>;
}, z.core.$strip>;
//# sourceMappingURL=types.d.ts.map