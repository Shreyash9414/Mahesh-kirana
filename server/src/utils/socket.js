import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';

let io = null;

function getJwtSecret() {
  return process.env.JWT_SECRET || 'dev-only-fallback-secret-change-in-env';
}

export function initSocketServer(httpServer) {
  io = new Server(httpServer, {
    cors: {
      origin: true,
      credentials: true,
    },
  });

  io.use((socket, next) => {
    try {
      const rawToken =
        socket.handshake.auth?.token ||
        (socket.handshake.headers?.authorization || '').replace(/^Bearer\s+/i, '');
      if (!rawToken) {
        return next();
      }
      const decoded = jwt.verify(rawToken, getJwtSecret());
      socket.user = {
        id: decoded.sub,
        role: decoded.role,
        name: decoded.name,
      };
      return next();
    } catch {
      return next();
    }
  });

  io.on('connection', (socket) => {
    if (socket.user?.id) {
      socket.join(`user:${socket.user.id}`);
      if (['admin', 'operator'].includes(socket.user.role)) {
        socket.join('admins');
      }
      if (socket.user.role === 'delivery') {
        socket.join('delivery_personnel');
      }
    }
  });

  return io;
}

export function getSocketServer() {
  return io;
}

export function emitToUser(userId, event, payload) {
  if (!io || !userId) return;
  io.to(`user:${userId.toString()}`).emit(event, payload);
}

export function emitToAdmins(event, payload) {
  if (!io) return;
  io.to('admins').emit(event, payload);
}

export function emitToAll(event, payload) {
  if (!io) return;
  io.emit(event, payload);
}

