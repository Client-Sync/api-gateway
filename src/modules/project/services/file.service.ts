import { BaseService } from '../../../common/base/base.service.js';
import { AppDataSource } from '../../../config/data-source.js';
import { ProjectFile } from '../entities/project-file.entity.js';
import { ActivityService } from '../../activity/services/activity.service.js';
import { Project } from '../entities/project.entity.js';
import { AppError } from '../../../common/exceptions/app-error.js';
import { UsageCacheService } from '../../../common/services/usage-cache.service.js';

export class FileService extends BaseService {
  private repo = AppDataSource.getRepository(ProjectFile);
  private activityService = new ActivityService();

  async listByProject(
    projectId: string,
    organizationId: string,
    taskId?: string,
  ) {
    const where: any = { projectId, organizationId };
    if (taskId) {
      where.taskId = taskId;
    }
    return this.repo.find({
      where,
      relations: {
        uploader: true,
      } as any,
      order: { createdAt: 'DESC' },
    });
  }

  async listPublicByProject(projectId: string, slug: string) {
    const projectRepo = AppDataSource.getRepository(Project);
    const project = await projectRepo.findOne({
      where: { id: projectId, organization: { slug } },
      relations: {
        organization: true,
      } as any,
    });
    if (!project) return [];
    return this.repo.find({
      where: { projectId, organizationId: project.organizationId },
      select: {
        id: true,
        name: true,
        url: true,
        mimeType: true,
        size: true,
        createdAt: true,
      },
      order: { createdAt: 'DESC' },
    });
  }

  async saveFile(data: {
    name: string;
    url: string;
    mimeType: string;
    size: number;
    projectId: string;
    organizationId: string;
    uploadedBy: string;
    taskId?: string;
  }) {
    return this.safeExecute(async () => {
      // Storage limit check
      const sub = await AppDataSource.getRepository('subscriptions').findOne({
        where: { organizationId: data.organizationId },
      });
      const planName =
        (sub as any)?.status === 'ACTIVE' || (sub as any)?.status === 'TRIALING'
          ? (sub as any).plan
          : 'FREE';

      const { Plan } =
        await import('../../organization/entities/plan.entity.js');
      const planRepo = AppDataSource.getRepository(Plan);
      const planDetails = await planRepo.findOne({ where: { name: planName } });

      const policy =
        (sub as any)?.storagePolicyOverride ||
        planDetails?.storagePolicy ||
        'BLOCK';
      const quotaMb = planDetails?.includedStorageMb ?? 1024;

      if (policy === 'BLOCK' && quotaMb < 512000) {
        const storageResult = await this.repo
          .createQueryBuilder('file')
          .select('SUM(file.size)', 'totalBytes')
          .where('file.organizationId = :organizationId', {
            organizationId: data.organizationId,
          })
          .getRawOne();
        const currentBytes = parseInt(storageResult?.totalBytes || '0', 10);
        const limitBytes = quotaMb * 1024 * 1024;

        if (currentBytes + data.size > limitBytes) {
          throw new AppError(
            `Storage limit reached for ${planName} plan (${quotaMb} MB max). Upload blocked.`,
            403,
          );
        }
      }

      const file = this.repo.create(data);
      const saved = await this.repo.save(file);

      // Fix #6: Invalidate storage cache after upload
      await UsageCacheService.invalidateStorage(data.organizationId);

      await this.activityService.log({
        organizationId: data.organizationId,
        userId: data.uploadedBy,
        action: 'FILE_UPLOADED',
        resourceType: 'PROJECT',
        resourceId: data.projectId,
        metadata: { fileName: data.name },
      });

      return saved;
    }, 'FileService.saveFile');
  }

  async deleteFile(id: string, organizationId: string) {
    return this.safeExecute(async () => {
      await this.repo.softDelete({ id, organizationId });
      // Fix #6: Invalidate storage cache after delete
      await UsageCacheService.invalidateStorage(organizationId);
    }, 'FileService.deleteFile');
  }
}
