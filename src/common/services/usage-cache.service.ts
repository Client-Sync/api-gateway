import { redis } from '../../config/redis.js';
import { AppDataSource } from '../../config/data-source.js';
import { ProjectFile } from '../../modules/project/entities/project-file.entity.js';
import { OrganizationMember } from '../../modules/organization/entities/organization-member.entity.js';
import { Project } from '../../modules/project/entities/project.entity.js';
import { Logger } from '../logger/logger.js';

const CACHE_TTL_SECONDS = 300;

export class UsageCacheService {
  private static keyPrefix = 'usage';

  static async getStorageBytes(organizationId: string): Promise<number> {
    const cacheKey = `${this.keyPrefix}:storage:${organizationId}`;

    try {
      const cached = await redis.get(cacheKey);
      if (cached !== null) {
        return parseInt(cached, 10);
      }
    } catch (err) {
      Logger.warn(
        `[UsageCache] Redis read failed for ${cacheKey}, falling back to DB`,
      );
    }

    const totalBytes = await this.queryStorageFromDb(organizationId);
    await this.setCache(cacheKey, totalBytes);
    return totalBytes;
  }

  static async invalidateStorage(organizationId: string): Promise<void> {
    const cacheKey = `${this.keyPrefix}:storage:${organizationId}`;
    try {
      await redis.del(cacheKey);
    } catch (err) {
      Logger.warn(`[UsageCache] Failed to invalidate ${cacheKey}`);
    }
  }

  static async getMemberCount(organizationId: string): Promise<number> {
    const cacheKey = `${this.keyPrefix}:members:${organizationId}`;

    try {
      const cached = await redis.get(cacheKey);
      if (cached !== null) {
        return parseInt(cached, 10);
      }
    } catch (err) {
      Logger.warn(
        `[UsageCache] Redis read failed for ${cacheKey}, falling back to DB`,
      );
    }

    const count = await AppDataSource.getRepository(OrganizationMember).count({
      where: { organizationId },
    });
    await this.setCache(cacheKey, count);
    return count;
  }

  static async invalidateMembers(organizationId: string): Promise<void> {
    const cacheKey = `${this.keyPrefix}:members:${organizationId}`;
    try {
      await redis.del(cacheKey);
    } catch (err) {
      Logger.warn(`[UsageCache] Failed to invalidate ${cacheKey}`);
    }
  }

  static async getActiveProjectCount(organizationId: string): Promise<number> {
    const cacheKey = `${this.keyPrefix}:projects:${organizationId}`;

    try {
      const cached = await redis.get(cacheKey);
      if (cached !== null) {
        return parseInt(cached, 10);
      }
    } catch (err) {
      Logger.warn(
        `[UsageCache] Redis read failed for ${cacheKey}, falling back to DB`,
      );
    }

    const count = await AppDataSource.getRepository(Project).count({
      where: { organizationId, isArchived: false },
    });
    await this.setCache(cacheKey, count);
    return count;
  }

  static async invalidateProjects(organizationId: string): Promise<void> {
    const cacheKey = `${this.keyPrefix}:projects:${organizationId}`;
    try {
      await redis.del(cacheKey);
    } catch (err) {
      Logger.warn(`[UsageCache] Failed to invalidate ${cacheKey}`);
    }
  }

  static async invalidateAll(organizationId: string): Promise<void> {
    await Promise.all([
      this.invalidateStorage(organizationId),
      this.invalidateMembers(organizationId),
      this.invalidateProjects(organizationId),
    ]);
  }

  private static async queryStorageFromDb(
    organizationId: string,
  ): Promise<number> {
    const fileRepo = AppDataSource.getRepository(ProjectFile);
    const result = await fileRepo
      .createQueryBuilder('file')
      .select('SUM(file.size)', 'totalBytes')
      .where('file.organizationId = :organizationId', { organizationId })
      .getRawOne();
    return parseInt(result?.totalBytes || '0', 10);
  }

  private static async setCache(key: string, value: number): Promise<void> {
    try {
      await redis.set(key, value.toString(), 'EX', CACHE_TTL_SECONDS);
    } catch (err) {
      Logger.warn(`[UsageCache] Failed to set ${key}`);
    }
  }
}
