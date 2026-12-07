import { describe, it, expect } from '@jest/globals';
import { z } from 'zod';
import { RecipeSchema, updateUserSchema, searchSchema, validateRequest, validateQuery } from '../validation';

describe('Zod 4 validation contracts', () => {
  it('applies recipe output defaults without weakening ingredient validation', () => {
    expect(RecipeSchema.parse({ title: 'Simple Dish', ingredients: ['rice'] })).toMatchObject({ difficulty: 'easy', tags: [] });
    expect(RecipeSchema.safeParse({ title: 'Simple Dish', ingredients: [] }).success).toBe(false);
  });
  it('preserves arbitrary string-keyed metadata', () => {
    expect(updateUserSchema.parse({ preferences: { portions: 2 } })).toEqual({ preferences: { portions: 2 } });
    expect(searchSchema.parse({ query: 'rice', filters: { vegan: true } })).toEqual({ query: 'rice', filters: { vegan: true } });
  });
  it('returns structured validation failures for body and query', async () => {
    const body = await validateRequest(new Request('https://example.test', { method: 'POST', body: JSON.stringify({ count: 'bad' }) }), z.object({ count: z.number() }));
    expect(body.error?.status).toBe(400);
    expect((await body.error?.json()).details[0].path).toBe('count');
    const query = validateQuery(new Request('https://example.test?count=no'), z.object({ count: z.coerce.number() }));
    expect(query.error?.status).toBe(400);
    expect((await query.error?.json()).details[0].path).toBe('count');
  });
});
