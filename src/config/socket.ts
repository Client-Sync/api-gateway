import jwt from 'jsonwebtoken';
import http from 'node:http';
import { Server as SocketIOServer } from 'socket.io';
import { Logger } from '../common/logger/logger.js';
import { env } from './env.js';

let io: SocketIOServer;

export function initSocket(server: http.Server) {
  io = new SocketIOServer(server, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST'],
    },
  });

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
    Logger.info(
      `[Socket] Client connected: ${socket.id} (User ID: ${socket.data.user?.id})`,
    );

    socket.on('join_project', (projectId: string) => {
      const room = `project:${projectId}`;
      socket.join(room);
      Logger.info(`[Socket] ${socket.id} joined room: ${room}`);
    });

    socket.on('leave_project', (projectId: string) => {
      const room = `project:${projectId}`;
      socket.leave(room);
      Logger.info(`[Socket] ${socket.id} left room: ${room}`);
    });

    socket.on('join_org', (orgId: string) => {
      const room = `org:${orgId}`;
      socket.join(room);
      Logger.info(`[Socket] ${socket.id} joined room: ${room}`);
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
