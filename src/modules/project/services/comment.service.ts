import { IsNull, Or, Equal } from 'typeorm';
import { AppDataSource } from '../../../config/data-source.js';
import { Comment, CommentVisibility } from '../entities/comment.entity.js';
import { User } from '../../user/entities/user.entity.js';
import { Project } from '../entities/project.entity.js';
import { BaseService } from '../../../common/base/base.service.js';
import { getIO } from '../../../config/socket.js';
import { NotificationService } from '../../activity/services/notification.service.js';
import { NotificationType } from '../../activity/entities/notification.entity.js';
import { cryptoUtils } from '../../../common/utils/crypto.utils.js';
import { env } from '../../../config/env.js';
import { sanitize } from '../../../common/utils/sanitize.utils.js';

export class CommentService extends BaseService {
  private repo = AppDataSource.getRepository(Comment);
  private userRepo = AppDataSource.getRepository(User);
  private notificationService = new NotificationService();

  async listByProject(
    projectId: string,
    organizationId: string,
    visibilityFilter?: 'PUBLIC' | 'INTERNAL' | 'ALL',
  ) {
    const visibilityWhere = this.buildVisibilityWhere(visibilityFilter);
    const comments = await this.repo.find({
      where: (visibilityWhere
        ? [
            { projectId, organizationId, ...visibilityWhere[0] },
            ...(visibilityWhere.length > 1
              ? [{ projectId, organizationId, ...visibilityWhere[1] }]
              : []),
          ]
        : { projectId, organizationId }) as any,
      relations: {
        user: true,
        replyTo: {
          user: true,
        },
      } as any,
      order: { createdAt: 'ASC' },
    });
    return comments.map((c) => ({
      ...c,
      content: cryptoUtils.decrypt(c.content, env.encryptionSecret),
      replyTo: c.replyTo
        ? {
            ...c.replyTo,
            content: cryptoUtils.decrypt(
              c.replyTo.content,
              env.encryptionSecret,
            ),
          }
        : undefined,
    }));
  }

  async listByTask(
    taskId: string,
    organizationId: string,
    visibilityFilter?: 'PUBLIC' | 'INTERNAL' | 'ALL',
  ) {
    const visibilityWhere = this.buildVisibilityWhere(visibilityFilter);
    const comments = await this.repo.find({
      where: (visibilityWhere
        ? [
            { taskId, organizationId, ...visibilityWhere[0] },
            ...(visibilityWhere.length > 1
              ? [{ taskId, organizationId, ...visibilityWhere[1] }]
              : []),
          ]
        : { taskId, organizationId }) as any,
      relations: {
        user: true,
        replyTo: {
          user: true,
        },
      } as any,
      order: { createdAt: 'ASC' },
    });
    return comments.map((c) => ({
      ...c,
      content: cryptoUtils.decrypt(c.content, env.encryptionSecret),
      replyTo: c.replyTo
        ? {
            ...c.replyTo,
            content: cryptoUtils.decrypt(
              c.replyTo.content,
              env.encryptionSecret,
            ),
          }
        : undefined,
    }));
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
    const comments = await this.repo.find({
      where: {
        projectId,
        organizationId: project.organizationId,
        visibility: CommentVisibility.PUBLIC,
      },
      select: {
        id: true,
        content: true,
        createdAt: true,
        isEdited: true,
        isPinned: true,
        isDecision: true,
        visibility: true,
        reactions: true,
        clientName: true,
        user: { id: true, name: true, avatarUrl: true },
      },
      relations: {
        user: true,
      } as any,
      order: { createdAt: 'ASC' },
    });
    return comments.map((c) => ({
      ...c,
      content: cryptoUtils.decrypt(c.content, env.encryptionSecret),
    }));
  }

  async createPublicComment(
    projectId: string,
    slug: string,
    content: string,
    clientName: string,
  ) {
    return this.safeExecute(async () => {
      const projectRepo = AppDataSource.getRepository(Project);
      const project = await projectRepo.findOne({
        where: { id: projectId, organization: { slug } },
      });

      if (!project) {
        throw new Error('Project not found or unauthorized');
      }

      const sanitizedContent = sanitize(content);
      const encryptedContent = cryptoUtils.encrypt(
        sanitizedContent,
        env.encryptionSecret,
      );

      const comment = this.repo.create({
        projectId,
        organizationId: project.organizationId,
        content: encryptedContent,
        clientName,
      });

      const saved = await this.repo.save(comment);

      const fullComment = await this.repo.findOne({
        where: { id: saved.id },
      });

      if (fullComment) {
        fullComment.content = content;
        getIO().to(`project:${projectId}`).emit('message:new', fullComment);
      }

      return fullComment;
    }, 'CommentService.createPublicComment');
  }

