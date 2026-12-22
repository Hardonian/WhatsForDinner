/**
 * Partner hooks and integration contracts
 */
import { z } from 'zod';
export declare const PartnerWebhookSchema: z.ZodObject<{
    partner: z.ZodEnum<{
        meta: "meta";
        tiktok: "tiktok";
        stripe: "stripe";
    }>;
    event: z.ZodString;
    timestamp: z.ZodString;
    data: z.ZodRecord<z.ZodAny, z.core.SomeType>;
}, z.core.$strip>;
export type PartnerWebhook = z.infer<typeof PartnerWebhookSchema>;
export declare function validatePartnerWebhook(payload: unknown): Promise<PartnerWebhook>;
export interface PartnerIntegration {
    name: string;
    webhookUrl: string;
    events: string[];
    auth: 'bearer' | 'basic' | 'custom';
}
export declare const partnerIntegrations: PartnerIntegration[];
//# sourceMappingURL=integrations.d.ts.map