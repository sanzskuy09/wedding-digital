export function closesAt(deadline) {
  return deadline ? Date.parse(`${deadline}T17:00:00Z`) : Infinity
}

export function deadlineLabel(deadline) {
  return deadline ? new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${deadline}T00:00:00Z`)) : ''
}
