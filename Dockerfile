# Stage 1: Build
FROM node:22 AS builder

WORKDIR /app

# Install pnpm
RUN npm install -g pnpm@latest

# Install dependencies (cached layer)
COPY package.json pnpm-lock.yaml ./
RUN HUSKY=0 pnpm install --ignore-scripts

# Copy source and config for build
COPY . .
RUN pnpm build

# Stage 2: Production
FROM node:22 AS production

WORKDIR /app

# Install pnpm
RUN npm install -g pnpm

# Create non-root user for security
RUN groupadd -g 1001 appgroup && \
    useradd -r -u 1001 -g appgroup appuser

# Install production dependencies only
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --prod --ignore-scripts

# Copy compiled output from builder
COPY --from=builder /app/dist ./dist

# Create logs directory
RUN mkdir -p logs && chown -R appuser:appgroup logs

# Switch to non-root user
USER appuser

# Expose port
EXPOSE 5000

# Health check
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider "http://localhost:${PORT:-5000}/health" || exit 1

# Start the app
CMD ["node", "dist/server.js"]
