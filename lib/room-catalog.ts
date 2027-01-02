// One Resource represents one room or an entire accommodation unit.
export const MAX_ROOMS = 250
export const MAX_ROOM_NAME = 100
export const MAX_ROOM_GUESTS = 1000
export const MAX_ROOM_RATE = 999999.99

export type RoomSession = {
  userId?: string
  role?: string
  businessId?: string
  isSuperAdmin?: boolean
  isImpersonatingBusiness?: boolean
}

export function canManageRooms(session: RoomSession | null) {
  return Boolean(session?.businessId && session.userId &&
    (session.role === 'OWNER' || (session.role === 'SUPER_ADMIN' && session.isSuperAdmin && session.isImpersonatingBusiness)))
}

export function roomNameKey(name: string) {
  return name.normalize('NFC').trim().replace(/\s+/gu, ' ').toLocaleLowerCase('ro-RO')
}

export function validRoomRate(rate: number) {
  return Number.isFinite(rate) && rate > 0 && rate <= MAX_ROOM_RATE && Number(rate.toFixed(2)) === rate
}
