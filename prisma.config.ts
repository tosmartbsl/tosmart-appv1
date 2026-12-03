import { config as loadEnv } from 'dotenv'
import { defineConfig } from 'prisma/config'
import { getMigrationDatabaseUrl } from './lib/db/environment'

loadEnv({ path: '.env.development.local' })
loadEnv()

const isMigrationCommand = process.argv.includes('migrate')
const migrationUrl = process.env.DATABASE_URL_UNPOOLED

if (isMigrationCommand) {
  getMigrationDatabaseUrl()
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    // Non-migration commands do not connect; the inert URL lets validate/generate run without DB configuration.
    url: migrationUrl ?? 'postgresql://local:local@localhost:5432/local',
  },
})
