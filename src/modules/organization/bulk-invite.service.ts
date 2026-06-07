import { BaseService } from '../../common/base/base.service.js';
import { AppError } from '../../common/exceptions/app-error.js';
import { AppDataSource } from '../../config/data-source.js';
import { InvitationService } from './services/invitation.service.js';
import { Role } from './entities/role.entity.js';

export interface CsvInviteRow {
  email: string;
  roleName: string;
}

export interface BulkInviteResult {
  success: Array<{ email: string; roleName: string }>;
  failed: Array<{ email: string; roleName: string; reason: string }>;
}

export class BulkInviteService extends BaseService {
  private invitationService = new InvitationService();

  parseCsvInvites = (csvContent: string): CsvInviteRow[] =>
    this.safeExecute(async () => {
      const lines = csvContent
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.length > 0);

      if (lines.length === 0) {
        throw new AppError('CSV content is empty', 400);
      }

      // Strip optional header row (first line containing "email" and "role")
      const firstLine = lines[0].toLowerCase();
      const startIndex =
        firstLine.includes('email') && firstLine.includes('role') ? 1 : 0;
      const dataLines = lines.slice(startIndex);

      if (dataLines.length === 0) {
        throw new AppError('CSV has no data rows after the header', 400);
      }

      const rows: CsvInviteRow[] = [];

      for (const line of dataLines) {
        const parts = line
          .split(',')
          .map((p) => p.trim().replace(/^"|"$/g, ''));
        if (parts.length < 2) {
          throw new AppError(
            `CSV row is malformed (expected "email,roleName"): "${line}"`,
            400,
          );
        }
        const [email, roleName] = parts;
        if (!email || !roleName) {
          throw new AppError(
            `CSV row is missing email or roleName: "${line}"`,
            400,
          );
        }
        // Basic email format check
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          throw new AppError(`Invalid email address in CSV: "${email}"`, 400);
        }
        rows.push({ email, roleName });
      }

      return rows;
    }, 'BulkInviteService.parseCsvInvites') as any;

  bulkInvite = (
    orgId: string,
    invitedById: string,
    rows: CsvInviteRow[],
  ): Promise<BulkInviteResult> =>
    this.safeExecute(async () => {
      if (!rows || rows.length === 0) {
        throw new AppError('No invite rows provided', 400);
      }

      const roleRepo = AppDataSource.getRepository(Role);
      const result: BulkInviteResult = { success: [], failed: [] };

      // Resolve all distinct role names up front to avoid per-row DB hits
      const distinctRoleNames = [...new Set(rows.map((r) => r.roleName))];
      const roles = await roleRepo
        .createQueryBuilder('r')
        .where('r.organizationId = :orgId', { orgId })
        .andWhere('r.name IN (:...names)', { names: distinctRoleNames })
        .getMany();

      const roleSet = new Set(roles.map((r) => r.name));

      for (const row of rows) {
        const { email, roleName } = row;

        if (!roleSet.has(roleName)) {
          result.failed.push({
            email,
            roleName,
            reason: `Role "${roleName}" does not exist in this organization`,
          });
          continue;
        }

        try {
          await this.invitationService.invite({
            email,
            organizationId: orgId,
            invitedBy: invitedById,
            role: roleName,
          });
          result.success.push({ email, roleName });
        } catch (err) {
          const reason =
            err instanceof Error
              ? err.message
              : 'Unknown error during invitation';
          result.failed.push({ email, roleName, reason });
        }
      }

      return result;
    }, 'BulkInviteService.bulkInvite') as unknown as Promise<BulkInviteResult>;
}
