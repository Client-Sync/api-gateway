/**
 * SCIM 2.0 — RFC 7643 / RFC 7644
 *
 * Mounted at /scim/v2 — separate from the main /api/v1 prefix.
 * Authentication: Bearer token (org-specific, generated via admin UI).
 *
 * Supported operations:
 *   GET    /ServiceProviderConfig         — capabilities
 *   GET    /ResourceTypes                 — User resource type
 *   GET    /Schemas                       — User schema
 *   GET    /Users                         — list / filter users
 *   GET    /Users/:id                     — get one user
 *   POST   /Users                         — provision (invite) user
 *   PUT    /Users/:id                     — replace (full update)
 *   PATCH  /Users/:id                     — partial update (activate/deactivate)
 *   DELETE /Users/:id                     — deprovision (suspend)
 */

import { Router, Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { AppDataSource } from '../../config/data-source.js';
import { ScimToken } from '../organization/entities/scim-token.entity.js';
import { User } from '../user/entities/user.entity.js';
import {
  OrganizationMember,
  MemberStatus,
} from '../organization/entities/organization-member.entity.js';
import { Logger } from '../../common/logger/logger.js';

const router = Router();

// ── Helpers ──────────────────────────────────────────────────────────────────

const SCIM_CONTENT_TYPE = 'application/scim+json';

function scimError(
  res: Response,
  status: number,
  detail: string,
  scimType?: string,
) {
  return res
    .status(status)
    .type(SCIM_CONTENT_TYPE)
    .json({
      schemas: ['urn:ietf:params:scim:api:messages:2.0:Error'],
      status: String(status),
      detail,
      ...(scimType ? { scimType } : {}),
    });
}

function toScimUser(user: User, member: OrganizationMember, orgId: string) {
  const [givenName = '', ...rest] = (user.name || '').split(' ');
  const familyName = rest.join(' ') || '';

  return {
    schemas: ['urn:ietf:params:scim:schemas:core:2.0:User'],
    id: member.id, // SCIM id = member id (scoped to org)
    externalId: user.id, // externalId = global user id
    userName: user.email,
    name: { formatted: user.name, givenName, familyName },
    displayName: user.name,
    emails: [{ value: user.email, type: 'work', primary: true }],
    active: member.status === MemberStatus.ACTIVE,
    meta: {
      resourceType: 'User',
      created: member.createdAt?.toISOString(),
      lastModified: member.updatedAt?.toISOString(),
      location: `/scim/v2/Users/${member.id}`,
    },
  };
}

// ── Auth middleware ───────────────────────────────────────────────────────────

async function scimAuth(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    return scimError(res, 401, 'Bearer token required');
  }

  const rawToken = authHeader.slice(7);
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

  const tokenRepo = AppDataSource.getRepository(ScimToken);
  const scimToken = await tokenRepo.findOne({
    where: { tokenHash, isActive: true },
    relations: { organization: true },
  });

  if (!scimToken) {
    return scimError(res, 401, 'Invalid or expired SCIM token');
  }

  // Update last-used timestamp (fire-and-forget)
  tokenRepo
    .update({ id: scimToken.id }, { lastUsedAt: new Date() })
    .catch(() => {});

  (req as any).scimOrgId = scimToken.organizationId;
  next();
}

// ── Routes ────────────────────────────────────────────────────────────────────

// ServiceProviderConfig — declare what we support
router.get('/ServiceProviderConfig', (_req, res) => {
  res.type(SCIM_CONTENT_TYPE).json({
    schemas: ['urn:ietf:params:scim:schemas:core:2.0:ServiceProviderConfig'],
    documentationUri: 'https://docs.clientsync.io/scim',
    patch: { supported: true },
    bulk: { supported: false, maxOperations: 0, maxPayloadSize: 0 },
    filter: { supported: true, maxResults: 200 },
    changePassword: { supported: false },
    sort: { supported: false },
    etag: { supported: false },
    authenticationSchemes: [
      {
        type: 'oauthbearertoken',
        name: 'OAuth Bearer Token',
        description: 'Authentication via org-specific Bearer token',
      },
    ],
    meta: { resourceType: 'ServiceProviderConfig' },
  });
});

router.get('/ResourceTypes', (_req, res) => {
  res.type(SCIM_CONTENT_TYPE).json({
    schemas: ['urn:ietf:params:scim:api:messages:2.0:ListResponse'],
    totalResults: 1,
    Resources: [
      {
        schemas: ['urn:ietf:params:scim:schemas:core:2.0:ResourceType'],
        id: 'User',
        name: 'User',
        endpoint: '/Users',
        schema: 'urn:ietf:params:scim:schemas:core:2.0:User',
        meta: {
          resourceType: 'ResourceType',
          location: '/scim/v2/ResourceTypes/User',
        },
      },
    ],
  });
});

