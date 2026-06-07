import { Router } from 'express';
import { AuthMiddleware } from '../../common/middleware/auth.middleware.js';
import { TeamsController } from './teams.controller.js';

const teamsRouter = Router({ mergeParams: true });
const controller = new TeamsController();

// List all teams in org
teamsRouter.get(
  '/',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('members:read'),
  controller.getTeams,
);

// Create a team
teamsRouter.post(
  '/',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('members:manage'),
  controller.createTeam,
);

// Get a single team (with members)
teamsRouter.get(
  '/:teamId',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('members:read'),
  controller.getTeam,
);

// Update a team
teamsRouter.patch(
  '/:teamId',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('members:manage'),
  controller.updateTeam,
);

// Delete a team
teamsRouter.delete(
  '/:teamId',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('members:manage'),
  controller.deleteTeam,
);

// Get team members
teamsRouter.get(
  '/:teamId/members',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('members:read'),
  controller.getTeamMembers,
);

// Add a member to a team
teamsRouter.post(
  '/:teamId/members',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('members:manage'),
  controller.addMember,
);

// Remove a member from a team
teamsRouter.delete(
  '/:teamId/members/:memberId',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('members:manage'),
  controller.removeMember,
);

export { teamsRouter };
export default teamsRouter;
