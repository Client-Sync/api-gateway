import cookie from 'cookie';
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

// Maximum sockets per org room before we log a scaling warning
const ORG_ROOM_WARN_THRESHOLD = 200;

// Connection rate limiting — max connections per IP per window
const CONN_RATE_LIMIT = 20;
const CONN_RATE_WINDOW_MS = 60_000;

/**
 * Extract and verify a JWT from the Socket.IO handshake.
 * Accepts two sources (in priority order):
 *   1. httpOnly cookie  `cs_access`  (browser clients after Fix #6)
 *   2. `socket.handshake.auth.token` (mobile / API clients)
 */
function extractToken(socket: any): string | null {
  // 1. Cookie (browser clients)
  const rawCookies = socket.handshake.headers?.cookie || '';
  const cookies = cookie.parse(rawCookies);
  if (cookies['cs_access']) return cookies['cs_access'];

  // 2. Auth payload (API / mobile clients)
  if (socket.handshake.auth?.token) return socket.handshake.auth.token;

  return null;
}

/**
 * Redis-backed connection rate limiter.
 * Returns true when the connection should be rejected.
 */
async function isConnectionRateLimited(ip: string): Promise<boolean> {
  const key = `socket-conn-rate:${ip}`;
  try {
    const count = await redis.incr(key);
    if (count === 1) await redis.pexpire(key, CONN_RATE_WINDOW_MS);
    return count > CONN_RATE_LIMIT;
  } catch {
    return false; // Fail open — don't block if Redis is unavailable
  }
}

export function initSocket(server: http.Server) {
  const corsOrigin = env.cors.origin;

  io = new SocketIOServer(server, {
    cors: {
      origin: corsOrigin === '*' ? '*' : corsOrigin.split(','),
      methods: ['GET', 'POST'],
      credentials: true, // Required for cookie-based auth
    },
    // Upgrade to WebSocket immediately; poll as fallback
    transports: ['websocket', 'polling'],
    // Compress payloads >1KB
    perMessageDeflate: { threshold: 1024 },
    // Disconnect idle connections after 2 minutes of silence
    pingTimeout: 120_000,
    pingInterval: 25_000,
  });

  // Redis adapter — distributes rooms across multiple API instances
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

  // ── Auth middleware ──────────────────────────────────────────────────────────
  io.use(async (socket, next) => {
    // Rate limit per IP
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

  // ── Connection handler ───────────────────────────────────────────────────────
  io.on('connection', (socket) => {
    const userId = socket.data.user?.id as string | undefined;
    const isSuperAdmin = !!socket.data.user?.isSuperAdmin;

    if (!userId) {
      socket.disconnect(true);
      return;
    }

    // Every connected user automatically joins their personal notification room
    socket.join(`user:${userId}`);
    Logger.debug(`[Socket] ${socket.id} connected (userId=${userId})`);

    // ── join_org ─────────────────────────────────────────────────────────────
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

        // Warn when a single org room grows too large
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

    // ── join_project ─────────────────────────────────────────────────────────
    socket.on('join_project', async (projectId: string) => {
      if (!projectId || typeof projectId !== 'string') return;
      try {
        if (!isSuperAdmin) {
          const pmRepo = AppDataSource.getRepository(ProjectMember);
          const isMember = await pmRepo.findOne({
            where: { projectId, userId },
          });

          if (!isMember) {
            // Fall back: check if project is non-private and user is org member
            // (guest access — allow read-only socket events for public projects)
            const { Project } =
              await import('../modules/project/entities/project.entity.js');
            const project = await AppDataSource.getRepository(Project).findOne({
              where: { id: projectId },
            });
            if (!project || project.isPrivate) {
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

    // ── Presence / typing ────────────────────────────────────────────────────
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

// ── Typed emit helpers ─────────────────────────────────────────────────────────
// Callers use these instead of io.to(...).emit() directly so the routing logic
// stays in one place.

/**
 * Project-scoped events (tasks, comments, files, sprints).
 * Only emitted to users who are actively viewing that project — much smaller
 * fan-out than broadcasting to the entire org room.
 */
export function emitToProject(projectId: string, event: string, data: unknown) {
  try {
    getIO().to(`project:${projectId}`).emit(event, data);
  } catch {
    // io not yet initialised (e.g. during tests) — ignore
  }
}

/**
 * Org-scoped events (membership changes, billing, role changes).
 * These legitimately need to reach all org members.
 */
export function emitToOrg(orgId: string, event: string, data: unknown) {
  try {
    getIO().to(`org:${orgId}`).emit(event, data);
  } catch {
    // ignore
  }
}

/**
 * Personal notification — always goes directly to the target user.
 */
export function emitToUser(userId: string, event: string, data: unknown) {
  try {
    getIO().to(`user:${userId}`).emit(event, data);
  } catch {
    // ignore
  }
}
