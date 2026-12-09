import { prisma } from '../lib/prisma.js'

const REFERENCE_PREFIX = 'SAMI'

const CANCELABLE_STATUSES = ['PENDING', 'CONFIRMED']

const VALID_TRANSITIONS = {
  PENDING: ['CONFIRMED', 'REJECTED', 'CANCELLED'],
  CONFIRMED: ['COMPLETED', 'CANCELLED'],
  REJECTED: [],
  CANCELLED: [],
  COMPLETED: [],
}

function generateReference() {
  const timestamp = Date.now().toString(36).toUpperCase()
  const random = Math.random().toString(36).slice(2, 8).toUpperCase()
  return `${REFERENCE_PREFIX}-${timestamp}-${random}`
}

function notFound(message = 'Booking not found') {
  const err = new Error(message)
  err.statusCode = 404
  return err
}

function badRequest(message) {
  const err = new Error(message)
  err.statusCode = 400
  return err
}

function serializeBooking(booking) {
  return {
    id: booking.id,
    reference: booking.reference,
    customerUserId: booking.customerUserId,
    preferredDate: booking.preferredDate,
    preferredTime: booking.preferredTime,
    eventAddress: booking.eventAddress,
    eventLocation: booking.eventLocation,
    guestCount: booking.guestCount,
    specialRequests: booking.specialRequests,
    status: booking.status,
    submittedAt: booking.submittedAt,
    confirmedAt: booking.confirmedAt,
    createdAt: booking.createdAt,
    updatedAt: booking.updatedAt,
    customer: booking.customer
      ? { id: booking.customer.id, email: booking.customer.email, role: booking.customer.role }
      : undefined,
    items: (booking.items || []).map((item) => ({
      id: item.id,
      serviceId: item.serviceId,
      serviceName: item.serviceName,
      serviceDescription: item.serviceDescription,
      agreedPrice: item.agreedPrice,
      currency: item.currency,
      createdAt: item.createdAt,
    })),
  }
}

export async function createBooking(customerUserId, data) {
  const {
    serviceName,
    serviceDescription,
    preferredDate,
    preferredTime,
    eventAddress,
    eventLocation,
    guestCount,
    specialRequests,
    currency = 'ETB',
  } = data

  // Retrieve service pricing from trusted database record, never frontend input
  const service = await prisma.service.findFirst({
    where: { name: serviceName, active: true },
  })

  const serviceId = service?.id ?? null
  const agreedPrice = service?.fixedPrice ?? null
  const resolvedCurrency = service?.currency ?? currency
  const resolvedDescription = serviceDescription ?? service?.description ?? ''

  const reference = generateReference()

  const booking = await prisma.$transaction(async (tx) => {
    const created = await tx.booking.create({
      data: {
        reference,
        customerUserId,
        preferredDate: new Date(preferredDate),
        preferredTime: preferredTime ?? null,
        eventAddress: eventAddress ?? '',
        eventLocation: eventLocation ?? '',
        guestCount: guestCount ?? null,
        specialRequests: specialRequests ?? null,
        status: 'PENDING',
      },
    })

    await tx.bookingItem.create({
      data: {
        bookingId: created.id,
        serviceId,
        serviceName,
        serviceDescription: resolvedDescription,
        agreedPrice,
        currency: resolvedCurrency,
      },
    })

    return tx.booking.findUnique({
      where: { id: created.id },
      include: { items: true },
    })
  })

  if (!booking) {
    throw notFound()
  }

  return serializeBooking(booking)
}

export async function listCustomerBookings(customerUserId) {
  const bookings = await prisma.booking.findMany({
    where: { customerUserId },
    include: { items: true },
    orderBy: { createdAt: 'desc' },
  })

  return bookings.map(serializeBooking)
}

export async function getCustomerBooking(customerUserId, bookingId) {
  const booking = await prisma.booking.findFirst({
    where: { id: bookingId, customerUserId },
    include: { items: true },
  })

  if (!booking) {
    return null
  }

  return serializeBooking(booking)
}

