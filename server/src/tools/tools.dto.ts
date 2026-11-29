import { Type } from 'class-transformer'
import {
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  Length,
  Matches,
  ValidateNested,
} from 'class-validator'

export const CUSTOM_TOOL_HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const

export class CustomHttpToolConfigDto {
  @IsString()
  @Length(1, 2000)
  url!: string

  @IsIn(CUSTOM_TOOL_HTTP_METHODS)
  @IsOptional()
  method: (typeof CUSTOM_TOOL_HTTP_METHODS)[number] = 'GET'

  @IsOptional()
  @IsObject()
  headers?: Record<string, string>

  @IsOptional()
  @IsString()
  body_template?: string | null

  @IsOptional()
  @IsString()
  credential_label?: string
}

export class CreateCustomToolDto {
  @IsString()
  @Matches(/^[a-zA-Z_][a-zA-Z0-9_-]{0,63}$/, {
    message:
      'Tool name must start with a letter or underscore and contain only letters, numbers, underscores, or hyphens',
  })
  name!: string

  @IsString()
  @Length(1, 1000)
  description!: string

  @IsObject()
  @IsOptional()
  input_schema: Record<string, unknown> = {
    type: 'object',
    properties: {},
    additionalProperties: false,
  }

  @ValidateNested()
  @Type(() => CustomHttpToolConfigDto)
  config!: CustomHttpToolConfigDto
}

export class UpdateCustomToolDto {
  @IsOptional()
  @IsString()
  @Matches(/^[a-zA-Z_][a-zA-Z0-9_-]{0,63}$/, {
    message:
      'Tool name must start with a letter or underscore and contain only letters, numbers, underscores, or hyphens',
  })
  name?: string

  @IsOptional()
  @IsString()
  @Length(1, 1000)
  description?: string

  @IsOptional()
  @IsObject()
  input_schema?: Record<string, unknown>

  @IsOptional()
  @ValidateNested()
  @Type(() => CustomHttpToolConfigDto)
  config?: CustomHttpToolConfigDto
}
