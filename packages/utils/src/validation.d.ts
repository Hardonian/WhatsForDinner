import { z } from 'zod';
export declare const RecipeSchema: z.ZodObject<{
    title: z.ZodString;
    description: z.ZodOptional<z.ZodString>;
    ingredients: z.ZodArray<z.ZodString>;
    instructions: z.ZodArray<z.ZodString>;
    prepTime: z.ZodNumber;
    cookTime: z.ZodNumber;
    servings: z.ZodNumber;
    difficulty: z.ZodDefault<z.ZodEnum<{
        easy: "easy";
        medium: "medium";
        hard: "hard";
    }>>;
    tags: z.ZodDefault<z.ZodArray<z.ZodString>>;
    imageUrl: z.ZodOptional<z.ZodString>;
    nutrition: z.ZodOptional<z.ZodObject<{
        calories: z.ZodOptional<z.ZodNumber>;
        protein: z.ZodOptional<z.ZodNumber>;
        carbs: z.ZodOptional<z.ZodNumber>;
        fat: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strip>>;
}, z.core.$strip>;
export declare const PantryItemSchema: z.ZodObject<{
    id: z.ZodString;
    ingredient: z.ZodString;
    quantity: z.ZodNumber;
    unit: z.ZodOptional<z.ZodString>;
    category: z.ZodOptional<z.ZodString>;
    expiryDate: z.ZodOptional<z.ZodDate>;
    addedAt: z.ZodDefault<z.ZodDate>;
}, z.core.$strip>;
export declare const UserPreferencesSchema: z.ZodObject<{
    dietaryRestrictions: z.ZodDefault<z.ZodArray<z.ZodString>>;
    allergies: z.ZodDefault<z.ZodArray<z.ZodString>>;
    cuisinePreferences: z.ZodDefault<z.ZodArray<z.ZodString>>;
    spiceLevel: z.ZodDefault<z.ZodEnum<{
        medium: "medium";
        mild: "mild";
        hot: "hot";
    }>>;
    cookingSkill: z.ZodDefault<z.ZodEnum<{
        beginner: "beginner";
        intermediate: "intermediate";
        advanced: "advanced";
    }>>;
}, z.core.$strip>;
export type Recipe = z.infer<typeof RecipeSchema>;
export type PantryItem = z.infer<typeof PantryItemSchema>;
export type UserPreferences = z.infer<typeof UserPreferencesSchema>;
//# sourceMappingURL=validation.d.ts.map