  async createComment(data: {
    content: string;
    projectId: string;
    userId?: string;
    organizationId: string;
    visibility?: string;
    metadata?: Record<string, unknown>;
    replyToId?: string;
    mentions?: string[];
  }) {
    return this.safeExecute(async () => {
      const originalContent = data.content;
      const sanitizedContent = sanitize(originalContent);
      const mentions = await this.extractMentions(originalContent);
      data.mentions = mentions;

      data.content = cryptoUtils.encrypt(
        sanitizedContent,
        env.encryptionSecret,
      );

      data.visibility = data.visibility || CommentVisibility.PUBLIC;

      const comment = this.repo.create(data as any);
      const saved = (await this.repo.save(comment)) as unknown as Comment;

      const fullComment = await this.repo.findOne({
        where: { id: saved.id },
        relations: {
          user: true,
          replyTo: {
            user: true,
          },
        } as any,
      });

      if (fullComment) {
        fullComment.content = originalContent;
        if (fullComment.replyTo) {
          fullComment.replyTo.content = cryptoUtils.decrypt(
            fullComment.replyTo.content,
            env.encryptionSecret,
          );
        }
        getIO()
          .to(`project:${data.projectId}`)
          .emit('message:new', fullComment);

        if (mentions.length > 0 && data.userId) {
          await this.handleMentions(
            mentions,
            fullComment,
            data.organizationId,
            data.userId,
          );
        }
      }

      return fullComment;
    }, 'CommentService.createComment');
  }

  async updateComment(
    id: string,
    content: string,
    userId: string,
    organizationId: string,
  ) {
    return this.safeExecute(async () => {
      const comment = await this.repo.findOneByOrFail({
        id,
        userId,
        organizationId,
      });

      const originalContent = content;
      const sanitizedContent = sanitize(originalContent);
      comment.content = cryptoUtils.encrypt(
        sanitizedContent,
        env.encryptionSecret,
      );
      comment.isEdited = true;
      comment.mentions = await this.extractMentions(originalContent);

      const updated = await this.repo.save(comment);
      const fullComment = await this.repo.findOne({
        where: { id: updated.id },
        relations: {
          user: true,
          replyTo: {
            user: true,
          },
        } as any,
      });

      if (fullComment) {
        fullComment.content = originalContent;
        if (fullComment.replyTo) {
          fullComment.replyTo.content = cryptoUtils.decrypt(
            fullComment.replyTo.content,
            env.encryptionSecret,
          );
        }
        getIO()
          .to(`project:${comment.projectId}`)
          .emit('message:update', fullComment);
      }
      return fullComment;
    }, 'CommentService.updateComment');
  }

  async deleteComment(
    id: string,
    userId: string,
    organizationId: string,
    type: 'me' | 'everyone',
  ) {
    return this.safeExecute(async () => {
      const comment = await this.repo.findOneByOrFail({ id, organizationId });

      if (type === 'everyone') {
        if (comment.userId !== userId) throw new Error('Unauthorized');
        await this.repo.remove(comment);
        getIO()
          .to(`project:${comment.projectId}`)
          .emit('message:delete', { id });
      } else {
        comment.deletedFor = [...(comment.deletedFor || []), userId];
        await this.repo.save(comment);
      }
    }, 'CommentService.deleteComment');
  }

  async toggleReaction(
    id: string,
    emoji: string,
    userId: string,
    organizationId: string,
  ) {
    return this.safeExecute(async () => {
      const comment = await this.repo.findOneByOrFail({ id, organizationId });

      const reactions = comment.reactions || {};
      const users = reactions[emoji] || [];

      if (users.includes(userId)) {
        reactions[emoji] = users.filter((u) => u !== userId);
      } else {
        reactions[emoji] = [...users, userId];
      }

      if (reactions[emoji].length === 0) delete reactions[emoji];

      comment.reactions = reactions;
      await this.repo.save(comment);

      const updated = await this.repo.findOne({
        where: { id },
        relations: {
          user: true,
          replyTo: {
            user: true,
          },
        } as any,
      });

      if (updated) {
        updated.content = cryptoUtils.decrypt(
          updated.content,
          env.encryptionSecret,
        );
        if (updated.replyTo) {
          updated.replyTo.content = cryptoUtils.decrypt(
            updated.replyTo.content,
            env.encryptionSecret,
          );
        }
        getIO()
          .to(`project:${comment.projectId}`)
          .emit('reaction:update', updated);
      }
      return updated;
    }, 'CommentService.toggleReaction');
  }

