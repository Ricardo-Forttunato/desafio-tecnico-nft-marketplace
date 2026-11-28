import { delay, http, HttpResponse } from 'msw'

type Mode = 'normal' | 'slow' | 'offline' | 'http400' | 'http500' | 'out-of-order' | 'timeout' | 'invalid-response'
type Scenario = { mode: Mode; path: string }
const key = 'kurio:scenario:network:v1'
const modes: Mode[] = ['normal', 'slow', 'offline', 'http400', 'http500', 'out-of-order', 'timeout', 'invalid-response']
let sequence = 0
let generation = 0

export function resetNetworkScenario() { generation++; sequence = 0 }

export const scenarioHandlers = [
  http.post('/api/__mock/scenario', async ({ request }) => {
    let input: Partial<Scenario>
    try { input = await request.json() as Partial<Scenario> } catch { return HttpResponse.json({ message: 'Cenário inválido.' }, { status: 400 }) }
    if (!input || !modes.includes(input.mode as Mode) || (input.path !== undefined && (typeof input.path !== 'string' || !/^\/api\/(?!__mock(?:\/|$))[a-z0-9/-]+$/i.test(input.path)))) return HttpResponse.json({ message: 'Cenário inválido.' }, { status: 422 })
    const scenario: Scenario = { mode: input.mode as Mode, path: input.path ?? '/api/nfts' }
    localStorage.setItem(key, JSON.stringify(scenario))
    sequence = 0
    return HttpResponse.json(scenario)
  }),
  http.all('/api/*', async ({ request }) => {
    let scenario: Scenario | null = null
    try { scenario = JSON.parse(localStorage.getItem(key) ?? 'null') as Scenario | null } catch { /* ignore invalid state */ }
    if (!scenario || new URL(request.url).pathname !== scenario.path || scenario.mode === 'normal') return
    const started = generation
    if (scenario.mode === 'offline') return HttpResponse.error()
    if (scenario.mode === 'invalid-response') return new HttpResponse('<!doctype html><html><body>Resposta inesperada</body></html>', { status: 200, headers: { 'Content-Type': 'text/html' } })
    if (scenario.mode === 'http400' || scenario.mode === 'http500') return HttpResponse.json({ message: 'Falha simulada.' }, { status: scenario.mode === 'http400' ? 400 : 503 })
    if (scenario.mode === 'slow') await delay(2000)
    if (scenario.mode === 'timeout') await delay(11000)
    if (scenario.mode === 'out-of-order') await delay(sequence++ % 2 === 0 ? 2000 : 50)
    if (started !== generation) return HttpResponse.json({ message: 'Cenário reiniciado.' }, { status: 409 })
  }),
]
