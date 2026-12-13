import { prisma } from '../lib/prisma.js'

const DEFAULT_SETTINGS = {
  emailNotifications: true,
  smsNotifications: false,
}

export async function getOrCreateSettings(userId) {
  let settings = await prisma.customerSettings.findUnique({
    where: { userId },
  })

  if (!settings) {
    settings = await prisma.customerSettings.create({
      data: {
        userId,
        emailNotifications: DEFAULT_SETTINGS.emailNotifications,
        smsNotifications: DEFAULT_SETTINGS.smsNotifications,
      },
    })
  }

  return settings
}

export async function getSettings(userId) {
  const settings = await prisma.customerSettings.findUnique({
    where: { userId },
  })

  if (!settings) {
    return { ...DEFAULT_SETTINGS }
  }

  return {
    emailNotifications: settings.emailNotifications,
    smsNotifications: settings.smsNotifications,
  }
}

export async function updateSettings(userId, { emailNotifications, smsNotifications }) {
  const updateData = {}

  if (typeof emailNotifications === 'boolean') {
    updateData.emailNotifications = emailNotifications
  }

  if (typeof smsNotifications === 'boolean') {
    updateData.smsNotifications = smsNotifications
  }

  if (Object.keys(updateData).length === 0) {
    const settings = await getOrCreateSettings(userId)
    return {
      emailNotifications: settings.emailNotifications,
      smsNotifications: settings.smsNotifications,
    }
  }

  await getOrCreateSettings(userId)

  const updated = await prisma.customerSettings.update({
    where: { userId },
    data: updateData,
  })

  return {
    emailNotifications: updated.emailNotifications,
    smsNotifications: updated.smsNotifications,
  }
}

export { DEFAULT_SETTINGS }
