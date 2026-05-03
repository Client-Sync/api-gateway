import swaggerJSDoc from 'swagger-jsdoc';
import { env } from './env.js';

export const swaggerSpec = swaggerJSDoc({
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'My API',
      version: '1.0.0',
      description: 'Express + TypeORM + PostgreSQL API',
    },
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
      },
    },
    servers: [
      {
        url: env.isDevelopment
          ? `http://localhost:${env.port}/api/v1`
          : 'https://your-production-domain.com/api/v1',
      },
    ],
  },

  apis: ['src/modulesroutes/*.ts'],
});
