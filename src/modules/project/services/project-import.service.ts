import { AppDataSource } from '../../../config/data-source.js';
import { Project } from '../entities/project.entity.js';
import { Task } from '../entities/task.entity.js';
import { Logger } from '../../../common/logger/logger.js';
import { AppError } from '../../../common/exceptions/app-error.js';

interface ImportedProject {
  name: string;
  description?: string;
  tasks: ImportedTask[];
}

interface ImportedTask {
  name: string;
  description?: string;
  status: string;
  priority?: string;
  dueDate?: string;
  assigneeEmail?: string;
  labels?: string[];
}

interface ImportResult {
  projectsCreated: number;
  tasksCreated: number;
  warnings: string[];
}

export class ProjectImportService {
  private projectRepo = AppDataSource.getRepository(Project);
  private taskRepo = AppDataSource.getRepository(Task);

  async importFromJira(
    organizationId: string,
    userId: string,
    jiraData: any,
  ): Promise<ImportResult> {
    const warnings: string[] = [];
    let projectsCreated = 0;
    let tasksCreated = 0;

    const jiraProjects = jiraData.projects || [jiraData];

    for (const jp of jiraProjects) {
      try {
        const project = this.projectRepo.create({
          name: jp.name || jp.key || 'Imported Project',
          description:
            jp.description || `Imported from Jira (${jp.key || 'unknown'})`,
          organizationId,
          createdById: userId,
        } as any);
        const savedProject = (await this.projectRepo.save(
          project,
        )) as any as Project;
        projectsCreated++;

        const issues = jp.issues || jp.tasks || [];
        for (const issue of issues) {
          try {
            const task = this.taskRepo.create({
              name:
                issue.summary ||
                issue.fields?.summary ||
                issue.name ||
                'Untitled',
              description: issue.description || issue.fields?.description || '',
              status: this.mapJiraStatus(
                issue.status || issue.fields?.status?.name,
              ),
              priority: this.mapJiraPriority(
                issue.priority || issue.fields?.priority?.name,
              ),
              projectId: savedProject.id,
              organizationId,
            } as any);
            await this.taskRepo.save(task);
            tasksCreated++;
          } catch (err) {
            warnings.push(
              `Failed to import issue: ${issue.key || issue.summary || 'unknown'}`,
            );
          }
        }
      } catch (err) {
        warnings.push(
          `Failed to import project: ${jp.name || jp.key || 'unknown'}`,
        );
      }
    }

    Logger.info(
      `[Import] Jira import: ${projectsCreated} projects, ${tasksCreated} tasks`,
    );
    return { projectsCreated, tasksCreated, warnings };
  }

  /**
   * Import from Trello JSON export.
   */
  async importFromTrello(
    organizationId: string,
    userId: string,
    trelloData: any,
  ): Promise<ImportResult> {
    const warnings: string[] = [];
    let projectsCreated = 0;
    let tasksCreated = 0;

    // Trello export is one board = one project
    const boardName = trelloData.name || 'Imported Trello Board';
    const project = this.projectRepo.create({
      name: boardName,
      description: trelloData.desc || `Imported from Trello`,
      organizationId,
      createdById: userId,
    } as any);
    const savedProject = (await this.projectRepo.save(
      project,
    )) as any as Project;
    projectsCreated++;

    // Map lists to status columns
    const listMap = new Map<string, string>();
    for (const list of trelloData.lists || []) {
      listMap.set(list.id, list.name);
    }

    for (const card of trelloData.cards || []) {
      if (card.closed) continue; // Skip archived cards
      try {
        const listName = listMap.get(card.idList) || '';
        const task = this.taskRepo.create({
          name: card.name || 'Untitled',
          description: card.desc || '',
          status: this.mapTrelloListToStatus(listName),
          priority: 'MEDIUM',
          projectId: savedProject.id,
          organizationId,
          dueDate: card.due ? new Date(card.due) : undefined,
        } as any);
        await this.taskRepo.save(task);
        tasksCreated++;
      } catch (err) {
        warnings.push(`Failed to import card: ${card.name || 'unknown'}`);
      }
    }

    Logger.info(
      `[Import] Trello import: ${projectsCreated} projects, ${tasksCreated} tasks`,
    );
    return { projectsCreated, tasksCreated, warnings };
  }

