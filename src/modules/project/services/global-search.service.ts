import { AppDataSource } from '../../../config/data-source.js';
import { Logger } from '../../../common/logger/logger.js';

interface SearchResult {
  type: 'project' | 'task' | 'member' | 'file' | 'invoice';
  id: string;
  title: string;
  subtitle?: string;
  url: string;
  relevance: number;
}

export class GlobalSearchService {
  async search(
    organizationId: string,
    query: string,
    options?: { types?: string[]; limit?: number },
  ): Promise<SearchResult[]> {
    if (!query || query.trim().length < 2) return [];

    const limit = options?.limit || 20;
    const searchTerm = `%${query.trim().toLowerCase()}%`;
    const types = options?.types || [
      'project',
      'task',
      'member',
      'file',
      'invoice',
    ];

    const results: SearchResult[] = [];

    try {
      const promises: Promise<void>[] = [];

      if (types.includes('project')) {
        promises.push(
          this.searchProjects(organizationId, searchTerm, limit, results),
        );
      }
      if (types.includes('task')) {
        promises.push(
          this.searchTasks(organizationId, searchTerm, limit, results),
        );
      }
      if (types.includes('member')) {
        promises.push(
          this.searchMembers(organizationId, searchTerm, limit, results),
        );
      }
      if (types.includes('file')) {
        promises.push(
          this.searchFiles(organizationId, searchTerm, limit, results),
        );
      }
      if (types.includes('invoice')) {
        promises.push(
          this.searchInvoices(organizationId, searchTerm, limit, results),
        );
      }

      await Promise.allSettled(promises);

      // Sort by relevance and limit
      return results.sort((a, b) => b.relevance - a.relevance).slice(0, limit);
    } catch (err) {
      Logger.error('[GlobalSearch] Search failed', err);
      return [];
    }
  }

  private async searchProjects(
    orgId: string,
    term: string,
    limit: number,
    results: SearchResult[],
  ): Promise<void> {
    const rows = await AppDataSource.query(
      `SELECT id, name, description FROM projects
       WHERE organization_id = $1 AND deleted_at IS NULL
         AND (LOWER(name) LIKE $2 OR LOWER(description) LIKE $2)
       ORDER BY CASE WHEN LOWER(name) LIKE $2 THEN 0 ELSE 1 END, name
       LIMIT $3`,
      [orgId, term, limit],
    );
    for (const row of rows) {
      results.push({
        type: 'project',
        id: row.id,
        title: row.name,
        subtitle: row.description?.substring(0, 80),
        url: `/dashboard/projects/${row.id}`,
        relevance: row.name.toLowerCase().includes(term.replace(/%/g, ''))
          ? 100
          : 50,
      });
    }
  }

  private async searchTasks(
    orgId: string,
    term: string,
    limit: number,
    results: SearchResult[],
  ): Promise<void> {
    const rows = await AppDataSource.query(
      `SELECT t.id, t.name, t.status, t.project_id, p.name as project_name
       FROM tasks t JOIN projects p ON p.id = t.project_id
       WHERE t.organization_id = $1 AND t.deleted_at IS NULL
         AND (LOWER(t.name) LIKE $2 OR LOWER(t.description) LIKE $2)
       ORDER BY CASE WHEN LOWER(t.name) LIKE $2 THEN 0 ELSE 1 END, t.name
       LIMIT $3`,
      [orgId, term, limit],
    );
    for (const row of rows) {
      results.push({
        type: 'task',
        id: row.id,
        title: row.name,
        subtitle: `${row.project_name} · ${row.status}`,
        url: `/dashboard/projects/${row.project_id}?task=${row.id}`,
        relevance: row.name.toLowerCase().includes(term.replace(/%/g, ''))
          ? 90
          : 45,
      });
    }
  }

  private async searchMembers(
    orgId: string,
    term: string,
    limit: number,
    results: SearchResult[],
  ): Promise<void> {
    const rows = await AppDataSource.query(
      `SELECT u.id, u.name, u.email
       FROM users u JOIN organization_members om ON om.user_id = u.id
       WHERE om.organization_id = $1 AND om.deleted_at IS NULL
         AND (LOWER(u.name) LIKE $2 OR LOWER(u.email) LIKE $2)
       LIMIT $3`,
      [orgId, term, limit],
    );
    for (const row of rows) {
      results.push({
        type: 'member',
        id: row.id,
        title: row.name,
        subtitle: row.email,
        url: `/dashboard/members`,
        relevance: 60,
      });
    }
  }

  private async searchFiles(
    orgId: string,
    term: string,
    limit: number,
    results: SearchResult[],
  ): Promise<void> {
    const rows = await AppDataSource.query(
      `SELECT f.id, f.name, f.project_id, p.name as project_name
       FROM project_files f JOIN projects p ON p.id = f.project_id
       WHERE f.organization_id = $1
         AND LOWER(f.name) LIKE $2
       LIMIT $3`,
      [orgId, term, limit],
    );
    for (const row of rows) {
      results.push({
        type: 'file',
        id: row.id,
        title: row.name,
        subtitle: row.project_name,
        url: `/dashboard/projects/${row.project_id}?tab=files`,
        relevance: 40,
      });
    }
  }

  private async searchInvoices(
    orgId: string,
    term: string,
    limit: number,
    results: SearchResult[],
  ): Promise<void> {
    const rows = await AppDataSource.query(
      `SELECT i.id, i.invoice_number, i.amount, i.status, i.project_id, p.name as project_name
       FROM invoices i JOIN projects p ON p.id = i.project_id
       WHERE i.organization_id = $1
         AND (LOWER(i.invoice_number) LIKE $2)
       LIMIT $3`,
      [orgId, term, limit],
    );
    for (const row of rows) {
      results.push({
        type: 'invoice',
        id: row.id,
        title: `Invoice #${row.invoice_number}`,
        subtitle: `${row.project_name} · $${row.amount} · ${row.status}`,
        url: `/dashboard/projects/${row.project_id}?tab=invoices`,
        relevance: 30,
      });
    }
  }
}
