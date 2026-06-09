import { AppDataSource } from '../../../config/data-source.js';
import {
  DashboardWidget,
  WidgetType,
} from '../entities/dashboard-widget.entity.js';
import { AppError } from '../../../common/exceptions/app-error.js';
import { BaseService } from '../../../common/base/base.service.js';

export class DashboardWidgetService extends BaseService {
  private repo = AppDataSource.getRepository(DashboardWidget);

  async listByUserAndOrg(
    userId: string,
    organizationId: string,
  ): Promise<DashboardWidget[]> {
    return this.repo.find({
      where: { userId, organizationId },
      order: { sortOrder: 'ASC' },
    });
  }

  async create(
    userId: string,
    organizationId: string,
    data: {
      widgetType: WidgetType;
      title: string;
      gridX?: number;
      gridY?: number;
      gridW?: number;
      gridH?: number;
      config?: Record<string, any>;
      isVisible?: boolean;
      sortOrder?: number;
    },
  ): Promise<DashboardWidget> {
    return this.safeExecute(async () => {
      const widget = this.repo.create({
        ...data,
        userId,
        organizationId,
      });
      return this.repo.save(widget);
    }, 'DashboardWidgetService.create');
  }

  async update(
    id: string,
    userId: string,
    organizationId: string,
    data: Partial<{
      title: string;
      gridX: number;
      gridY: number;
      gridW: number;
      gridH: number;
      config: Record<string, any>;
      isVisible: boolean;
      sortOrder: number;
    }>,
  ): Promise<DashboardWidget> {
    return this.safeExecute(async () => {
      const widget = await this.repo.findOne({
        where: { id, userId, organizationId },
      });
      if (!widget) throw new AppError('Widget not found', 404);

      Object.assign(widget, data);
      return this.repo.save(widget);
    }, 'DashboardWidgetService.update');
  }

  async delete(
    id: string,
    userId: string,
    organizationId: string,
  ): Promise<void> {
    return this.safeExecute(async () => {
      const widget = await this.repo.findOne({
        where: { id, userId, organizationId },
      });
      if (!widget) throw new AppError('Widget not found', 404);

      await this.repo.remove(widget);
    }, 'DashboardWidgetService.delete');
  }

  async updateLayout(
    userId: string,
    organizationId: string,
    layouts: Array<{
      id: string;
      gridX: number;
      gridY: number;
      gridW: number;
      gridH: number;
      sortOrder?: number;
    }>,
  ): Promise<void> {
    return this.safeExecute(async () => {
      for (const layout of layouts) {
        await this.repo.update(
          { id: layout.id, userId, organizationId },
          {
            gridX: layout.gridX,
            gridY: layout.gridY,
            gridW: layout.gridW,
            gridH: layout.gridH,
            sortOrder: layout.sortOrder,
          },
        );
      }
    }, 'DashboardWidgetService.updateLayout');
  }
}
