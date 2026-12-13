import 'dotenv/config'
import express from 'express'
import helmet from 'helmet'
import morgan from 'morgan'
import { env } from './config/env.js'
import { corsMiddleware } from './config/cors.js'
import { validateOrigin } from './middleware/originValidation.js'
import healthRouter from './routes/health.js'
import authRouter from './routes/auth.js'
import customerRouter from './routes/customer.js'
import bookingRouter from './routes/booking.js'
import serviceRouter from './routes/service.js'
import portfolioRouter from './routes/portfolio.js'
import adminCustomersRouter from './routes/adminCustomers.js'
import { errorHandler } from './middleware/errorHandler.js'

export function createApp(testRoutes = null) {
  const app = express()

  app.use(helmet())
  app.use(corsMiddleware)
  app.use(morgan('dev'))
  app.use(express.json())
  app.use(validateOrigin)

  app.use('/api', healthRouter)
  app.use('/api/auth', authRouter)
  app.use('/api/customer', customerRouter)
  app.use('/api', bookingRouter)
  app.use('/api', serviceRouter)
  app.use('/api', portfolioRouter)
  app.use('/api', adminCustomersRouter)

  if (testRoutes) {
    app.use('/api/test', testRoutes)
  }

  app.use((req, res) => {
    res.status(404).json({ error: 'Not Found', message: 'Route not found' })
  })

  app.use(errorHandler)

  return app
}

const app = createApp()

export default app