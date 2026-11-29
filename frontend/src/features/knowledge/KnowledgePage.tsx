import { BookOpen, Plus, Search, Trash2 } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { providerLabel } from '@/features/credentials/api'
import { useCredentials } from '@/features/credentials/hooks'
import {
  searchKnowledgeBase,
  type KnowledgeSearchHit,
} from '@/features/knowledge/api'
import {
  useCreateKnowledgeBase,
  useDeleteDocument,
  useDeleteKnowledgeBase,
  useIngestDocument,
  useKnowledgeBaseDetail,
  useKnowledgeBases,
} from '@/features/knowledge/hooks'
import { getMutationErrorMessage } from '@/lib/mutation-error'
import { cn } from '@/lib/utils'

function docStatusTone(status: string): string {
  if (status === 'ready') {
    return 'bg-emerald-500/15 text-emerald-400'
  }
  if (status === 'failed') {
    return 'bg-destructive/15 text-destructive'
  }
  return 'bg-amber-500/15 text-amber-400'
}

export function KnowledgePage() {
  const nameId = useId()
  const credId = useId()
  const modelId = useId()
  const docTitleId = useId()
  const docSourceId = useId()
  const docContentId = useId()

  const { data: kbs = [], isPending, isError } = useKnowledgeBases()
  const { data: credentials = [] } = useCredentials()
  const embeddingCreds = credentials.filter((c) => {
    const p = c.provider.toLowerCase()
    return p === 'openai' || p === 'google' || p === 'gemini'
  })

  const createKbMutation = useCreateKnowledgeBase()
  const deleteKbMutation = useDeleteKnowledgeBase()

  const [selectedKbId, setSelectedKbId] = useState<string | null>(null)
  const activeKbId = selectedKbId ?? kbs[0]?.id ?? null
  const detailQuery = useKnowledgeBaseDetail(activeKbId)
  const ingestMutation = useIngestDocument(activeKbId ?? '')
  const deleteDocMutation = useDeleteDocument(activeKbId ?? '')

  const [showCreateKb, setShowCreateKb] = useState(false)
  const [kbName, setKbName] = useState('')
  const [kbCredLabel, setKbCredLabel] = useState('')
  const [kbModel, setKbModel] = useState('')

  const [docTitle, setDocTitle] = useState('')
  const [docSourceType, setDocSourceType] = useState<'text' | 'url'>('text')
  const [docContent, setDocContent] = useState('')
  const [docUrl, setDocUrl] = useState('')

  const [searchQuery, setSearchQuery] = useState('')
  const [searchHits, setSearchHits] = useState<KnowledgeSearchHit[] | null>(null)
  const [isSearching, setIsSearching] = useState(false)
  const [searchError, setSearchError] = useState<string | null>(null)

  const handleCreateKb = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!kbName.trim() || !kbCredLabel) {
      return
    }
    try {
      const created = await createKbMutation.mutateAsync({
        name: kbName.trim(),
        credential_label: kbCredLabel,
        ...(kbModel.trim() ? { embedding_model: kbModel.trim() } : {}),
      })
      setSelectedKbId(created.id)
      setKbName('')
      setKbModel('')
      setShowCreateKb(false)
    } catch {
      // Displayed via mutation error
    }
  }

  const handleIngest = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!activeKbId || !docTitle.trim()) {
      return
    }
    try {
      await ingestMutation.mutateAsync({
        title: docTitle.trim(),
        source_type: docSourceType,
        ...(docSourceType === 'url' ? { url: docUrl.trim() } : { content: docContent }),
      })
      setDocTitle('')
      setDocContent('')
      setDocUrl('')
    } catch {
      // Displayed via mutation error
    }
  }

  const handleSearch = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!activeKbId || !searchQuery.trim()) {
      return
    }
    setIsSearching(true)
    setSearchError(null)
    try {
      const hits = await searchKnowledgeBase(activeKbId, searchQuery.trim(), 4)
      setSearchHits(hits)
    } catch (error) {
      setSearchError(error instanceof Error ? error.message : 'Search failed')
    } finally {
      setIsSearching(false)
    }
  }

  return (
    <div className="flex min-h-full flex-col gap-6 p-6 md:p-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Knowledge Bases (RAG)</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Index text or web documents into embeddings for Agent nodes to search.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          className="gap-1.5"
          onClick={() => setShowCreateKb((curr) => !curr)}
        >
          <Plus className="size-4" />
          New knowledge base
        </Button>
      </header>

      {showCreateKb ? (
        <section className="rounded-xl border border-border/60 bg-card p-5">
          <h2 className="mb-3 text-base font-medium">Create knowledge base</h2>
          <form onSubmit={(event) => void handleCreateKb(event)} className="grid gap-4 md:grid-cols-3">
            <div className="space-y-1.5">
              <label htmlFor={nameId} className="text-sm font-medium">
                Name
              </label>
              <Input
                id={nameId}
                value={kbName}
                placeholder="e.g. Product Docs"
                onChange={(event) => setKbName(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor={credId} className="text-sm font-medium">
                Embedding credential (OpenAI / Google)
              </label>
              <select
                id={credId}
                value={kbCredLabel}
                onChange={(event) => {
                  const next = event.target.value
                  setKbCredLabel(next)
                  const matched = embeddingCreds.find((c) => c.name === next)
                  if (matched) {
                    setKbModel(
                      matched.provider.toLowerCase() === 'openai'
                        ? 'text-embedding-3-small'
                        : 'gemini-embedding-001',
                    )
                  }
                }}
                className="h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm dark:bg-input/30"
              >
                <option value="">Select credential…</option>
                {embeddingCreds.map((cred) => (
                  <option key={cred.id} value={cred.name}>
                    {cred.name} ({providerLabel(cred.provider)})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor={modelId} className="text-sm font-medium">
                Embedding model
              </label>
              <Input
                id={modelId}
                value={kbModel}
                placeholder="gemini-embedding-001 or text-embedding-3-small"
                onChange={(event) => setKbModel(event.target.value)}
              />
            </div>
            {createKbMutation.error ? (
              <p role="alert" className="text-sm text-destructive md:col-span-3">
                {getMutationErrorMessage(createKbMutation.error)}
              </p>
            ) : null}
            <div className="flex justify-end gap-2 md:col-span-3">
              <Button type="button" variant="outline" onClick={() => setShowCreateKb(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={createKbMutation.isPending}>
                {createKbMutation.isPending ? 'Creating…' : 'Create knowledge base'}
              </Button>
            </div>
          </form>
        </section>
      ) : null}

      {isPending ? (
        <p className="text-sm text-muted-foreground">Loading knowledge bases…</p>
      ) : isError ? (
        <p className="text-sm text-destructive">Could not load knowledge bases.</p>
      ) : kbs.length === 0 ? (
        <div className="rounded-xl border border-border/60 bg-card p-10 text-center">
          <BookOpen className="mx-auto size-6 text-muted-foreground" />
          <p className="mt-2 font-medium">No knowledge bases yet</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Create a knowledge base using an OpenAI or Google credential to index documents.
          </p>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[300px_1fr]">
          <div className="space-y-2 rounded-xl border border-border/60 bg-card/40 p-3">
            {kbs.map((kb) => (
              <div
                key={kb.id}
                className={cn(
                  'flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm',
                  activeKbId === kb.id ? 'border-primary bg-primary/10' : 'border-border/50',
                )}
              >
                <button
                  type="button"
                  onClick={() => {
                    setSelectedKbId(kb.id)
                    setSearchHits(null)
                  }}
                  className="min-w-0 flex-1 text-left"
                >
                  <p className="truncate font-medium">{kb.name}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {kb.embedding_model} · {kb.document_count ?? 0} docs
                  </p>
                </button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Delete ${kb.name}`}
                  onClick={() => void deleteKbMutation.mutateAsync(kb.id)}
                >
                  <Trash2 className="size-3.5" />
                </Button>
              </div>
            ))}
          </div>

          {detailQuery.data ? (
            <div className="space-y-6">
              <section className="rounded-xl border border-border/60 bg-card p-5">
                <h2 className="text-base font-medium">Add document to {detailQuery.data.name}</h2>
                <form onSubmit={(event) => void handleIngest(event)} className="mt-3 space-y-3">
                  <div className="grid gap-3 sm:grid-cols-[1fr_140px]">
                    <div className="space-y-1">
                      <label htmlFor={docTitleId} className="text-xs font-medium text-muted-foreground">
                        Title
                      </label>
                      <Input
                        id={docTitleId}
                        value={docTitle}
                        placeholder="e.g. Refund Policy"
                        onChange={(event) => setDocTitle(event.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor={docSourceId} className="text-xs font-medium text-muted-foreground">
                        Source
                      </label>
                      <select
                        id={docSourceId}
                        value={docSourceType}
                        onChange={(event) => setDocSourceType(event.target.value as 'text' | 'url')}
                        className="h-9 w-full rounded-lg border border-input bg-transparent px-2 text-sm dark:bg-input/30"
                      >
                        <option value="text">Paste text</option>
                        <option value="url">Fetch URL</option>
                      </select>
                    </div>
                  </div>
                  {docSourceType === 'url' ? (
                    <Input
                      aria-label="Document URL"
                      value={docUrl}
                      placeholder="https://example.com/docs/refunds"
                      onChange={(event) => setDocUrl(event.target.value)}
                    />
                  ) : (
                    <textarea
                      id={docContentId}
                      aria-label="Document content"
                      value={docContent}
                      onChange={(event) => setDocContent(event.target.value)}
                      placeholder="Paste documentation, FAQ, or reference text…"
                      className="min-h-28 w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm dark:bg-input/30"
                    />
                  )}
                  {ingestMutation.error ? (
                    <p role="alert" className="text-xs text-destructive">
                      {getMutationErrorMessage(ingestMutation.error)}
                    </p>
                  ) : null}
                  <Button type="submit" size="sm" disabled={ingestMutation.isPending}>
                    {ingestMutation.isPending ? 'Queuing…' : 'Index document'}
                  </Button>
                </form>
              </section>

              <section className="rounded-xl border border-border/60 bg-card p-5">
                <h3 className="text-sm font-medium">Documents</h3>
                <div className="mt-3 space-y-2">
                  {(detailQuery.data.documents ?? []).length === 0 ? (
                    <p className="text-xs text-muted-foreground">No documents indexed yet.</p>
                  ) : (
                    (detailQuery.data.documents ?? []).map((doc) => (
                      <div
                        key={doc.id}
                        className="flex items-center justify-between gap-3 rounded-lg border border-border/50 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium">{doc.title}</p>
                          <p className="text-muted-foreground">
                            {doc.source_type} · {doc.chunk_count} chunks
                            {doc.error ? ` · ${doc.error}` : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className={cn('rounded px-1.5 py-0.5 font-medium', docStatusTone(doc.status))}>
                            {doc.status}
                          </span>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Delete ${doc.title}`}
                            onClick={() => void deleteDocMutation.mutateAsync(doc.id)}
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </section>

              <section className="rounded-xl border border-border/60 bg-card p-5">
                <h3 className="text-sm font-medium">Test Retrieval</h3>
                <form onSubmit={(event) => void handleSearch(event)} className="mt-3 flex gap-2">
                  <Input
                    value={searchQuery}
                    placeholder="Ask a question to preview matching chunks…"
                    onChange={(event) => setSearchQuery(event.target.value)}
                  />
                  <Button type="submit" variant="outline" size="sm" disabled={isSearching}>
                    <Search className="size-3.5" />
                    {isSearching ? 'Searching…' : 'Search'}
                  </Button>
                </form>
                {searchError ? <p className="mt-2 text-xs text-destructive">{searchError}</p> : null}
                {searchHits ? (
                  <div className="mt-3 space-y-2">
                    {searchHits.length === 0 ? (
                      <p className="text-xs text-muted-foreground">No matching chunks found.</p>
                    ) : (
                      searchHits.map((hit, idx) => (
                        <div key={idx} className="rounded-lg border border-border/50 p-3 text-xs">
                          <div className="flex justify-between font-medium">
                            <span>{hit.document_title}</span>
                            <span className="text-muted-foreground">score {hit.score.toFixed(3)}</span>
                          </div>
                          <p className="mt-1 text-muted-foreground">{hit.content}</p>
                        </div>
                      ))
                    )}
                  </div>
                ) : null}
              </section>
            </div>
          ) : null}
        </div>
      )}
    </div>
  )
}
