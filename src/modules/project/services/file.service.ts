import { BaseService } from '../../../common/base/base.service.js';
import { AppDataSource } from '../../../config/data-source.js';
import { ProjectFile } from '../entities/project-file.entity.js';
import { ActivityService } from '../../activity/services/activity.service.js';
import { Project } from '../entities/project.entity.js';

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
      relations: ['uploader'],
      order: { createdAt: 'DESC' },
    });
  }

  async listPublicByProject(projectId: string, slug: string) {
    const projectRepo = AppDataSource.getRepository(Project);
    const project = await projectRepo.findOne({
      where: { id: projectId, organization: { slug } },
      relations: ['organization'],
    });
    if (!project) return [];
    return this.repo.find({
      where: { projectId, organizationId: project.organizationId },
      select: ['id', 'name', 'url', 'mimeType', 'size', 'createdAt'],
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
      const file = this.repo.create(data);
      const saved = await this.repo.save(file);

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
    }, 'FileService.deleteFile');
  }
}