  /**
   * Import from CSV data (pre-parsed as array of objects).
   */
  async importFromCsv(
    organizationId: string,
    userId: string,
    projectName: string,
    rows: Array<Record<string, string>>,
  ): Promise<ImportResult> {
    const warnings: string[] = [];
    let tasksCreated = 0;

    const project = this.projectRepo.create({
      name: projectName,
      description: 'Imported from CSV',
      organizationId,
      createdById: userId,
    } as any);
    const savedProject = (await this.projectRepo.save(
      project,
    )) as any as Project;

    for (const row of rows) {
      try {
        const name =
          row.name ||
          row.title ||
          row.summary ||
          row.Name ||
          row.Title ||
          row.Summary;
        if (!name) {
          warnings.push(`Skipped row without name/title/summary`);
          continue;
        }

        const task = this.taskRepo.create({
          name,
          description: row.description || row.Description || '',
          status: this.normalizeStatus(row.status || row.Status || 'TODO'),
          priority: this.normalizePriority(
            row.priority || row.Priority || 'MEDIUM',
          ),
          projectId: savedProject.id,
          organizationId,
        } as any);
        await this.taskRepo.save(task);
        tasksCreated++;
      } catch (err) {
        warnings.push(
          `Failed to import row: ${JSON.stringify(row).substring(0, 100)}`,
        );
      }
    }

    Logger.info(`[Import] CSV import: 1 project, ${tasksCreated} tasks`);
    return { projectsCreated: 1, tasksCreated, warnings };
  }

  // ─── Status & Priority Mapping ───

  private mapJiraStatus(status?: string): string {
    if (!status) return 'TODO';
    const s = status.toLowerCase();
    if (s.includes('done') || s.includes('closed') || s.includes('resolved'))
      return 'DONE';
    if (s.includes('progress') || s.includes('active')) return 'IN_PROGRESS';
    if (s.includes('review') || s.includes('testing')) return 'IN_REVIEW';
    return 'TODO';
  }

  private mapJiraPriority(priority?: string): string {
    if (!priority) return 'MEDIUM';
    const p = priority.toLowerCase();
    if (
      p.includes('highest') ||
      p.includes('blocker') ||
      p.includes('critical')
    )
      return 'URGENT';
    if (p.includes('high')) return 'HIGH';
    if (p.includes('low') || p.includes('minor')) return 'LOW';
    if (p.includes('lowest') || p.includes('trivial')) return 'NONE';
    return 'MEDIUM';
  }

  private mapTrelloListToStatus(listName: string): string {
    const l = listName.toLowerCase();
    if (l.includes('done') || l.includes('complete') || l.includes('finished'))
      return 'DONE';
    if (l.includes('doing') || l.includes('progress') || l.includes('active'))
      return 'IN_PROGRESS';
    if (l.includes('review') || l.includes('testing') || l.includes('qa'))
      return 'IN_REVIEW';
    return 'TODO';
  }

  private normalizeStatus(status: string): string {
    const s = status.toUpperCase().replace(/[\s-]+/g, '_');
    const valid = [
      'TODO',
      'IN_PROGRESS',
      'IN_REVIEW',
      'DONE',
      'CANCELLED',
      'BACKLOG',
    ];
    return valid.includes(s) ? s : 'TODO';
  }

  private normalizePriority(priority: string): string {
    const p = priority.toUpperCase();
    const valid = ['NONE', 'LOW', 'MEDIUM', 'HIGH', 'URGENT'];
    return valid.includes(p) ? p : 'MEDIUM';
  }
}
