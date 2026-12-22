import config from '@payload-config'
import { getPayload } from 'payload'
import { ShopFilterControls } from './ShopFilterControls'

export async function ShopFilters() {
  const payload = await getPayload({ config })
  const { docs } = await payload.find({
    collection: 'categories',
    sort: 'title',
    depth: 0,
    pagination: false,
    select: { title: true },
    overrideAccess: false,
  })

  return <ShopFilterControls categories={docs} />
}
