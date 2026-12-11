import { z } from "zod";

/**
 * What the browser may send to request a quote: identifiers and quantities.
 * Unknown keys (e.g. a "price" field) are stripped — prices always come from the server.
 */
export const cartQuoteInputSchema = z.object({
  lines: z
    .array(
      z.object({
        variantId: z.string().trim().min(1).max(100),
        quantity: z.number().int().min(1).max(99),
      }),
    )
    .max(100),
  region: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .nullable()
    .optional(),
  promotionCode: z.string().trim().max(40).nullable().optional(),
  shippingRateId: z.string().max(100).nullable().optional(),
});

export type CartQuoteInput = z.infer<typeof cartQuoteInputSchema>;
