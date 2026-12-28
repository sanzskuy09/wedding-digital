import { hashPassword } from '../server/password.js'

let password = ''
for await (const chunk of process.stdin) password += chunk
if (!password) process.exit(1)
console.log(await hashPassword(password))
