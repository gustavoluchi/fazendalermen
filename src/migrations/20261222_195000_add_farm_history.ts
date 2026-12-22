import type { MigrateDownArgs, MigrateUpArgs } from '@payloadcms/db-postgres'
import { farmHistory } from '../endpoints/seed/farm-history'
import { updateStory } from './helpers/updateStory'

export async function up(args: MigrateUpArgs): Promise<void> {
  await updateStory(args, farmHistory(), true, 'História de Renato Lermen')
}

export async function down(args: MigrateDownArgs): Promise<void> {
  await updateStory(args, farmHistory(), false)
}
