import { AppDataSource } from '../../../config/data-source.js';
import { BaseService } from '../../../common/base/base.service.js';
import { ProjectTemplate } from '../entities/project-template.entity.js';
import { Project } from '../entities/project.entity.js';
import { Task } from '../entities/task.entity.js';
import { ChecklistItem } from '../entities/checklist-item.entity.js';
import {
  ProjectMember,
  ProjectRole,
} from '../entities/project-member.entity.js';
import { AppError } from '../../../common/exceptions/app-error.js';
import { In } from 'typeorm';

export class ProjectTemplateService extends BaseService {
  private repo = AppDataSource.getRepository(ProjectTemplate);
  private projectRepo = AppDataSource.getRepository(Project);
  private taskRepo = AppDataSource.getRepository(Task);
  private checklistRepo = AppDataSource.getRepository(ChecklistItem);
  private memberRepo = AppDataSource.getRepository(ProjectMember);

  async list(organizationId: string) {
    return this.safeExecute(async () => {
      return this.repo.find({
        where: { organizationId },
        order: { createdAt: 'DESC' },
      });
    }, 'ProjectTemplateService.list');
  }

  async getById(id: string, organizationId: string) {
    return this.safeExecute(async () => {
      const template = await this.repo.findOne({
        where: { id, organizationId },
      });
      if (!template) throw new AppError('Template not found', 404);
      return template;
    }, 'ProjectTemplateService.getById');
  }

  async create(
    organizationId: string,
    data: { name: string; description?: string; structureData: any },
  ) {
    return this.safeExecute(async () => {
      const template = this.repo.create({
        name: data.name,
        description: data.description,
        organizationId,
        structureData: data.structureData,
      });
      return this.repo.save(template);
    }, 'ProjectTemplateService.create');
  }

  async createFromProject(
    projectId: string,
    organizationId: string,
    name: string,
    description?: string,
  ) {
    return this.safeExecute(async () => {
      const project = await this.projectRepo.findOne({
        where: { id: projectId, organizationId },
      });
      if (!project) throw new AppError('Project not found', 404);

      // Fetch all tasks
      const tasks = await this.taskRepo.find({
        where: { projectId, organizationId },
      });

      const templateTasks = [];

      for (const task of tasks) {
        // Fetch checklist items for each task
        const checklists = await this.checklistRepo.find({
          where: { taskId: task.id, organizationId },
          order: { sortOrder: 'ASC' },
        });

        templateTasks.push({
          name: task.name,
          description: task.description,
          status: task.status,
          priority: task.priority,
          taskType: task.taskType,
          storyPoints: task.storyPoints,
          checklistItems: checklists.map((c) => c.content),
        });
      }

      const template = this.repo.create({
        name,
        description,
        organizationId,
        structureData: {
          tasks: templateTasks,
          category: project.category || undefined,
        },
      });

      return this.repo.save(template);
    }, 'ProjectTemplateService.createFromProject');
  }

  async deploy(
    organizationId: string,
    templateId: string,
    projectData: {
      name: string;
      projectKey: string;
      isPrivate?: boolean;
      category?: string;
    },
    createdBy: string,
  ) {
    return this.safeExecute(async () => {
      const template = await this.repo.findOne({
        where: { id: templateId, organizationId },
      });
      if (!template) throw new AppError('Template not found', 404);

      // 1. Create the new project
      const project = this.projectRepo.create({
        name: projectData.name,
        projectKey: projectData.projectKey,
        isPrivate: projectData.isPrivate ?? false,
        category: projectData.category ?? template.structureData.category,
        organizationId,
        createdBy,
        status: 'PLANNED' as any,
      });

      const savedProject = await this.projectRepo.save(project);

      // 2. Add creator as Project Admin
      const projectAdmin = this.memberRepo.create({
        projectId: savedProject.id,
        organizationId,
        userId: createdBy,
        role: ProjectRole.PROJECT_ADMIN,
      });
      await this.memberRepo.save(projectAdmin);

      // 3. Replicate tasks & checklists
      const tasksToDeploy = template.structureData.tasks || [];
      let sortOrder = 0;

      for (const t of tasksToDeploy) {
        const task = this.taskRepo.create({
          name: t.name,
          description: t.description,
          status: t.status as any,
          priority: t.priority as any,
          taskType: t.taskType as any,
          storyPoints: t.storyPoints,
          projectId: savedProject.id,
          organizationId,
          createdBy,
          sortOrder: sortOrder++,
        });

        const savedTask = await this.taskRepo.save(task);

        // Checklist items
        const items = t.checklistItems || [];
        let itemOrder = 0;
        for (const item of items) {
          const checklist = this.checklistRepo.create({
            taskId: savedTask.id,
            content: item,
            isCompleted: false,
            sortOrder: itemOrder++,
            organizationId,
          });
          await this.checklistRepo.save(checklist);
        }
      }

      return savedProject;
    }, 'ProjectTemplateService.deploy');
  }

  async delete(id: string, organizationId: string) {
    return this.safeExecute(async () => {
      const template = await this.repo.findOne({
        where: { id, organizationId },
      });
      if (!template) throw new AppError('Template not found', 404);
      await this.repo.remove(template);
      return { success: true };
    }, 'ProjectTemplateService.delete');
  }
}
