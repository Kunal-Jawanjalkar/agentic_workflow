import { IsIn, IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator'

export class CreateKnowledgeBaseDto {
  @IsString()
  @Length(1, 200)
  name!: string

  @IsOptional()
  @IsString()
  @Length(0, 1000)
  description?: string

  @IsString()
  @Length(1, 200)
  credential_label!: string

  @IsOptional()
  @IsString()
  @Length(1, 120)
  embedding_model?: string
}

export class IngestDocumentDto {
  @IsString()
  @Length(1, 300)
  title!: string

  @IsIn(['text', 'url'])
  @IsOptional()
  source_type: 'text' | 'url' = 'text'

  @IsOptional()
  @IsString()
  content?: string

  @IsOptional()
  @IsString()
  @Length(1, 2000)
  url?: string
}

export class SearchKnowledgeDto {
  @IsString()
  @Length(1, 1000)
  query!: string

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(20)
  top_k = 4
}
