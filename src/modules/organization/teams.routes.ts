import { Router } from 'express';
import { AuthMiddleware } from '../../common/middleware/auth.middleware.js';
import { TeamsController } from './teams.controller.js';

const teamsRouter = Router();
const controller = new TeamsController();

teamsRouter.get(
  '/:orgId/teams',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('members:read'),
  controller.getTeams,
);

teamsRouter.post(
  '/:orgId/teams',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('members:manage'),
  controller.createTeam,
);

teamsRouter.get(
  '/:orgId/teams/:teamId',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('members:read'),
  controller.getTeam,
);

teamsRouter.patch(
  '/:orgId/teams/:teamId',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('members:manage'),
  controller.updateTeam,
);

teamsRouter.delete(
  '/:orgId/teams/:teamId',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('members:manage'),
  controller.deleteTeam,
);

teamsRouter.get(
  '/:orgId/teams/:teamId/members',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('members:read'),
  controller.getTeamMembers,
);

teamsRouter.post(
  '/:orgId/teams/:teamId/members',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('members:manage'),
  controller.addMember,
);

teamsRouter.delete(
  '/:orgId/teams/:teamId/members/:memberId',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('members:manage'),
  controller.removeMember,
);

export { teamsRouter };
export default teamsRouter;
