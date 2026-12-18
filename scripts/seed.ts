import 'dotenv/config'
import { getPayload } from 'payload'
import config from '../src/payload.config'
import { seed } from '../src/endpoints/seed'

const run = async () => {
  const payload = await getPayload({ config })
  await seed({ payload })
  process.exit(0)
}

run().catch((err) => {
  console.error('Erro ao executar seed:', err)
  process.exit(1)
})
