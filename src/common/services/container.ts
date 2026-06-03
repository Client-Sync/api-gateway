import { Logger } from '../logger/logger.js';

type Constructor<T = any> = new (...args: any[]) => T;

/**
 * Lightweight dependency injection container.
 *
 * Usage:
 *   // Register
 *   Container.register(EmailService);
 *   Container.registerSingleton(StripeService);
 *   Container.registerInstance(RedisClient, redisInstance);
 *
 *   // Resolve
 *   const emailService = Container.resolve(EmailService);
 */
export class Container {
  private static instances = new Map<Constructor, any>();
  private static singletons = new Set<Constructor>();
  private static factories = new Map<Constructor, () => any>();

  /**
   * Register a class for transient resolution (new instance every time).
   */
  static register<T>(target: Constructor<T>): void {
    // Just marks it as available — resolved via constructor on demand
    Logger.info(`[DI] Registered transient: ${target.name}`);
  }

  /**
   * Register a class as singleton (same instance every time).
   */
  static registerSingleton<T>(target: Constructor<T>): void {
    this.singletons.add(target);
    Logger.info(`[DI] Registered singleton: ${target.name}`);
  }

  /**
   * Register a pre-created instance.
   */
  static registerInstance<T>(target: Constructor<T>, instance: T): void {
    this.instances.set(target, instance);
    this.singletons.add(target);
    Logger.info(`[DI] Registered instance: ${target.name}`);
  }

  /**
   * Register a factory function for custom creation.
   */
  static registerFactory<T>(target: Constructor<T>, factory: () => T): void {
    this.factories.set(target, factory);
    Logger.info(`[DI] Registered factory: ${target.name}`);
  }

  /**
   * Resolve an instance.
   */
  static resolve<T>(target: Constructor<T>): T {
    // Check existing instances (singletons / registered instances)
    if (this.instances.has(target)) {
      return this.instances.get(target) as T;
    }

    // Check factories
    if (this.factories.has(target)) {
      const instance = this.factories.get(target)!() as T;
      if (this.singletons.has(target)) {
        this.instances.set(target, instance);
      }
      return instance;
    }

    // Create new instance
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

  /**
   * Check if a type is registered.
   */
  static has(target: Constructor): boolean {
    return (
      this.instances.has(target) ||
      this.singletons.has(target) ||
      this.factories.has(target)
    );
  }

  /**
   * Clear all registrations (useful for tests).
   */
  static clear(): void {
    this.instances.clear();
    this.singletons.clear();
    this.factories.clear();
  }
}
