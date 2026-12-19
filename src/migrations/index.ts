import * as migration_20261218_181724_initial from './20261218_181724_initial';
import * as migration_20261218_193000_update_home_story from './20261218_193000_update_home_story';
import * as migration_20261219_022406_livestock_reservations_herd_groups from './20261219_022406_livestock_reservations_herd_groups';

export const migrations = [
  {
    up: migration_20261218_181724_initial.up,
    down: migration_20261218_181724_initial.down,
    name: '20261218_181724_initial',
  },
  {
    up: migration_20261218_193000_update_home_story.up,
    down: migration_20261218_193000_update_home_story.down,
    name: '20261218_193000_update_home_story',
  },
  {
    up: migration_20261219_022406_livestock_reservations_herd_groups.up,
    down: migration_20261219_022406_livestock_reservations_herd_groups.down,
    name: '20261219_022406_livestock_reservations_herd_groups'
  },
];
