# Database Migrations Guide

## Overview

This project uses **TypeORM migrations** for all schema changes. `synchronize` is disabled — all DDL changes must go through migrations.

## Commands

```bash
# Generate a migration from entity changes (compares entities vs DB)
pnpm migration:generate src/migrations/DescriptiveName

# Create an empty migration (for manual SQL / data migrations)
pnpm migration:create src/migrations/DescriptiveName

# Run all pending migrations
pnpm migration:run

# Revert the last executed migration
pnpm migration:revert

# Show migration status (which have run, which are pending)
pnpm migration:show
```

## Workflow

### 1. Making Schema Changes

1. Edit your entity file(s) in `src/modules/*/entities/`
2. Generate a migration: `pnpm migration:generate src/migrations/AddColumnToTask`
3. Review the generated file in `src/migrations/`
4. Run it locally: `pnpm migration:run`
5. Commit both the entity change and the migration file

### 2. Data Migrations

For non-DDL changes (backfilling data, renaming values):

1. Create an empty migration: `pnpm migration:create src/migrations/BackfillUserAvatars`
2. Write your `up()` and `down()` SQL manually
3. Test locally: `pnpm migration:run`
4. Commit

### 3. Reverting

```bash
pnpm migration:revert  # Reverts the LAST migration only
```

To revert multiple, run the command multiple times.

## CI/CD Integration

### Docker / Production Deploy

Add this to your Dockerfile or entrypoint script:

```dockerfile
# In Dockerfile
CMD ["sh", "-c", "node dist/config/migration-runner.js && node dist/server.js"]
```

Or in your deployment pipeline:

```yaml
# GitHub Actions / GitLab CI
steps:
  - name: Run migrations
    run: pnpm migration:run
    env:
      NODE_ENV: production
      DB_HOST: ${{ secrets.DB_HOST }}
      DB_USER: ${{ secrets.DB_USER }}
      DB_PASSWORD: ${{ secrets.DB_PASSWORD }}
      DB_NAME: ${{ secrets.DB_NAME }}
      DB_PORT: ${{ secrets.DB_PORT }}

  - name: Start server
    run: pnpm start
```

### Kubernetes

Use an **init container** to run migrations before the app container starts:

```yaml
initContainers:
  - name: migrate
    image: your-app:latest
    command: ["pnpm", "migration:run"]
    envFrom:
      - secretRef:
          name: db-credentials
```

## Best Practices

1. **Never edit a migration that has been committed and run** — create a new one instead
2. **Always write `down()` methods** — they enable safe rollback
3. **Name migrations descriptively** — `AddInvoiceCurrencyColumn` not `Migration1234`
4. **Test migrations on a copy of production data** before deploying
5. **One logical change per migration** — don't bundle unrelated schema changes
6. **Commit migrations with the corresponding entity changes** in the same PR
