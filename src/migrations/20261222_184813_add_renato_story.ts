import type { MigrateDownArgs, MigrateUpArgs } from '@payloadcms/db-postgres'
import { renatoStory } from '../endpoints/seed/renato-story'
import { updateStory } from './helpers/updateStory'

export async function up(args: MigrateUpArgs): Promise<void> {
  await updateStory(args, renatoStory(), true)
}

export async function down(args: MigrateDownArgs): Promise<void> {
  await updateStory(args, renatoStory(), false)
}
