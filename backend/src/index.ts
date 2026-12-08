// A importação de env DEVE vir primeiro: valida as variáveis de ambiente
// e aborta o processo (exit 1) se alguma obrigatória estiver ausente.
import { env } from './config/env'

import express from 'express'
import helmet from 'helmet'
import cors from 'cors'
import './types' // declaration merging de req.user
import { routes } from './routes'
import { errorHandler, notFoundHandler } from './middlewares/errorHandler'

const app = express()

app.disable('x-powered-by')
app.use(helmet())
app.use(cors({ origin: env.CORS_ORIGIN }))
app.use(express.json({ limit: '1mb' }))

app.use(routes)

app.use(notFoundHandler)
app.use(errorHandler)

app.listen(env.PORT, () => {
  console.log(`[Conexão RH · backend] ouvindo em http://localhost:${env.PORT} (CORS: ${env.CORS_ORIGIN})`)
})
