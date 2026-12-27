import { createServer } from 'node:http'
import { workoutApi } from './api.ts'

createServer(workoutApi(process.env.OPENAI_API_KEY)).listen(8787, '127.0.0.1', () => {
  console.log('Rolli-API läuft auf http://127.0.0.1:8787')
})
