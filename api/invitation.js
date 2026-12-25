import { createInvitationApi, productionDetails, sendInvitationResponse } from '../server/invitations.js'
import { createInvitationRpc } from '../server/database.js'

const handle = createInvitationApi({ rpc: createInvitationRpc(process.env.DATABASE_URL), readDetails: productionDetails })

export default async function invitation(req, res) {
  await sendInvitationResponse(await handle(req), res)
}