export async function cancelCustomerBooking(customerUserId, bookingId) {
  const booking = await prisma.booking.findFirst({
    where: { id: bookingId, customerUserId },
  })

  if (!booking) {
    throw notFound()
  }

  if (!CANCELABLE_STATUSES.includes(booking.status)) {
    throw badRequest(`Cannot cancel a booking in status ${booking.status}`)
  }

  const updated = await prisma.$transaction(async (tx) => {
    const updatedBooking = await tx.booking.update({
      where: { id: bookingId },
      data: { status: 'CANCELLED' },
    })

    await tx.bookingStatusHistory.create({
      data: {
        bookingId,
        status: 'CANCELLED',
        changedByUserId: customerUserId,
      },
    })

    return updatedBooking
  })

  return serializeBooking(updated)
}

export async function updateCustomerBookingDetails(customerUserId, bookingId, data) {
  const booking = await prisma.booking.findFirst({
    where: { id: bookingId, customerUserId },
  })

  if (!booking) {
    throw notFound()
  }

  if (booking.status !== 'PENDING') {
    throw badRequest('Booking details can only be updated while the booking is pending')
  }

  const updateData = {}

  if (data.preferredDate !== undefined) {
    updateData.preferredDate = new Date(data.preferredDate)
  }
  if (data.preferredTime !== undefined) {
    updateData.preferredTime = data.preferredTime ?? null
  }
  if (data.eventAddress !== undefined) {
    updateData.eventAddress = data.eventAddress
  }
  if (data.eventLocation !== undefined) {
    updateData.eventLocation = data.eventLocation
  }
  if (data.specialRequests !== undefined) {
    updateData.specialRequests = data.specialRequests ?? null
  }

  const updated = await prisma.booking.update({
    where: { id: bookingId },
    data: updateData,
    include: { items: true },
  })

  return serializeBooking(updated)
}

export async function listAllBookings() {
  const bookings = await prisma.booking.findMany({
    include: { items: true, customer: true },
    orderBy: { createdAt: 'desc' },
  })

  return bookings.map(serializeBooking)
}

export async function getBookingById(bookingId) {
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: { items: true, customer: true },
  })

  if (!booking) {
    return null
  }

  return serializeBooking(booking)
}

export async function updateBookingStatus(bookingId, status, changedByUserId) {
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
  })

  if (!booking) {
    throw notFound()
  }

  const allowed = VALID_TRANSITIONS[booking.status] || []
  if (!allowed.includes(status)) {
    throw badRequest(
      `Invalid status transition from ${booking.status} to ${status}`
    )
  }

  const updated = await prisma.$transaction(async (tx) => {
    const updatedBooking = await tx.booking.update({
      where: { id: bookingId },
      data: { status },
    })

    await tx.bookingStatusHistory.create({
      data: {
        bookingId,
        status,
        changedByUserId,
      },
    })

    return tx.booking.findUnique({
      where: { id: bookingId },
      include: { items: true },
    })
  })

  if (!updated) {
    throw notFound()
  }

  return serializeBooking(updated)
}

export async function updateBookingDetails(bookingId, data) {
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
  })

  if (!booking) {
    throw notFound()
  }

  const updateData = {}

  if (data.preferredDate !== undefined) {
    updateData.preferredDate = new Date(data.preferredDate)
  }
  if (data.preferredTime !== undefined) {
    updateData.preferredTime = data.preferredTime ?? null
  }
  if (data.eventAddress !== undefined) {
    updateData.eventAddress = data.eventAddress
  }
  if (data.eventLocation !== undefined) {
    updateData.eventLocation = data.eventLocation
  }
  if (data.guestCount !== undefined) {
    updateData.guestCount = data.guestCount ?? null
  }
  if (data.specialRequests !== undefined) {
    updateData.specialRequests = data.specialRequests ?? null
  }

  const updated = await prisma.booking.update({
    where: { id: bookingId },
    data: updateData,
    include: { items: true },
  })

  return serializeBooking(updated)
}

export { VALID_TRANSITIONS, CANCELABLE_STATUSES, generateReference, serializeBooking }
