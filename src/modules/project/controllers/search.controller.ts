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
      const organizationId = req.organizationId!;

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

      const [projects, tasks, comments] = await Promise.all([
        projectRepo.find({
          where: [
            { organizationId, name: ILike(`%${q}%`) },
            { organizationId, description: ILike(`%${q}%`) },
          ],
          take: 5,
        }),
        taskRepo.find({
          where: [
            { organizationId, name: ILike(`%${q}%`) },
            { organizationId, description: ILike(`%${q}%`) },
          ],
          relations: ['project'],
          take: 5,
        }),
        commentRepo.find({
          where: { organizationId, content: ILike(`%${q}%`) },
          relations: ['project', 'user'],
          take: 5,
        }),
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
}
