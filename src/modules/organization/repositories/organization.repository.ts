import { IsNull } from 'typeorm';
import { AppDataSource } from '../../../config/data-source.js';
import { Organization } from '../entities/organization.entity.js';
import { OrganizationMember } from '../entities/organization-member.entity.js';

export class OrganizationRepository {
  private orgRepo = AppDataSource.getRepository(Organization);
  private memberRepo = AppDataSource.getRepository(OrganizationMember);

  async createOrg(data: {
    name: string;
    slug: string;
    description?: string;
  }): Promise<Organization> {
    const org = this.orgRepo.create(data);
    return this.orgRepo.save(org);
  }

  async findOrgById(id: string): Promise<Organization | null> {
    return this.orgRepo.findOne({ where: { id } });
  }

  async findOrgBySlug(slug: string): Promise<Organization | null> {
    return this.orgRepo.findOne({ where: { slug } });
  }

  async findUserOrgs(userId: string): Promise<Organization[]> {
    const memberships = await this.memberRepo.find({
      where: { userId, deletedAt: IsNull() },
      relations: {
        organization: true,
      } as any,
    });
    return memberships.map((m) => m.organization);
  }

  async updateOrg(
    id: string,
    data: Partial<Organization>,
  ): Promise<Organization | null> {
    await this.orgRepo.update(id, data as any);
    return this.findOrgById(id);
  }

  async deleteOrg(id: string): Promise<void> {
    await this.orgRepo.softDelete(id);
  }

  async addMember(data: {
    userId: string;
    organizationId: string;
  }): Promise<OrganizationMember> {
    const member = this.memberRepo.create(data);
    return this.memberRepo.save(member);
  }

  async findMember(
    userId: string,
    organizationId: string,
  ): Promise<OrganizationMember | null> {
    return this.memberRepo.findOne({
      where: { userId, organizationId, deletedAt: IsNull() },
      relations: {
        user: true,
        roles: {
          role: {
            permissions: true,
          },
        },
      } as any,
    });
  }

  async findMemberById(id: string): Promise<OrganizationMember | null> {
    return this.memberRepo.findOne({
      where: { id, deletedAt: IsNull() },
      relations: {
        user: true,
        roles: {
          role: {
            permissions: true,
          },
        },
      } as any,
    });
  }

  async findOrgMembers(organizationId: string): Promise<OrganizationMember[]> {
    return this.memberRepo.find({
      where: { organizationId, deletedAt: IsNull() },
      relations: {
        user: true,
        roles: {
          role: {
            permissions: true,
          },
        },
      } as any,
      order: { createdAt: 'ASC' },
    });
  }

  async removeMember(id: string): Promise<void> {
    await this.memberRepo.softDelete(id);
  }

  async findOwner(organizationId: string): Promise<OrganizationMember | null> {
    return this.memberRepo.findOne({
      where: {
        organizationId,
        deletedAt: IsNull(),
        roles: { role: { name: 'Owner' } },
      },
      relations: {
        user: true,
        roles: {
          role: true,
        },
      } as any,
    });
  }
}
