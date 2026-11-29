import { HttpDetailException } from '../common/http-detail.exception'

import {
  AgentToolsService,
  AgentToolStepTrace,
  evaluateArithmetic,
  validatePublicHttpUrl,
} from './agent-tools.service'

describe('AgentToolsService', () => {
  let service: AgentToolsService

  beforeEach(() => {
    service = new AgentToolsService()
  })

  it('validates and deduplicates supported tool ids', () => {
    expect(service.validateToolIds(undefined)).toEqual([])
    expect(service.validateToolIds(['calculator', 'calculator', 'get_current_time'])).toEqual([
      'calculator',
      'get_current_time',
    ])
    expect(() => service.validateToolIds('calculator')).toThrow(HttpDetailException)
    expect(() => service.validateToolIds(['rm_rf'])).toThrow(HttpDetailException)
  })

  it('evaluates arithmetic safely without eval', () => {
    expect(evaluateArithmetic('(12 + 8) * 3 - 5 / 2')).toBe(57.5)
    expect(() => evaluateArithmetic('10 / 0')).toThrow('Division by zero')
    expect(() => evaluateArithmetic('process.exit(1)')).toThrow()
  })

  it('blocks private and loopback URLs in validatePublicHttpUrl', () => {
    expect(validatePublicHttpUrl('https://api.example.com/data').hostname).toBe('api.example.com')
    expect(() => validatePublicHttpUrl('http://localhost:8001/api')).toThrow()
    expect(() => validatePublicHttpUrl('http://127.0.0.1:5432')).toThrow()
    expect(() => validatePublicHttpUrl('http://169.254.169.254/latest')).toThrow()
    expect(() => validatePublicHttpUrl('file:///etc/passwd')).toThrow()
  })

  it('records step traces when tools are invoked', async () => {
    const trace: AgentToolStepTrace[] = []
    const [calcTool, timeTool] = service.createTools(['calculator', 'get_current_time'], trace)

    const calcOut = await calcTool!.invoke({ expression: '6 * 7' })
    expect(JSON.parse(String(calcOut))).toEqual({ expression: '6 * 7', result: 42 })

    const timeOut = await timeTool!.invoke({ timezone: 'UTC' })
    expect(JSON.parse(String(timeOut))).toMatchObject({ timezone: 'UTC' })

    expect(trace).toHaveLength(2)
    expect(trace[0]).toMatchObject({ tool: 'calculator', ok: true })
    expect(trace[1]).toMatchObject({ tool: 'get_current_time', ok: true })
  })
})
