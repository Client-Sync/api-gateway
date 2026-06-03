import { AppDataSource } from '../../../config/data-source.js';
import { Invoice } from '../entities/invoice.entity.js';
import { Organization } from '../../organization/entities/organization.entity.js';
import { Project } from '../entities/project.entity.js';
import { AppError } from '../../../common/exceptions/app-error.js';
import { Logger } from '../../../common/logger/logger.js';
import { CurrencyService } from '../../../common/services/currency.service.js';

interface InvoicePdfData {
  invoiceNumber: string;
  status: string;
  amount: number;
  currency: string;
  dueDate: string | null;
  paidAt: string | null;
  clientNotes: string | null;
  lineItems: Array<{ description: string; quantity: number; price: number; total: number }>;
  organization: { name: string; slug: string };
  project: { name: string };
  createdAt: string;
  subtotal: number;
  tax: number;
  total: number;
}

/**
 * Generates invoice PDFs as HTML strings that can be rendered by
 * a headless browser (Puppeteer) or returned as printable HTML.
 *
 * For production, pipe the HTML through Puppeteer's page.pdf() or
 * a service like Gotenberg / wkhtmltopdf.
 */
export class InvoicePdfService {
  private invoiceRepo = AppDataSource.getRepository(Invoice);
  private orgRepo = AppDataSource.getRepository(Organization);
  private projectRepo = AppDataSource.getRepository(Project);

  async generatePdfData(invoiceId: string, organizationId: string): Promise<InvoicePdfData> {
    const invoice = await this.invoiceRepo.findOne({
      where: { id: invoiceId, organizationId },
    });
    if (!invoice) throw new AppError('Invoice not found', 404);

    const org = await this.orgRepo.findOne({ where: { id: organizationId } });
    const project = await this.projectRepo.findOne({ where: { id: invoice.projectId } });

    const lineItems = (invoice.lineItems || []).map((item) => ({
      description: item.description,
      quantity: item.quantity,
      price: item.price,
      total: item.quantity * item.price,
    }));

    const subtotal = lineItems.reduce((sum, item) => sum + item.total, 0);
    const tax = 0; // Extend with tax calculation logic
    const total = subtotal + tax;

    return {
      invoiceNumber: invoice.invoiceNumber,
      status: invoice.status,
      amount: Number(invoice.amount),
      currency: invoice.currency || 'USD',
      dueDate: invoice.dueDate?.toISOString() || null,
      paidAt: invoice.paidAt?.toISOString() || null,
      clientNotes: invoice.clientNotes || null,
      lineItems,
      organization: { name: org?.name || '', slug: (org as any)?.slug || '' },
      project: { name: project?.name || '' },
      createdAt: invoice.createdAt?.toISOString() || new Date().toISOString(),
      subtotal,
      tax,
      total,
    };
  }

  /**
   * Generate printable HTML for the invoice.
   */
  async generateHtml(invoiceId: string, organizationId: string): Promise<string> {
    const data = await this.generatePdfData(invoiceId, organizationId);

    const formatCurrency = (amount: number) =>
      CurrencyService.format(amount, data.currency);

    const formatDate = (iso: string | null) =>
      iso ? new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }) : '—';

    const lineItemRows = data.lineItems
      .map(
        (item) => `
      <tr>
        <td style="padding:10px 12px;border-bottom:1px solid #e5e7eb">${item.description}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;text-align:center">${item.quantity}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;text-align:right">${formatCurrency(item.price)}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;text-align:right;font-weight:600">${formatCurrency(item.total)}</td>
      </tr>`,
      )
      .join('');

    return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Invoice ${data.invoiceNumber}</title>
  <style>
    body { font-family: 'Helvetica Neue', Arial, sans-serif; margin: 0; padding: 40px; color: #1f2937; font-size: 14px; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 48px; }
    .brand { font-size: 24px; font-weight: 700; color: #6366f1; }
    .invoice-title { font-size: 32px; font-weight: 700; color: #111827; }
    .invoice-number { color: #6b7280; font-size: 14px; margin-top: 4px; }
    .meta-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 32px; margin-bottom: 40px; }
    .meta-block h4 { margin: 0 0 8px; font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; color: #9ca3af; }
    .meta-block p { margin: 2px 0; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 24px; }
    thead th { padding: 10px 12px; text-align: left; font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; color: #6b7280; border-bottom: 2px solid #e5e7eb; }
    .totals { margin-left: auto; width: 280px; }
    .totals tr td { padding: 6px 12px; }
    .totals .grand-total td { font-size: 18px; font-weight: 700; border-top: 2px solid #111827; padding-top: 12px; }
    .badge { display: inline-block; padding: 4px 12px; border-radius: 20px; font-size: 12px; font-weight: 600; }
    .badge-paid { background: #d1fae5; color: #065f46; }
    .badge-draft { background: #f3f4f6; color: #374151; }
    .badge-sent { background: #dbeafe; color: #1e40af; }
    .notes { margin-top: 40px; padding: 16px; background: #f9fafb; border-radius: 8px; }
    .footer { margin-top: 60px; text-align: center; color: #9ca3af; font-size: 12px; }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">${data.organization.name}</div>
    </div>
    <div style="text-align:right">
      <div class="invoice-title">Invoice</div>
      <div class="invoice-number">#${data.invoiceNumber}</div>
      <span class="badge badge-${data.status.toLowerCase()}">${data.status}</span>
    </div>
  </div>

  <div class="meta-grid">
    <div class="meta-block">
      <h4>Project</h4>
      <p><strong>${data.project.name}</strong></p>
    </div>
    <div class="meta-block" style="text-align:right">
      <h4>Details</h4>
      <p>Date: ${formatDate(data.createdAt)}</p>
      <p>Due: ${formatDate(data.dueDate)}</p>
      ${data.paidAt ? `<p>Paid: ${formatDate(data.paidAt)}</p>` : ''}
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th>Description</th>
        <th style="text-align:center">Qty</th>
        <th style="text-align:right">Rate</th>
        <th style="text-align:right">Amount</th>
      </tr>
    </thead>
    <tbody>
      ${lineItemRows}
    </tbody>
  </table>

  <table class="totals">
    <tr><td>Subtotal</td><td style="text-align:right">${formatCurrency(data.subtotal)}</td></tr>
    <tr><td>Tax</td><td style="text-align:right">${formatCurrency(data.tax)}</td></tr>
    <tr class="grand-total"><td>Total</td><td style="text-align:right">${formatCurrency(data.total)}</td></tr>
  </table>

  ${data.clientNotes ? `<div class="notes"><strong>Notes:</strong><br>${data.clientNotes}</div>` : ''}

  <div class="footer">
    Generated by ${data.organization.name} via ClientSync
  </div>
</body>
</html>`;
  }
}
