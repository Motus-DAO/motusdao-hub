import { prisma } from '@/lib/prisma'
import { backfillPassportAwards } from '@/lib/passport/award'
import { syncPassportCatalog } from '@/lib/passport/catalog'

async function main() {
  const { badgesSynced } = await syncPassportCatalog()
  const awardsCreated = await backfillPassportAwards()
  console.log(
    JSON.stringify(
      {
        badgesSynced,
        awardsCreated,
        note: 'Portal Clínico reward is seeded inactive; no commercial conditions were defined.',
      },
      null,
      2
    )
  )
}

main()
  .catch((error) => {
    console.error('Passport seed failed:', error)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
