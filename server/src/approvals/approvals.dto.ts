import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator'

export const APPROVAL_DECISIONS = ['approved', 'rejected'] as const

export class ApprovalDecisionDto {
  @IsString()
  @IsIn(APPROVAL_DECISIONS)
  decision!: (typeof APPROVAL_DECISIONS)[number]

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  comment?: string
}
