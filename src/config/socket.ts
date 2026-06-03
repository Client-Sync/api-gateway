import jwt from 'jsonwebtoken';
import http from 'node:http';
import { Server as SocketIOServer } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { Logger } from '../common/logger/logger.js';
import { env } from './env.js';
import { AppDataSource } from './data-source.js';
import { OrganizationMember } from '../modules/organization/entities/organization-member.entity.js';
import { ProjectMember } from '../modules/project/entities/project-member.entity.js';
import { redis } from './redis.js';

let io: SocketIOServer;

export function initSocket(server: http.Server) {
  io = new SocketIOServer(server, {
    cors: {
      origin: env.cors.origin === '*' ? '*' : env.cors.origin,
      methods: ['GET', 'POST'],
    },
  });

  // Fix #7: Attach Redis adapter for multi-instance room synchronization
  try {
    const pubClient = redis.duplicate();
    const subClient = redis.duplicate();
    io.adapter(createAdapter(pubClient, subClient));
    Logger.info('[Socket] Redis adapter attached — rooms are distributed');
  } catch (err) {
    Logger.warn(`[Socket] Redis adapter failed to attach — falling back to in-memory (single-instance only): ${err}`);
  }

  io.use((socket, next) => {
    const token = socket.handshake.auth.token;

    if (!token) {
      return next(new Error('Authentication required'));
    }

    try {
      const decoded = jwt.verify(token, env.jwt.accessSecret);
      socket.data.user = decoded;
      next();
    } catch (err) {
      next(new Error('Invalid token'));
    }
  });

  io.on('connection', (socket) => {
    const userId = socket.data.user?.id;
    const isSuperAdmin = socket.data.user?.isSuperAdmin;

    Logger.info(`[Socket] Client connected: ${socket.id} (User ID: ${userId})`);

    socket.on('join_project', async (projectId: string) => {
      try {
        if (!isSuperAdmin) {
          const projectMemberRepo = AppDataSource.getRepository(ProjectMember);
          const membership = await projectMemberRepo.findOne({
            where: { projectId, userId },
          });

          if (!membership) {
            Logger.warn(
              `[Socket] Unauthorized project join attempt: user=${userId} project=${projectId}`,
            );
            return;
          }
        }

        const room = `project:${projectId}`;
        socket.join(room);
        Logger.info(`[Socket] ${socket.id} joined room: ${room}`);
      } catch (err) {
        Logger.error(`[Socket] Error joining project room:`, err);
      }
    });

    socket.on('leave_project', (projectId: string) => {
      const room = `project:${projectId}`;
      socket.leave(room);
      Logger.info(`[Socket] ${socket.id} left room: ${room}`);
    });

    socket.on('join_org', async (orgId: string) => {
      try {
        if (!isSuperAdmin) {
          const orgMemberRepo = AppDataSource.getRepository(OrganizationMember);
          const membership = await orgMemberRepo.findOne({
            where: { organizationId: orgId, userId },
          });

          if (!membership) {
            Logger.warn(
              `[Socket] Unauthorized org join attempt: user=${userId} org=${orgId}`,
            );
            return;
          }
        }

        const room = `org:${orgId}`;
        socket.join(room);
        Logger.info(`[Socket] ${socket.id} joined room: ${room}`);
      } catch (err) {
        Logger.error(`[Socket] Error joining org room:`, err);
      }
    });

    socket.on('leave_org', (orgId: string) => {
      const room = `org:${orgId}`;
      socket.leave(room);
      Logger.info(`[Socket] ${socket.id} left room: ${room}`);
    });

    socket.on('typing_start', (projectId: string) => {
      socket.to(`project:${projectId}`).emit('user_typing', {
        userId: socket.data.user?.id,
        name: socket.data.user?.name || 'A team member',
      });
    });

    socket.on('typing_end', (projectId: string) => {
      socket.to(`project:${projectId}`).emit('user_stopped_typing', {
        userId: socket.data.user?.id,
      });
    });

    socket.on('disconnect', () => {
      Logger.info(`[Socket] Client disconnected: ${socket.id}`);
    });
  });

  return io;
}

export function getIO() {
  if (!io) {
    throw new Error('Socket.io is not initialized. Call initSocket first.');
  }
  return io;
}
