import { Request, Response, NextFunction } from 'express';
import { BaseController } from '../../../common/base/base.controller.js';
import { CommentService } from '../services/comment.service.js';
import { getIO } from '../../../config/socket.js';
import { NotificationService } from '../../activity/services/notification.service.js';
import { NotificationType } from '../../activity/entities/notification.entity.js';
import { cryptoUtils } from '../../../common/utils/crypto.utils.js';
import { env } from '../../../config/env.js';

export class CommentController extends BaseController {
  constructor(
    private readonly service = new CommentService(),
    private readonly notificationService = new NotificationService(),
  ) {
    super();
  }

  list = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.listByProject(
        req.params.projectId as string,
        (req.organizationId as string),
      );
      return this.sendResponse(res, result, 'Comments retrieved successfully');
    } catch (err) {
      return next(err);
    }
  };

  listByTask = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.listByTask(
        req.params.taskId as string,
        (req.organizationId as string),
      );
      return this.sendResponse(res, result, 'Comments retrieved successfully');
    } catch (err) {
      return next(err);
    }
  };

  createOnTask = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.createComment({
        ...req.body,
        projectId: req.params.projectId as string,
        taskId: req.params.taskId as string,
        organizationId: (req.organizationId as string),
        userId: req.user!.id,
      });

      try {
        getIO()
          .to(`project:${req.params.projectId as string}`)
          .emit('new_comment', result);
      } catch (wsErr) {
        return next(wsErr);
      }

      return this.sendResponse(res, result, 'Comment added successfully', 201);
    } catch (err) {
      return next(err);
    }
  };

  listPublic = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.listPublicByProject(
        req.params.projectId as string,
        req.params.slug as string,
      );
      return this.sendResponse(res, result, 'Comments retrieved successfully');
    } catch (err) {
      return next(err);
    }
  };

  createPublic = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.createPublicComment(
        req.params.projectId as string,
        req.params.slug as string,
        req.body.content,
        req.body.clientName,
      );
      return this.sendResponse(res, result, 'Comment added successfully', 201);
    } catch (err) {
      return next(err);
    }
  };

  create = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.createComment({
        ...req.body,
        projectId: req.params.projectId as string,
        organizationId: (req.organizationId as string),
        userId: req.user!.id,
      });

      try {
        getIO()
          .to(`project:${req.params.projectId as string}`)
          .emit('new_comment', result);
      } catch (wsErr) {
        return next(wsErr);
      }

      return this.sendResponse(res, result, 'Comment added successfully', 201);
    } catch (err) {
      return next(err);
    }
  };

  update = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.updateComment(
        req.params.commentId as string,
        req.body.content,
        req.user!.id,
        (req.organizationId as string),
      );
      return this.sendResponse(res, result, 'Comment updated successfully');
    } catch (err) {
      return next(err);
    }
  };

  delete = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const type = (req.query.type as 'me' | 'everyone') || 'everyone';
      await this.service.deleteComment(
        req.params.commentId as string,
        req.user!.id,
        (req.organizationId as string),
        type,
      );
      return this.sendResponse(res, null, 'Comment deleted successfully');
    } catch (err) {
      return next(err);
    }
  };

  react = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.toggleReaction(
        req.params.commentId as string,
        req.body.emoji,
        req.user!.id,
        (req.organizationId as string),
      );
      return this.sendResponse(res, result, 'Reaction toggled');
    } catch (err) {
      return next(err);
    }
  };

  togglePin = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.togglePin(
        req.params.commentId as string,
        req.params.projectId as string,
        (req.organizationId as string),
      );
      return this.sendResponse(res, result, 'Comment pin status toggled');
    } catch (err) {
      return next(err);
    }
  };

  toggleDecision = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.toggleDecision(
        req.params.commentId as string,
        req.params.projectId as string,
        (req.organizationId as string),
      );
      return this.sendResponse(res, result, 'Comment decision status toggled');
    } catch (err) {
      return next(err);
    }
  };
}
