import { HttpDetailException } from '../common/http-detail.exception'
import { Prisma } from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'

import { CustomToolsService } from './tools.service'

describe('CustomToolsService', () => {
  const prisma = {
    customTool: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      deleteMany: jest.fn(),
    },
  }

  let service: CustomToolsService

  beforeEach(() => {
    jest.clearAllMocks()
    service = new CustomToolsService(prisma as unknown as PrismaService)
  })

  it('creates a public HTTP custom tool and normalizes input schema', async () => {
    const now = new Date('2026-11-28T10:00:00.000Z')
    prisma.customTool.create.mockResolvedValue({
      id: 'tool-1',
      owner_id: 'user-1',
      name: 'lookup_order',
      description: 'Fetch order details',
      kind: 'http',
      input_schema: {
        type: 'object',
        properties: { order_id: { type: 'string' } },
        required: ['order_id'],
        additionalProperties: false,
      },
      config: {
        url: 'https://api.example.com/orders/{{order_id}}',
        method: 'GET',
      },
      created_at: now,
      updated_at: now,
    })

    const created = await service.createForOwner('user-1', {
      name: ' lookup_order ',
      description: ' Fetch order details ',
      input_schema: {
        properties: { order_id: { type: 'string' } },
        required: ['order_id'],
      },
      config: {
        url: 'https://api.example.com/orders/{{order_id}}',
        method: 'GET',
      },
    })

    expect(prisma.customTool.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        owner_id: 'user-1',
        name: 'lookup_order',
        description: 'Fetch order details',
        kind: 'http',
        input_schema: {
          type: 'object',
          properties: { order_id: { type: 'string' } },
          required: ['order_id'],
          additionalProperties: false,
        },
      }),
    })
    expect(created).toMatchObject({
      id: 'tool-1',
      name: 'lookup_order',
      created_at: '2026-11-28T10:00:00.000Z',
    })
  })

  it('rejects private/loopback URLs during creation', async () => {
    await expect(
      service.createForOwner('user-1', {
        name: 'internal_probe',
        description: 'Should fail SSRF check',
        input_schema: {},
        config: {
          url: 'http://127.0.0.1:8080/internal/{{id}}',
          method: 'GET',
        },
      }),
    ).rejects.toThrow(HttpDetailException)
    expect(prisma.customTool.create).not.toHaveBeenCalled()
  })

  it('maps unique name violations to 409 conflict', async () => {
    prisma.customTool.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Duplicate', {
        code: 'P2002',
        clientVersion: '7.0.0',
      }),
    )

    await expect(
      service.createForOwner('user-1', {
        name: 'lookup_order',
        description: 'Duplicate',
        input_schema: {},
        config: {
          url: 'https://api.example.com/orders',
          method: 'GET',
        },
      }),
    ).rejects.toMatchObject({
      status: 409,
    })
  })

  it('lists and deletes custom tools scoped to owner', async () => {
    const now = new Date('2026-11-28T10:00:00.000Z')
    prisma.customTool.findMany.mockResolvedValue([
      {
        id: 'tool-1',
        owner_id: 'user-1',
        name: 'lookup_order',
        description: 'Fetch order',
        kind: 'http',
        input_schema: { type: 'object', properties: {} },
        config: { url: 'https://api.example.com/orders', method: 'GET' },
        created_at: now,
        updated_at: now,
      },
    ])
    prisma.customTool.deleteMany.mockResolvedValue({ count: 1 })

    const list = await service.listForOwner('user-1')
    expect(list.tools).toHaveLength(1)

    await service.deleteForOwner('user-1', 'tool-1')
    expect(prisma.customTool.deleteMany).toHaveBeenCalledWith({
      where: { id: 'tool-1', owner_id: 'user-1' },
    })

    prisma.customTool.deleteMany.mockResolvedValue({ count: 0 })
    await expect(service.deleteForOwner('user-1', 'missing')).rejects.toThrow(HttpDetailException)
  })

  it('updates an existing custom tool and validates updated URL template', async () => {
    const now = new Date('2026-11-29T10:00:00.000Z')
    prisma.customTool.findFirst.mockResolvedValue({
      id: 'tool-1',
      owner_id: 'user-1',
      name: 'lookup_order',
    })
    prisma.customTool.update.mockResolvedValue({
      id: 'tool-1',
      owner_id: 'user-1',
      name: 'lookup_order_v2',
      description: 'Updated description',
      kind: 'http',
      input_schema: { type: 'object', properties: {}, additionalProperties: false },
      config: { url: 'https://api.example.com/v2/orders', method: 'POST' },
      created_at: now,
      updated_at: now,
    })

    const updated = await service.updateForOwner('user-1', 'tool-1', {
      name: ' lookup_order_v2 ',
      description: ' Updated description ',
      config: { url: 'https://api.example.com/v2/orders', method: 'POST' },
    })

    expect(updated).toMatchObject({
      id: 'tool-1',
      name: 'lookup_order_v2',
      description: 'Updated description',
    })

    await expect(
      service.updateForOwner('user-1', 'tool-1', {
        config: { url: 'http://127.0.0.1:8080/internal', method: 'GET' },
      }),
    ).rejects.toThrow(HttpDetailException)
  })
})
