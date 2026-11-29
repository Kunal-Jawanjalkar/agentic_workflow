import { apiRequest } from '@/lib/api'

export type CustomToolHttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

export type CustomHttpToolConfig = {
  url: string
  method: CustomToolHttpMethod
  headers?: Record<string, string>
  body_template?: string | null
  credential_label?: string
}

export type CustomToolRecord = {
  id: string
  name: string
  description: string
  kind: string
  input_schema: Record<string, unknown>
  config: CustomHttpToolConfig
  created_at: string
  updated_at: string
}

export type CreateCustomToolInput = {
  name: string
  description: string
  input_schema: Record<string, unknown>
  config: CustomHttpToolConfig
}

export type UpdateCustomToolInput = Partial<CreateCustomToolInput>

export const customToolQueryKeys = {
  list: ['custom-tools', 'list'] as const,
}

export function listCustomTools(): Promise<CustomToolRecord[]> {
  return apiRequest<{ tools: CustomToolRecord[] }>('/api/v1/tools').then((res) => res.tools)
}

export function createCustomTool(input: CreateCustomToolInput): Promise<CustomToolRecord> {
  return apiRequest<CustomToolRecord>('/api/v1/tools', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function updateCustomTool(
  toolId: string,
  input: UpdateCustomToolInput,
): Promise<CustomToolRecord> {
  return apiRequest<CustomToolRecord>(`/api/v1/tools/${toolId}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  })
}

export function deleteCustomTool(toolId: string): Promise<void> {
  return apiRequest<void>(`/api/v1/tools/${toolId}`, {
    method: 'DELETE',
  })
}
