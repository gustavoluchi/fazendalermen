import * as migration_20261218_181724_initial from './20261218_181724_initial';
import * as migration_20261218_193000_update_home_story from './20261218_193000_update_home_story';
import * as migration_20261219_022406_livestock_reservations_herd_groups from './20261219_022406_livestock_reservations_herd_groups';
import * as migration_20261222_181340_online_auctions from './20261222_181340_online_auctions';
import * as migration_20261222_184813_add_renato_story from './20261222_184813_add_renato_story';
import * as migration_20261222_193126_auction_improvements from './20261222_193126_auction_improvements';
import * as migration_20261222_195000_add_farm_history from './20261222_195000_add_farm_history';
import * as migration_20261222_210000_revise_farm_content from './20261222_210000_revise_farm_content'
import * as migration_20261222_213000_add_ga4_attribution from './20261222_213000_add_ga4_attribution'
import * as migration_20261222_220000_add_user_phone from './20261222_220000_add_user_phone'
import * as migration_20261223_150000_auction_reliability from './20261223_150000_auction_reliability'
import * as migration_20261223_160000_farm_email from './20261223_160000_farm_email'
import * as migration_20261223_180000_durable_order_notifications from './20261223_180000_durable_order_notifications'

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
    name: '20261219_022406_livestock_reservations_herd_groups',
  },
  {
    up: migration_20261222_181340_online_auctions.up,
    down: migration_20261222_181340_online_auctions.down,
    name: '20261222_181340_online_auctions',
  },
  {
    up: migration_20261222_184813_add_renato_story.up,
    down: migration_20261222_184813_add_renato_story.down,
    name: '20261222_184813_add_renato_story',
  },
  {
    up: migration_20261222_193126_auction_improvements.up,
    down: migration_20261222_193126_auction_improvements.down,
    name: '20261222_193126_auction_improvements',
  },
  {
    up: migration_20261222_195000_add_farm_history.up,
    down: migration_20261222_195000_add_farm_history.down,
    name: '20261222_195000_add_farm_history'
  },
  {
    up: migration_20261222_210000_revise_farm_content.up,
    down: migration_20261222_210000_revise_farm_content.down,
    name: '20261222_210000_revise_farm_content',
  },
  {
    up: migration_20261222_213000_add_ga4_attribution.up,
    down: migration_20261222_213000_add_ga4_attribution.down,
    name: '20261222_213000_add_ga4_attribution',
  },
  {
    up: migration_20261222_220000_add_user_phone.up,
    down: migration_20261222_220000_add_user_phone.down,
    name: '20261222_220000_add_user_phone',
  },
  {
    up: migration_20261223_150000_auction_reliability.up,
    down: migration_20261223_150000_auction_reliability.down,
    name: '20261223_150000_auction_reliability',
  },
  {
    up: migration_20261223_160000_farm_email.up,
    down: migration_20261223_160000_farm_email.down,
    name: '20261223_160000_farm_email',
  },
  {
    up: migration_20261223_180000_durable_order_notifications.up,
    down: migration_20261223_180000_durable_order_notifications.down,
    name: '20261223_180000_durable_order_notifications',
  },
]
