import { createAdminApi } from '../server/admin.js'
import { createAdminRpc } from '../server/database.js'
import { sendInvitationResponse } from '../server/invitations.js'

const handle = createAdminApi({ rpc: createAdminRpc(process.env.DATABASE_URL), passwordHash: process.env.ADMIN_PASSWORD_HASH })

export default async function admin(req, res) {
  await sendInvitationResponse(await handle(req), res)
}
