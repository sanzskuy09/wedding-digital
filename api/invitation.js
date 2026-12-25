import { createInvitationApi, invitationRpc, productionDetails, sendInvitationResponse } from '../server/invitations.js'

const handle = createInvitationApi({ rpc: invitationRpc, readDetails: productionDetails })

export default async function invitation(req, res) {
  await sendInvitationResponse(await handle(req), res)
}