  async togglePin(
    commentId: string,
    projectId: string,
    organizationId: string,
  ) {
    return this.safeExecute(async () => {
      const comment = await this.repo.findOneByOrFail({
        id: commentId,
        projectId,
        organizationId,
      });
      comment.isPinned = !comment.isPinned;
      await this.repo.save(comment);

      const updated = await this.repo.findOne({
        where: { id: commentId },
        relations: {
          user: true,
          replyTo: {
            user: true,
          },
        } as any,
      });

      if (updated) {
        updated.content = cryptoUtils.decrypt(
          updated.content,
          env.encryptionSecret,
        );
        if (updated.replyTo) {
          updated.replyTo.content = cryptoUtils.decrypt(
            updated.replyTo.content,
            env.encryptionSecret,
          );
        }
        getIO().to(`project:${projectId}`).emit('message:update', updated);
      }
      return updated;
    }, 'CommentService.togglePin');
  }

  async toggleDecision(
    commentId: string,
    projectId: string,
    organizationId: string,
  ) {
    return this.safeExecute(async () => {
      const comment = await this.repo.findOneByOrFail({
        id: commentId,
        projectId,
        organizationId,
      });
      comment.isDecision = !comment.isDecision;
      await this.repo.save(comment);

      const updated = await this.repo.findOne({
        where: { id: commentId },
        relations: {
          user: true,
          replyTo: {
            user: true,
          },
        } as any,
      });

      if (updated) {
        updated.content = cryptoUtils.decrypt(
          updated.content,
          env.encryptionSecret,
        );
        getIO().to(`project:${projectId}`).emit('message:update', updated);
      }
      return updated;
    }, 'CommentService.toggleDecision');
  }

  private buildVisibilityWhere(
    visibilityFilter?: 'PUBLIC' | 'INTERNAL' | 'ALL',
  ): Array<Partial<Comment>> | null {
    if (!visibilityFilter || visibilityFilter === 'ALL') return null;
    if (visibilityFilter === 'PUBLIC') {
      return [
        { visibility: CommentVisibility.PUBLIC },
        { visibility: IsNull() as any },
      ];
    }
    return [{ visibility: CommentVisibility.INTERNAL }];
  }

  private async extractMentions(content: string): Promise<string[]> {
    const mentionRegex = /@(\w+)/g;
    const matches = [...content.matchAll(mentionRegex)];

    if (matches.length === 0) return [];

    return matches.map((m) => m[1]);
  }

  private async handleMentions(
    mentions: string[],
    comment: Comment,
    organizationId: string,
    actorId: string,
  ) {
    const project = await AppDataSource.getRepository(Project).findOne({
      where: { id: comment.projectId },
      relations: {
        members: {
          user: true,
        },
      } as any,
    });

    if (!project) return;

    const actor = await AppDataSource.getRepository(User).findOneBy({
      id: actorId,
    });
    const actorName = actor?.name || 'A team member';

    if (mentions.includes('all')) {
      for (const member of project.members) {
        if (member.userId !== actorId) {
          await this.notificationService.create({
            userId: member.userId,
            organizationId,
            type: NotificationType.MENTION,
            message: `${actorName} mentioned @all in ${project.name}`,
            data: {
              projectId: project.id,
              commentId: comment.id,
            },
          });
        }
      }
      return;
    }

    for (const mention of mentions) {
      const targetMember = project.members.find(
        (m) =>
          m.user.name.toLowerCase().replace(/\s+/g, '') ===
            mention.toLowerCase() ||
          m.user.email.split('@')[0].toLowerCase() === mention.toLowerCase(),
      );

      if (targetMember && targetMember.userId !== actorId) {
        await this.notificationService.create({
          userId: targetMember.userId,
          organizationId,
          type: NotificationType.MENTION,
          message: `${actorName} mentioned you in ${project.name}`,
          data: {
            projectId: project.id,
            commentId: comment.id,
          },
        });
      }
    }
  }
}
