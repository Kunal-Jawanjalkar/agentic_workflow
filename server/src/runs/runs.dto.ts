import { Type } from 'class-transformer'
import { IsBoolean, IsInt, IsObject, IsOptional, Max, Min } from 'class-validator'

export class TriggerManualRunDto {
  @IsOptional()
  @IsObject()
  input?: Record<string, unknown>

  @IsOptional()
  @IsBoolean()
  test_mode?: boolean
}

export class RunsMetricsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(-840)
  @Max(840)
  tz_offset_minutes?: number
}
