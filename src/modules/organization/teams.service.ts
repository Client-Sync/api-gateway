import { AppDataSource } from '../../config/data-source.js';
import { BaseService } from '../../common/base/base.service.js';
import { AppError } from '../../common/exceptions/app-error.js';
import { Team } from './entities/team.entity.js';
import { OrganizationMember } from './entities/organization-member.entity.js';

export class TeamsService extends BaseService {
  private repo = AppDataSource.getRepository(Team);
  private memberRepo = AppDataSource.getRepository(OrganizationMember);

  createTeam = (
    orgId: string,
    _createdById: string,
    dto: { name: string; description?: string },
  ) =>
    this.safeExecute(async () => {
      const existing = await this.repo.findOneBy({
        name: dto.name,
        organizationId: orgId,
      });
      if (existing) {
        throw new AppError(
          'A team with this name already exists in the organization',
          409,
        );
      }

      const team = this.repo.create({
        name: dto.name,
        description: dto.description,
        organizationId: orgId,
        members: [],
      });

      return this.repo.save(team);
    }, 'TeamsService.createTeam');

  getTeams = (orgId: string) =>
    this.safeExecute(async () => {
      const teams = await this.repo
        .createQueryBuilder('team')
        .leftJoin('team.members', 'member')
        .select([
          'team.id',
          'team.name',
          'team.description',
          'team.organizationId',
          'team.createdAt',
          'team.updatedAt',
        ])
        .addSelect('COUNT(member.id)', 'memberCount')
        .where('team.organizationId = :orgId', { orgId })
        .groupBy('team.id')
        .orderBy('team.name', 'ASC')
        .getRawAndEntities();

      const { entities, raw } = teams;
      return entities.map((team, index) => ({
        ...team,
        memberCount: parseInt(raw[index]?.memberCount ?? '0', 10),
      }));
    }, 'TeamsService.getTeams');

  getTeam = (orgId: string, teamId: string) =>
    this.safeExecute(async () => {
      const team = await this.repo.findOne({
        where: { id: teamId, organizationId: orgId },
        relations: { members: { user: true } } as any,
      });
      if (!team) throw new AppError('Team not found', 404);
      return team;
    }, 'TeamsService.getTeam');

  updateTeam = (
    orgId: string,
    teamId: string,
    dto: { name?: string; description?: string },
  ) =>
    this.safeExecute(async () => {
      const team = await this.repo.findOne({
        where: { id: teamId, organizationId: orgId },
      });
      if (!team) throw new AppError('Team not found', 404);

      if (dto.name && dto.name !== team.name) {
        const duplicate = await this.repo.findOneBy({
          name: dto.name,
          organizationId: orgId,
        });
        if (duplicate) {
          throw new AppError(
            'A team with this name already exists in the organization',
            409,
          );
        }
        team.name = dto.name;
      }

      if (dto.description !== undefined) {
        team.description = dto.description;
      }

      return this.repo.save(team);
    }, 'TeamsService.updateTeam');

  deleteTeam = (orgId: string, teamId: string) =>
    this.safeExecute(async () => {
      const team = await this.repo.findOne({
        where: { id: teamId, organizationId: orgId },
      });
      if (!team) throw new AppError('Team not found', 404);
      await this.repo.remove(team);
    }, 'TeamsService.deleteTeam');

  addMember = (orgId: string, teamId: string, memberId: string) =>
    this.safeExecute(async () => {
      const team = await this.repo.findOne({
        where: { id: teamId, organizationId: orgId },
        relations: { members: true } as any,
      });
      if (!team) throw new AppError('Team not found', 404);

      const member = await this.memberRepo.findOneBy({
        id: memberId,
        organizationId: orgId,
      });
      if (!member) throw new AppError('Organization member not found', 404);

      if (team.members.some((m) => m.id === memberId)) {
        return team;
      }

      team.members.push(member);
      return this.repo.save(team);
    }, 'TeamsService.addMember');

  removeMember = (orgId: string, teamId: string, memberId: string) =>
    this.safeExecute(async () => {
      const team = await this.repo.findOne({
        where: { id: teamId, organizationId: orgId },
        relations: { members: true } as any,
      });
      if (!team) throw new AppError('Team not found', 404);

      team.members = team.members.filter((m) => m.id !== memberId);
      return this.repo.save(team);
    }, 'TeamsService.removeMember');

  getTeamMembers = (orgId: string, teamId: string) =>
    this.safeExecute(async () => {
      const team = await this.repo.findOne({
        where: { id: teamId, organizationId: orgId },
        relations: { members: { user: true } } as any,
      });
      if (!team) throw new AppError('Team not found', 404);
      return team.members;
    }, 'TeamsService.getTeamMembers');
}