router.get('/Schemas', (_req, res) => {
  res.type(SCIM_CONTENT_TYPE).json({
    schemas: ['urn:ietf:params:scim:api:messages:2.0:ListResponse'],
    totalResults: 1,
    Resources: [
      {
        id: 'urn:ietf:params:scim:schemas:core:2.0:User',
        name: 'User',
        description: 'User Account',
        attributes: [
          {
            name: 'userName',
            type: 'string',
            required: true,
            uniqueness: 'global',
          },
          {
            name: 'name',
            type: 'complex',
            subAttributes: [
              { name: 'formatted', type: 'string' },
              { name: 'givenName', type: 'string' },
              { name: 'familyName', type: 'string' },
            ],
          },
          { name: 'emails', type: 'complex', multiValued: true },
          { name: 'active', type: 'boolean' },
          { name: 'displayName', type: 'string' },
        ],
      },
    ],
  });
});

// All /Users routes require SCIM auth
router.use('/Users', scimAuth);

// GET /Users — list with optional filter
router.get('/Users', async (req: Request, res: Response) => {
  const orgId = (req as any).scimOrgId as string;
  const memberRepo = AppDataSource.getRepository(OrganizationMember);
  const userRepo = AppDataSource.getRepository(User);

  const startIndex = parseInt((req.query.startIndex as string) || '1', 10);
  const count = Math.min(
    parseInt((req.query.count as string) || '100', 10),
    200,
  );
  const filter = req.query.filter as string | undefined;

  try {
    let members = await memberRepo.find({
      where: { organizationId: orgId },
      relations: { user: true } as any,
      skip: startIndex - 1,
      take: count,
    });

    // Apply simple filter: userName eq "email" or externalId eq "id"
    if (filter) {
      const emailMatch = filter.match(/userName\s+eq\s+"([^"]+)"/i);
      const idMatch = filter.match(/externalId\s+eq\s+"([^"]+)"/i);

      if (emailMatch?.[1]) {
        const email = emailMatch[1];
        members = members.filter((m: any) => m.user?.email === email);
      } else if (idMatch?.[1]) {
        const id = idMatch[1];
        members = members.filter((m: any) => m.user?.id === id);
      }
    }

    const total = await memberRepo.count({ where: { organizationId: orgId } });

    return res.type(SCIM_CONTENT_TYPE).json({
      schemas: ['urn:ietf:params:scim:api:messages:2.0:ListResponse'],
      totalResults: total,
      startIndex,
      itemsPerPage: members.length,
      Resources: members.map((m: any) => toScimUser(m.user, m, orgId)),
    });
  } catch (err) {
    Logger.error('[SCIM] GET /Users error', err);
    return scimError(res, 500, 'Internal error');
  }
});

// GET /Users/:id
router.get('/Users/:id', async (req: Request, res: Response) => {
  const orgId = (req as any).scimOrgId as string;
  const memberRepo = AppDataSource.getRepository(OrganizationMember);

  try {
    const member = await memberRepo.findOne({
      where: { id: req.params.id as string, organizationId: orgId },
      relations: { user: true } as any,
    });

    if (!member) return scimError(res, 404, 'User not found', 'noTarget');

    return res
      .type(SCIM_CONTENT_TYPE)
      .json(toScimUser((member as any).user, member, orgId));
  } catch (err) {
    Logger.error('[SCIM] GET /Users/:id error', err);
    return scimError(res, 500, 'Internal error');
  }
});

// POST /Users — provision (invite or add existing user to org)
router.post('/Users', async (req: Request, res: Response) => {
  const orgId = (req as any).scimOrgId as string;
  const userRepo = AppDataSource.getRepository(User);
  const memberRepo = AppDataSource.getRepository(OrganizationMember);

  try {
    const { userName, name, active = true, externalId } = req.body;
    const email = userName || req.body.emails?.[0]?.value;

    if (!email)
      return scimError(
        res,
        400,
        'userName (email) is required',
        'invalidValue',
      );

    // Find or register user
    let user = await userRepo.findOne({ where: { email } });

    if (!user) {
      // Create a provisioned (unverified) user — IdP manages credentials
      const displayName =
        name?.formatted ||
        [name?.givenName, name?.familyName].filter(Boolean).join(' ') ||
        email.split('@')[0];

      user = userRepo.create({
        name: displayName,
        email,
        password: crypto.randomBytes(32).toString('hex'), // unusable placeholder
        isEmailVerified: true, // IdP-provisioned users skip email verification
      });
      await userRepo.save(user);
    }

    // Check if already a member
    let member = await memberRepo.findOne({
      where: { userId: user.id, organizationId: orgId },
    });

    if (!member) {
      member = memberRepo.create({
        userId: user.id,
        organizationId: orgId,
        status: active ? MemberStatus.ACTIVE : MemberStatus.SUSPENDED,
      });
      await memberRepo.save(member);

      // Assign default Member role
      try {
        const { Role } =
          await import('../organization/entities/role.entity.js');
        const { UserRole } =
          await import('../organization/entities/user-role.entity.js');
        const defaultRole = await AppDataSource.getRepository(Role).findOne({
          where: { name: 'Member', organizationId: orgId },
        });
        if (defaultRole) {
          const userRole = AppDataSource.getRepository(UserRole).create({
            memberId: member.id,
            roleId: defaultRole.id,
          });
          await AppDataSource.getRepository(UserRole).save(userRole);
        }
      } catch {
        /* role assignment is best-effort */
      }
    } else {
      // Update active status
      member.status = active ? MemberStatus.ACTIVE : MemberStatus.SUSPENDED;
      await memberRepo.save(member);
    }

    const updatedMember = await memberRepo.findOne({
      where: { id: member.id },
      relations: { user: true } as any,
    });

    return res
      .status(201)
      .type(SCIM_CONTENT_TYPE)
      .json(toScimUser((updatedMember as any).user, updatedMember!, orgId));
  } catch (err) {
    Logger.error('[SCIM] POST /Users error', err);
    return scimError(res, 500, 'Internal error');
  }
});

