import { NextFunction, Request, Response } from 'express';
import { TeamsService } from './teams.service.js';

export class TeamsController {
  private service = new TeamsService();

  createTeam = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.params.orgId as string;
      const team = await this.service.createTeam(orgId, req.user!.id, req.body);
      res.status(201).json({ success: true, data: team });
    } catch (err) {
      next(err);
    }
  };

  getTeams = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.params.orgId as string;
      const teams = await this.service.getTeams(orgId);
      res.status(200).json({ success: true, data: teams });
    } catch (err) {
      next(err);
    }
  };

  getTeam = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.params.orgId as string;
      const teamId = req.params.teamId as string;
      const team = await this.service.getTeam(orgId, teamId);
      res.status(200).json({ success: true, data: team });
    } catch (err) {
      next(err);
    }
  };

  updateTeam = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.params.orgId as string;
      const teamId = req.params.teamId as string;
      const team = await this.service.updateTeam(orgId, teamId, req.body);
      res.status(200).json({ success: true, data: team });
    } catch (err) {
      next(err);
    }
  };

  deleteTeam = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.params.orgId as string;
      const teamId = req.params.teamId as string;
      await this.service.deleteTeam(orgId, teamId);
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  };

  addMember = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.params.orgId as string;
      const teamId = req.params.teamId as string;
      const { memberId } = req.body as { memberId: string };
      const team = await this.service.addMember(orgId, teamId, memberId);
      res.status(200).json({ success: true, data: team });
    } catch (err) {
      next(err);
    }
  };

  removeMember = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.params.orgId as string;
      const teamId = req.params.teamId as string;
      const memberId = req.params.memberId as string;
      const team = await this.service.removeMember(orgId, teamId, memberId);
      res.status(200).json({ success: true, data: team });
    } catch (err) {
      next(err);
    }
  };

  getTeamMembers = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.params.orgId as string;
      const teamId = req.params.teamId as string;
      const members = await this.service.getTeamMembers(orgId, teamId);
      res.status(200).json({ success: true, data: members });
    } catch (err) {
      next(err);
    }
  };
}
