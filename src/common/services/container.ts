import { Logger } from '../logger/logger.js';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Constructor<T = any> = new (...args: any[]) => T;

export class Container {
  private static instances = new Map<Constructor, unknown>();
  private static singletons = new Set<Constructor>();
  private static factories = new Map<Constructor, () => unknown>();

  static register<T>(target: Constructor<T>): void {
    Logger.info(`[DI] Registered transient: ${target.name}`);
  }

  static registerSingleton<T>(target: Constructor<T>): void {
    this.singletons.add(target);
    Logger.info(`[DI] Registered singleton: ${target.name}`);
  }

  static registerInstance<T>(target: Constructor<T>, instance: T): void {
    this.instances.set(target, instance);
    this.singletons.add(target);
    Logger.info(`[DI] Registered instance: ${target.name}`);
  }

  static registerFactory<T>(target: Constructor<T>, factory: () => T): void {
    this.factories.set(target, factory);
    Logger.info(`[DI] Registered factory: ${target.name}`);
  }

  static resolve<T>(target: Constructor<T>): T {
    if (this.instances.has(target)) {
      return this.instances.get(target) as T;
    }

    if (this.factories.has(target)) {
      const instance = this.factories.get(target)!() as T;
      if (this.singletons.has(target)) {
        this.instances.set(target, instance);
      }
      return instance;
    }

    try {
      const instance = new target();
      if (this.singletons.has(target)) {
        this.instances.set(target, instance);
      }
      return instance;
    } catch (err) {
      Logger.error(`[DI] Failed to resolve: ${target.name}`, err);
      throw new Error(`DI: Cannot resolve ${target.name}`);
    }
  }

  static has(target: Constructor): boolean {
    return (
      this.instances.has(target) ||
      this.singletons.has(target) ||
      this.factories.has(target)
    );
  }

  static clear(): void {
    this.instances.clear();
    this.singletons.clear();
    this.factories.clear();
  }
}