// PUT /Users/:id — full replace (typically name/email update)
router.put('/Users/:id', async (req: Request, res: Response) => {
  const orgId = (req as any).scimOrgId as string;
  const memberRepo = AppDataSource.getRepository(OrganizationMember);
  const userRepo = AppDataSource.getRepository(User);

  try {
    const member = await memberRepo.findOne({
      where: { id: req.params.id as string, organizationId: orgId },
      relations: { user: true } as any,
    });
    if (!member) return scimError(res, 404, 'User not found', 'noTarget');

    const user: any = (member as any).user;
    const { name, active, userName } = req.body;

    if (name?.formatted) user.name = name.formatted;
    else if (name?.givenName || name?.familyName) {
      user.name = [name.givenName, name.familyName].filter(Boolean).join(' ');
    }
    if (userName) user.email = userName;
    await userRepo.save(user);

    if (active !== undefined) {
      member.status = active ? MemberStatus.ACTIVE : MemberStatus.SUSPENDED;
      await memberRepo.save(member);
    }

    return res.type(SCIM_CONTENT_TYPE).json(toScimUser(user, member, orgId));
  } catch (err) {
    Logger.error('[SCIM] PUT /Users/:id error', err);
    return scimError(res, 500, 'Internal error');
  }
});

// PATCH /Users/:id — partial update (most commonly used to deactivate)
router.patch('/Users/:id', async (req: Request, res: Response) => {
  const orgId = (req as any).scimOrgId as string;
  const memberRepo = AppDataSource.getRepository(OrganizationMember);
  const userRepo = AppDataSource.getRepository(User);

  try {
    const member = await memberRepo.findOne({
      where: { id: req.params.id as string, organizationId: orgId },
      relations: { user: true } as any,
    });
    if (!member) return scimError(res, 404, 'User not found', 'noTarget');

    const user: any = (member as any).user;
    const operations: Array<{ op: string; path?: string; value: any }> =
      req.body.Operations ?? [];

    for (const op of operations) {
      const operation = op.op?.toLowerCase();
      const path = op.path?.toLowerCase();
      const value = op.value;

      if (operation === 'replace') {
        // Replace by path e.g. {"op":"replace","path":"active","value":false}
        if (path === 'active') {
          member.status = value ? MemberStatus.ACTIVE : MemberStatus.SUSPENDED;
        } else if (path === 'name.formatted' || path === 'displayname') {
          user.name = value;
        }
        // Replace by value object e.g. {"op":"replace","value":{"active":false}}
        if (!path && typeof value === 'object') {
          if (value.active !== undefined) {
            member.status = value.active
              ? MemberStatus.ACTIVE
              : MemberStatus.SUSPENDED;
          }
          if (value.displayName) user.name = value.displayName;
        }
      }
    }

    await Promise.all([memberRepo.save(member), userRepo.save(user)]);

    return res.type(SCIM_CONTENT_TYPE).json(toScimUser(user, member, orgId));
  } catch (err) {
    Logger.error('[SCIM] PATCH /Users/:id error', err);
    return scimError(res, 500, 'Internal error');
  }
});

// DELETE /Users/:id — deprovision (suspend, not hard-delete — preserves data)
router.delete('/Users/:id', async (req: Request, res: Response) => {
  const orgId = (req as any).scimOrgId as string;
  const memberRepo = AppDataSource.getRepository(OrganizationMember);

  try {
    const member = await memberRepo.findOne({
      where: { id: req.params.id as string, organizationId: orgId },
    });
    if (!member) return scimError(res, 404, 'User not found', 'noTarget');

    // SCIM delete = suspend, not hard delete. Preserves audit trail and task assignments.
    member.status = MemberStatus.SUSPENDED;
    await memberRepo.save(member);

    return res.status(204).send();
  } catch (err) {
    Logger.error('[SCIM] DELETE /Users/:id error', err);
    return scimError(res, 500, 'Internal error');
  }
});

export default router;
