import 'dotenv/config'
import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import morgan from 'morgan'
import { env } from './config/env.js'
import healthRouter from './routes/health.js'
import { errorHandler } from './middleware/errorHandler.js'

const app = express()

app.use(helmet())
app.use(cors({ origin: env.FRONTEND_URL, credentials: true }))
app.use(morgan('dev'))
app.use(express.json())

app.use('/api', healthRouter)

app.use((req, res) => {
  res.status(404).json({ error: 'Not Found', message: 'Route not found' })
})

app.use(errorHandler)

app.listen(env.PORT, () => {
  console.log(`Backend running on http://localhost:${env.PORT}`)
})
