import { createAdapter } from '@socket.io/redis-adapter';
import cookie from 'cookie';
import jwt from 'jsonwebtoken';
import http from 'node:http';
import { Server as SocketIOServer } from 'socket.io';
import { Logger } from '../common/logger/logger.js';
import {
  MemberStatus,
  MemberType,
  OrganizationMember,
} from '../modules/organization/entities/organization-member.entity.js';
import { ProjectMember } from '../modules/project/entities/project-member.entity.js';
import { AppDataSource } from './data-source.js';
import { env } from './env.js';
import { redis } from './redis.js';

let io: SocketIOServer;

const ORG_ROOM_WARN_THRESHOLD = 200;

const CONN_RATE_LIMIT = 20;
const CONN_RATE_WINDOW_MS = 60_000;

function extractToken(socket: {
  handshake: { headers?: { cookie?: string }; auth?: { token?: string } };
}): string | null {
  const rawCookies = socket.handshake.headers?.cookie || '';
  const cookies = cookie.parse(rawCookies);
  if (cookies['cs_access']) return cookies['cs_access'];

  if (socket.handshake.auth?.token) return socket.handshake.auth.token;

  return null;
}

async function isConnectionRateLimited(ip: string): Promise<boolean> {
  const key = `socket-conn-rate:${ip}`;
  try {
    const count = await redis.incr(key);
    if (count === 1) await redis.pexpire(key, CONN_RATE_WINDOW_MS);
    return count > CONN_RATE_LIMIT;
  } catch {
    return false;
  }
}

export function initSocket(server: http.Server) {
  const corsOrigin = env.cors.origin;

  io = new SocketIOServer(server, {
    cors: {
      origin: corsOrigin === '*' ? '*' : corsOrigin.split(','),
      methods: ['GET', 'POST'],
      credentials: true,
    },

    transports: ['websocket', 'polling'],

    perMessageDeflate: { threshold: 1024 },

    pingTimeout: 120_000,
    pingInterval: 25_000,
  });

  try {
    const pubClient = redis.duplicate();
    const subClient = redis.duplicate();
    io.adapter(createAdapter(pubClient, subClient));
    Logger.info('[Socket] Redis adapter attached — distributed rooms enabled');
  } catch (err) {
    Logger.warn(
      `[Socket] Redis adapter failed — falling back to in-memory: ${err}`,
    );
  }

  io.use(async (socket, next) => {
    const ip = socket.handshake.address || 'unknown';
    if (await isConnectionRateLimited(ip)) {
      return next(new Error('Too many connection attempts. Please slow down.'));
    }

    const token = extractToken(socket);
    if (!token) return next(new Error('Authentication required'));

    try {
      const decoded = jwt.verify(token, env.jwt.accessSecret);
      socket.data.user = decoded;
      next();
    } catch {
      next(new Error('Invalid or expired token'));
    }
  });

  io.on('connection', (socket) => {
    const userId = socket.data.user?.id as string | undefined;
    const isSuperAdmin = !!socket.data.user?.isSuperAdmin;

    if (!userId) {
      socket.disconnect(true);
      return;
    }

    socket.join(`user:${userId}`);
    Logger.debug(`[Socket] ${socket.id} connected (userId=${userId})`);

    socket.on('join_org', async (orgId: string) => {
      if (!orgId || typeof orgId !== 'string') return;
      try {
        if (!isSuperAdmin) {
          const memberRepo = AppDataSource.getRepository(OrganizationMember);
          const member = await memberRepo.findOne({
            where: { organizationId: orgId, userId },
          });
          if (!member) {
            Logger.warn(
              `[Socket] Unauthorized org join: user=${userId} org=${orgId}`,
            );
            return;
          }
        }

        const room = `org:${orgId}`;
        await socket.join(room);

        const size = io.sockets.adapter.rooms.get(room)?.size ?? 0;
        if (size > ORG_ROOM_WARN_THRESHOLD) {
          Logger.warn(
            `[Socket] Org room ${room} has ${size} sockets — consider switching to project-scoped rooms for high-traffic events`,
          );
        }
      } catch (err) {
        Logger.error('[Socket] Error joining org room:', err);
      }
    });

    socket.on('leave_org', (orgId: string) => {
      socket.leave(`org:${orgId}`);
    });

    socket.on('join_project', async (projectId: string) => {
      if (!projectId || typeof projectId !== 'string') return;
      try {
        if (!isSuperAdmin) {
          const pmRepo = AppDataSource.getRepository(ProjectMember);
          const isMember = await pmRepo.findOne({
            where: { projectId, userId },
          });

          if (!isMember) {
            const { Project } =
              await import('../modules/project/entities/project.entity.js');
            const project = await AppDataSource.getRepository(Project).findOne({
              where: { id: projectId },
            });
            const memberRepo = AppDataSource.getRepository(OrganizationMember);
            const orgMember =
              project && !project.isPrivate
                ? await memberRepo.findOne({
                    where: { organizationId: project.organizationId, userId },
                  })
                : null;
            if (
              !orgMember ||
              orgMember.status === MemberStatus.SUSPENDED ||
              orgMember.memberType === MemberType.GUEST
            ) {
              Logger.warn(
                `[Socket] Unauthorized project join: user=${userId} project=${projectId}`,
              );
              return;
            }
          }
        }

        await socket.join(`project:${projectId}`);
        Logger.debug(`[Socket] ${socket.id} joined project:${projectId}`);
      } catch (err) {
        Logger.error('[Socket] Error joining project room:', err);
      }
    });

    socket.on('leave_project', (projectId: string) => {
      socket.leave(`project:${projectId}`);
    });

    socket.on('typing_start', (projectId: string) => {
      socket.to(`project:${projectId}`).emit('user_typing', {
        userId,
        name: socket.data.user?.name || 'A team member',
      });
    });

    socket.on('typing_end', (projectId: string) => {
      socket.to(`project:${projectId}`).emit('user_stopped_typing', { userId });
    });

    socket.on('disconnect', (reason) => {
      Logger.debug(`[Socket] ${socket.id} disconnected: ${reason}`);
    });
  });

  return io;
}

export function getIO(): SocketIOServer {
  if (!io) throw new Error('Socket.io not initialized. Call initSocket first.');
  return io;
}

export function emitToProject(projectId: string, event: string, data: unknown) {
  try {
    getIO().to(`project:${projectId}`).emit(event, data);
  } catch {}
}

export function emitToOrg(orgId: string, event: string, data: unknown) {
  try {
    getIO().to(`org:${orgId}`).emit(event, data);
  } catch {}
}

export function emitToUser(userId: string, event: string, data: unknown) {
  try {
    getIO().to(`user:${userId}`).emit(event, data);
  } catch {}
}
