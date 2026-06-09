import { z } from 'zod';

export const createInvoiceSchema = z.object({
  taskIds: z.array(z.string().uuid()).optional(),
  customLineItems: z
    .array(
      z.object({
        description: z.string().min(1),
        quantity: z.number().positive(),
        price: z.number().nonnegative(),
      }),
    )
    .optional(),
  dueDate: z.preprocess(
    (val) =>
      val === '' || val === null || val === undefined ? undefined : val,
    z.coerce.date().optional(),
  ),
  clientNotes: z.string().optional(),
});
