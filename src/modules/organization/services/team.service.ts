import { AppDataSource } from '../../../config/data-source.js';
import { Team } from '../entities/team.entity.js';
import { OrganizationMember } from '../entities/organization-member.entity.js';
import { BaseService } from '../../../common/base/base.service.js';
import { AppError } from '../../../common/exceptions/app-error.js';

export class TeamService extends BaseService {
  private repo = AppDataSource.getRepository(Team);
  private memberRepo = AppDataSource.getRepository(OrganizationMember);

  createTeam = (
    organizationId: string,
    data: { name: string; description?: string; memberIds?: string[] },
  ) =>
    this.safeExecute(async () => {
      const existing = await this.repo.findOneBy({
        name: data.name,
        organizationId,
      });
      if (existing) {
        throw new AppError(
          'Team with this name already exists in organization',
          409,
        );
      }

      let members: OrganizationMember[] = [];
      if (data.memberIds && data.memberIds.length > 0) {
        members = await this.memberRepo
          .createQueryBuilder('member')
          .where('member.id IN (:...ids)', { ids: data.memberIds })
          .getMany();
      }

      const team = this.repo.create({
        name: data.name,
        description: data.description,
        organizationId,
        members,
      });

      return this.repo.save(team);
    }, 'TeamService.createTeam');

  listTeams = (organizationId: string) =>
    this.safeExecute(async () => {
      return this.repo.find({
        where: { organizationId },
        relations: {
          members: {
            user: true,
          },
        } as any,
        order: { name: 'ASC' },
      });
    }, 'TeamService.listTeams');

  getTeamById = (teamId: string) =>
    this.safeExecute(async () => {
      const team = await this.repo.findOne({
        where: { id: teamId },
        relations: {
          members: {
            user: true,
          },
        } as any,
      });
      if (!team) throw new AppError('Team not found', 404);
      return team;
    }, 'TeamService.getTeamById');

  updateTeam = (
    teamId: string,
    data: { name?: string; description?: string; memberIds?: string[] },
  ) =>
    this.safeExecute(async () => {
      const team = await this.getTeamById(teamId);

      if (data.name) team.name = data.name;
      if (data.description !== undefined) team.description = data.description;

      if (data.memberIds) {
        if (data.memberIds.length > 0) {
          team.members = await this.memberRepo
            .createQueryBuilder('member')
            .where('member.id IN (:...ids)', { ids: data.memberIds })
            .getMany();
        } else {
          team.members = [];
        }
      }

      return this.repo.save(team);
    }, 'TeamService.updateTeam');

  deleteTeam = (teamId: string) =>
    this.safeExecute(async () => {
      const team = await this.getTeamById(teamId);
      await this.repo.remove(team);
    }, 'TeamService.deleteTeam');

  addMemberToTeam = (teamId: string, memberId: string) =>
    this.safeExecute(async () => {
      const team = await this.getTeamById(teamId);
      const member = await this.memberRepo.findOneBy({ id: memberId });
      if (!member) throw new AppError('Organization member not found', 404);

      if (team.members.some((m) => m.id === memberId)) {
        return team;
      }

      team.members.push(member);
      return this.repo.save(team);
    }, 'TeamService.addMemberToTeam');

  removeMemberFromTeam = (teamId: string, memberId: string) =>
    this.safeExecute(async () => {
      const team = await this.getTeamById(teamId);
      team.members = team.members.filter((m) => m.id !== memberId);
      return this.repo.save(team);
    }, 'TeamService.removeMemberFromTeam');
}
