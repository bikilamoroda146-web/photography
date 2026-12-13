import { prisma } from '../lib/prisma.js'

const SAFE_PROFILE_FIELDS = ['id', 'name', 'phone', 'avatarMediaId', 'updatedAt']

export async function getOrCreateProfile(userId) {
  let profile = await prisma.customerProfile.findUnique({
    where: { userId },
  })

  if (!profile) {
    profile = await prisma.customerProfile.create({
      data: {
        userId,
        name: '',
        phone: '',
      },
    })
  }

  return profile
}

export async function getProfile(userId) {
  const profile = await prisma.customerProfile.findUnique({
    where: { userId },
    include: { avatar: true },
  })

  if (!profile) {
    return null
  }

  return {
    id: profile.id,
    name: profile.name,
    phone: profile.phone,
    avatarMediaId: profile.avatarMediaId,
    avatarUrl: profile.avatar?.secureUrl || null,
    updatedAt: profile.updatedAt,
  }
}

export async function updateProfile(userId, { name, phone }) {
  const updateData = {}

  if (typeof name === 'string') {
    updateData.name = name.trim()
  }

  if (typeof phone === 'string') {
    updateData.phone = phone.trim()
  } else if (phone === null) {
    updateData.phone = ''
  }

  const profile = await getOrCreateProfile(userId)

  const updated = await prisma.customerProfile.update({
    where: { userId },
    data: updateData,
  })

  return {
    id: updated.id,
    name: updated.name,
    phone: updated.phone,
    avatarMediaId: updated.avatarMediaId,
    updatedAt: updated.updatedAt,
  }
}

export async function linkAvatar(userId, mediaId) {
  const profile = await getOrCreateProfile(userId)

  const updated = await prisma.customerProfile.update({
    where: { userId },
    data: { avatarMediaId: mediaId },
  })

  return {
    id: updated.id,
    avatarMediaId: updated.avatarMediaId,
    updatedAt: updated.updatedAt,
  }
}

export async function unlinkAvatar(userId) {
  const profile = await prisma.customerProfile.findUnique({
    where: { userId },
  })

  if (!profile || !profile.avatarMediaId) {
    return { avatarMediaId: null }
  }

  const updated = await prisma.customerProfile.update({
    where: { userId },
    data: { avatarMediaId: null },
  })

  return {
    id: updated.id,
    avatarMediaId: updated.avatarMediaId,
    updatedAt: updated.updatedAt,
  }
}

export { SAFE_PROFILE_FIELDS }
