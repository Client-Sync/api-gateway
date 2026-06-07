import { AppDataSource } from '../../../config/data-source.js';
import {
  CustomField,
  CustomFieldType,
} from '../entities/custom-field.entity.js';
import { CustomFieldValue } from '../entities/custom-field-value.entity.js';
import { Task } from '../entities/task.entity.js';
import { BaseService } from '../../../common/base/base.service.js';
import { IsNull } from 'typeorm';

export class CustomFieldService extends BaseService {
  private fieldRepo = AppDataSource.getRepository(CustomField);
  private valueRepo = AppDataSource.getRepository(CustomFieldValue);
  private taskRepo = AppDataSource.getRepository(Task);

  async listByProject(projectId: string, organizationId: string) {
    return this.fieldRepo.find({
      where: [
        { projectId, organizationId },
        { projectId: IsNull(), organizationId },
      ],
      order: { name: 'ASC' },
    });
  }

  async create(data: {
    name: string;
    type: CustomFieldType;
    options?: string[];
    projectId?: string;
    organizationId: string;
  }) {
    return this.safeExecute(async () => {
      // Normalize frontend alias: DROPDOWN is stored as SELECT in the database
      if ((data.type as string) === 'DROPDOWN') {
        data.type = CustomFieldType.SELECT;
      }
      const field = this.fieldRepo.create(data);
      return this.fieldRepo.save(field);
    }, 'CustomFieldService.create');
  }

  async update(
    id: string,
    organizationId: string,
    data: { name?: string; type?: CustomFieldType; options?: string[] },
  ) {
    return this.safeExecute(async () => {
      // Normalize frontend alias: DROPDOWN is stored as SELECT in the database
      if ((data.type as string) === 'DROPDOWN') {
        data.type = CustomFieldType.SELECT;
      }
      const field = await this.fieldRepo.findOne({
        where: { id, organizationId },
      });
      if (!field) throw new Error('Custom field not found');
      await this.fieldRepo.update({ id, organizationId }, data);
      return this.fieldRepo.findOne({ where: { id } });
    }, 'CustomFieldService.update');
  }

  async delete(id: string, organizationId: string) {
    return this.safeExecute(async () => {
      const field = await this.fieldRepo.findOne({
        where: { id, organizationId },
      });
      if (!field) throw new Error('Custom field not found');
      await this.fieldRepo.delete({ id, organizationId });
      return true;
    }, 'CustomFieldService.delete');
  }

  async getValuesForTask(taskId: string, organizationId: string) {
    return this.valueRepo.find({
      where: { taskId, organizationId },
      relations: {
        customField: true,
      } as any,
    });
  }

  async updateValues(
    taskId: string,
    organizationId: string,
    values: { [customFieldId: string]: string },
  ) {
    return this.safeExecute(async () => {
      const task = await this.taskRepo.findOne({
        where: { id: taskId, organizationId },
      });
      if (!task) throw new Error('Task not found');

      const results = [];
      for (const [customFieldId, val] of Object.entries(values)) {
        // Validate custom field exists and is available
        const field = await this.fieldRepo.findOne({
          where: [
            { id: customFieldId, projectId: task.projectId, organizationId },
            { id: customFieldId, projectId: IsNull(), organizationId },
          ],
        });

        if (!field) {
          throw new Error(
            `Custom field ${customFieldId} is not available for this task`,
          );
        }

        // Validate select field options if applicable
        if (
          field.type === CustomFieldType.SELECT &&
          field.options &&
          field.options.length > 0 &&
          val
        ) {
          if (!field.options.includes(val)) {
            throw new Error(
              `Value "${val}" is not a valid option for custom field ${field.name}`,
            );
          }
        }

        // Find or create value
        let valueObj = await this.valueRepo.findOne({
          where: { taskId, customFieldId, organizationId },
        });

        if (valueObj) {
          valueObj.value = val;
        } else {
          valueObj = this.valueRepo.create({
            taskId,
            customFieldId,
            value: val,
            organizationId,
          });
        }

        results.push(await this.valueRepo.save(valueObj));
      }

      return results;
    }, 'CustomFieldService.updateValues');
  }
}
