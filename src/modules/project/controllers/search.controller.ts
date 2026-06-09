import { Request, Response, NextFunction } from 'express';
import { BaseController } from '../../../common/base/base.controller.js';
import { AppDataSource } from '../../../config/data-source.js';
import { Project } from '../entities/project.entity.js';
import { Task } from '../entities/task.entity.js';
import { Comment } from '../entities/comment.entity.js';
import { ILike } from 'typeorm';

export class SearchController extends BaseController {
  search = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { q } = req.query;
      const organizationId = req.organizationId as string;
      const userId = req.user!.id;
      const isOwner =
        req.membership?.roles?.some((r) => r === 'Owner' || r === 'Admin') ??
        false;

      if (!q || typeof q !== 'string') {
        return this.sendResponse(
          res,
          { projects: [], tasks: [], comments: [] },
          'Empty search query',
        );
      }

      const projectRepo = AppDataSource.getRepository(Project);
      const taskRepo = AppDataSource.getRepository(Task);
      const commentRepo = AppDataSource.getRepository(Comment);

      const projectQuery = projectRepo
        .createQueryBuilder('project')
        .where('project.organizationId = :organizationId', { organizationId })
        .andWhere('(project.name ILIKE :q OR project.description ILIKE :q)', {
          q: `%${q}%`,
        });

      if (!isOwner) {
        projectQuery.andWhere(
          '(project.isPrivate = false OR project.id IN (SELECT pm.project_id FROM project_members pm WHERE pm.user_id = :userId))',
          { userId },
        );
      }
      projectQuery.take(5);

      const taskQuery = taskRepo
        .createQueryBuilder('task')
        .leftJoinAndSelect('task.project', 'project')
        .where('task.organizationId = :organizationId', { organizationId })
        .andWhere('(task.name ILIKE :q OR task.description ILIKE :q)', {
          q: `%${q}%`,
        });

      if (!isOwner) {
        taskQuery.andWhere(
          '(project.isPrivate = false OR project.id IN (SELECT pm.project_id FROM project_members pm WHERE pm.user_id = :userId))',
          { userId },
        );
      }
      taskQuery.take(5);

      const commentQuery = commentRepo
        .createQueryBuilder('comment')
        .leftJoinAndSelect('comment.project', 'project')
        .leftJoinAndSelect('comment.user', 'user')
        .where('comment.organizationId = :organizationId', { organizationId })
        .andWhere('comment.content ILIKE :q', { q: `%${q}%` });

      if (!isOwner) {
        commentQuery.andWhere(
          '(project.isPrivate = false OR project.id IN (SELECT pm.project_id FROM project_members pm WHERE pm.user_id = :userId))',
          { userId },
        );
      }
      commentQuery.take(5);

      const [projects, tasks, comments] = await Promise.all([
        projectQuery.getMany(),
        taskQuery.getMany(),
        commentQuery.getMany(),
      ]);

      return this.sendResponse(
        res,
        { projects, tasks, comments },
        'Search results retrieved',
      );
    } catch (err) {
      return next(err);
    }
  };

  globalSearch = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { q, types, limit } = req.query;
      const organizationId = req.organizationId as string;
      const { GlobalSearchService } =
        await import('../services/global-search.service.js');
      const searchService = new GlobalSearchService();

      const typeArray =
        typeof types === 'string' ? types.split(',') : undefined;
      const limitVal = limit ? parseInt(limit as string, 10) : undefined;

      const result = await searchService.search(
        organizationId,
        (q as string) || '',
        {
          types: typeArray,
          limit: limitVal,
        },
      );
      return this.sendResponse(res, result, 'Global search results retrieved');
    } catch (err) {
      return next(err);
    }
  };
}
