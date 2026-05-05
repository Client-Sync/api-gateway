import { AppDataSource } from '../../../config/data-source.js';
import { Comment } from '../entities/comment.entity.js';
import { User } from '../../user/entities/user.entity.js';
import { Project } from '../entities/project.entity.js';
import { BaseService } from '../../../common/base/base.service.js';
import { getIO } from '../../../config/socket.js';
import { NotificationService } from '../../activity/services/notification.service.js';
import { NotificationType } from '../../activity/entities/notification.entity.js';

export class CommentService extends BaseService {
  private repo = AppDataSource.getRepository(Comment);
  private userRepo = AppDataSource.getRepository(User);
  private notificationService = new NotificationService();

  async listByProject(projectId: string, organizationId: string) {
    return this.repo.find({
      where: { projectId, organizationId },
      relations: ['user', 'replyTo', 'replyTo.user'],
      order: { createdAt: 'ASC' },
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
      select: {
        id: true,
        content: true,
        createdAt: true,
        isEdited: true,
        isPinned: true,
        reactions: true,
        clientName: true,
        user: { id: true, name: true, avatarUrl: true },
      },
      relations: ['user'],
      order: { createdAt: 'ASC' },
    });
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

      const comment = this.repo.create({
        projectId,
        organizationId: project.organizationId,
        content,
        clientName,
      });

      const saved = await this.repo.save(comment);

      const fullComment = await this.repo.findOne({
        where: { id: saved.id },
      });

      getIO().to(`project:${projectId}`).emit('message:new', fullComment);

      return fullComment;
    }, 'CommentService.createPublicComment');
  }

  async createComment(data: any) {
    return this.safeExecute(async () => {
      const mentions = await this.extractMentions(data.content);
      data.mentions = mentions;

      const comment = this.repo.create(data);
      const saved = (await this.repo.save(comment)) as unknown as Comment;

      const fullComment = await this.repo.findOne({
        where: { id: saved.id },
        relations: ['user', 'replyTo', 'replyTo.user'],
      });

      getIO().to(`project:${data.projectId}`).emit('message:new', fullComment);

      if (mentions.length > 0) {
        mentions.forEach(async (userId) => {
          await this.notificationService.create({
            userId,
            organizationId: data.organizationId,
            type: NotificationType.MENTION,
            message: `${fullComment?.user?.name || 'Someone'} mentioned you in a project discussion`,
            data: {
              projectId: data.projectId,
              commentId: saved.id,
            },
          });
        });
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

      comment.content = content;
      comment.isEdited = true;
      comment.mentions = await this.extractMentions(content);

      const updated = await this.repo.save(comment);
      const fullComment = await this.repo.findOne({
        where: { id: updated.id },
        relations: ['user', 'replyTo', 'replyTo.user'],
      });

      getIO()
        .to(`project:${comment.projectId}`)
        .emit('message:update', fullComment);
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
        relations: ['user', 'replyTo', 'replyTo.user'],
      });

      getIO()
        .to(`project:${comment.projectId}`)
        .emit('reaction:update', updated);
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
        relations: ['user', 'replyTo', 'replyTo.user'],
      });

      getIO().to(`project:${projectId}`).emit('message:update', updated);
      return updated;
    }, 'CommentService.togglePin');
  }

  private async extractMentions(content: string): Promise<string[]> {
    const mentionRegex = /@(\w+)/g;
    const matches = [...content.matchAll(mentionRegex)];
    const names = matches.map((m) => m[1]);

    if (names.includes('everyone')) {
    }

    if (names.length === 0) return [];

    const users = await this.userRepo.find({
      where: names.map((name) => ({ name })),
    });

    return users.map((u) => u.id);
  }
}
