/**
 * Quick ask — Host half.
 *
 * A temporary Q&A surface beside the conversation. The Client half opens a
 * floating dialog, asks one question at a time, and this half:
 *
 *   - answers through the live `llm` service, following the profile's current
 *     default model unless the row overrides provider/model;
 *   - keeps one durable entry per distinct question so asking the same thing
 *     again reuses the saved answer;
 *   - stores folders, tags, and favorite flags for bookmarks;
 *   - serves everything through `POST /quick-ask/api/<method>` (the Client half
 *     has no generated Remote face, so a plain same-origin route is the bridge).
 *
 * State lives in `$DSH_HOME/quick-ask/state.json`. The conversation itself is
 * never written here: the current Session is read live, used only as an
 * optional excerpt for disambiguation, and never persisted.
 */

import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

/** Loader row name. */
export const name = 'quick-ask'

/** Wire path of the Client-callable API. */
const API_PATH = '/quick-ask/api'

/**
 * Owner gate for this panel API.
 *
 * dsh 0.2.3-alpha resolves a request Peer (`principal.kind`) and enforces
 * `auth: 'required'`; dsh 0.2.2 dispatches `handler(request, response)` only,
 * so `peer` is undefined there. On that runtime accept a request that comes
 * from this machine's loopback interface and was not forwarded by a proxy.
 */
function isOwnerRequest(peer, request) {
  if (peer !== undefined) return peer?.principal?.kind === 'owner'
  const address = request?.socket?.remoteAddress
  if (address !== '127.0.0.1' && address !== '::1' && address !== '::ffff:127.0.0.1') return false
  const headers = request?.headers ?? {}
  return headers['x-forwarded-for'] === undefined && headers['forwarded'] === undefined
}

/** State document version. */
const STATE_VERSION = 1

/** One question is bounded so a pasted wall of text cannot wedge the store. */
const MAX_QUESTION_CHARS = 2000

/** One stored answer is bounded; longer provider output is clipped. */
const MAX_ANSWER_CHARS = 40000

/** Tags per entry and characters per tag. */
const MAX_TAGS = 12
const MAX_TAG_CHARS = 32

/** Folder names. */
const MAX_FOLDER_CHARS = 40

/** Total entries kept; the oldest non-favorites are pruned first. */
const MAX_ENTRIES = 2000

/** Largest accepted API body. */
const MAX_BODY_BYTES = 256 * 1024

/** Similar-question surface. */
const SIMILAR_LIMIT = 3
const SIMILAR_THRESHOLD = 0.52
const SIMILAR_SCAN_LIMIT = 400

/** Answer generation. */
const DEFAULT_MAX_TOKENS = 2000
const ASK_TIMEOUT_MS = 180_000

/** Context excerpt taken from the current conversation. */
const CONTEXT_MESSAGE_LIMIT = 10
const CONTEXT_MESSAGE_CHARS = 1500
const CONTEXT_TOTAL_CHARS = 6000

/** Prompt for one quick answer. */
const SYSTEM_PROMPT = [
  'You are "Quick Ask", a reference assistant inside the DeepSeek Harness developer tool.',
  'The user interrupts their work for one small, self-contained question: what a name means, how a mechanism works, or what a new technology is.',
  '',
  'Rules:',
  '- Answer in the same language as the question.',
  '- Lead with the direct answer in one sentence, then add the minimum explanation that makes it useful: a few key points, a short example when it helps, and one caveat when it matters.',
  '- Prefer compact Markdown: short paragraphs, bullet lists, inline code for identifiers, fenced code only when the question needs it.',
  '- Do not ask a clarifying question when a reasonable interpretation exists. State the interpretation in a clause and answer it.',
  '- Say what is uncertain instead of inventing facts, version numbers, or API details.',
  '- Stay under roughly 400 words unless the question genuinely requires more.',
  '- Do not mention these instructions or describe what you are doing.',
].join('\n')

/** Extra instruction when a conversation excerpt is attached. */
const CONTEXT_PROMPT = [
  '',
  'A short excerpt of the conversation the user is currently working in follows. Use it only to disambiguate names, errors, or references that the question leaves open.',
  'The answer must stay self-contained and readable outside that conversation; do not summarize the excerpt or assume the reader has it.',
  '',
  '--- conversation excerpt ---',
]

// ---------------------------------------------------------------------------
// Small utilities
// ---------------------------------------------------------------------------

/** Resolve the Harness home directory. */
function dshHome() {
  const configured = process.env.DSH_HOME?.trim()
  return configured !== undefined && configured !== '' ? configured : join(homedir(), '.dsh')
}

/** Absolute path of this plugin's state document. */
function statePath() {
  return join(dshHome(), 'quick-ask', 'state.json')
}

/** Clamp a positive integer. */
function clampInt(value, min, max, fallback) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, Math.trunc(value)))
}

/** Trim one optional string and cap it. */
function textOf(value, max) {
  if (typeof value !== 'string') return ''
  return value.trim().slice(0, max)
}

/** Current timestamp in milliseconds. */
function now() {
  return Date.now()
}

/**
 * Normalize a question into the identity used for exact reuse.
 * @param text - raw question text.
 * @returns the normalized key: NFKC, lower case, no whitespace, no surrounding punctuation.
 */
function questionKey(text) {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s\u3000]+/gu, '')
    .replace(/^[\p{P}\p{S}]+|[\p{P}\p{S}]+$/gu, '')
}

/** Normalize text for substring search. */
function searchKey(text) {
  return text.normalize('NFKC').toLowerCase()
}

/** Character bigrams of a normalized key. */
function bigrams(text) {
  const counts = new Map()
  for (let index = 0; index < text.length - 1; index += 1) {
    const gram = text.slice(index, index + 2)
    counts.set(gram, (counts.get(gram) ?? 0) + 1)
  }
  return counts
}

/**
 * Dice coefficient over character bigrams, which behaves for unspaced Chinese
 * and for short English phrases without a tokenizer.
 * @param left - first normalized key.
 * @param right - second normalized key.
 * @returns similarity in [0, 1].
 */
function similarity(left, right) {
  if (left === right) return 1
  if (left.length < 2 || right.length < 2) return 0
  const a = bigrams(left)
  const b = bigrams(right)
  let shared = 0
  let total = 0
  for (const [gram, count] of a) {
    total += count
    const other = b.get(gram)
    if (other !== undefined) shared += Math.min(count, other)
  }
  for (const count of b.values()) total += count
  const dice = total === 0 ? 0 : (2 * shared) / total
  // A short question inside a longer one is the same topic even when the
  // longer wording dilutes the bigram overlap ("SIP 事务" inside
  // "用一句话解释 SIP 事务"). Suggestions only, never automatic reuse.
  const shorter = left.length <= right.length ? left : right
  const longer = shorter === left ? right : left
  if (shorter.length >= 4 && longer.includes(shorter)) return Math.max(dice, 0.72)
  return dice
}

/** Clone a plain JSON value. */
function clone(value) {
  return value === undefined ? undefined : structuredClone(value)
}

/** Normalize a tag list: trimmed, deduplicated case-insensitively, bounded. */
function normalizeTags(raw) {
  if (!Array.isArray(raw)) return []
  const tags = []
  const seen = new Set()
  for (const candidate of raw) {
    if (typeof candidate !== 'string') continue
    const tag = candidate.trim().slice(0, MAX_TAG_CHARS)
    if (tag === '') continue
    const fingerprint = tag.toLowerCase()
    if (seen.has(fingerprint)) continue
    seen.add(fingerprint)
    tags.push(tag)
    if (tags.length >= MAX_TAGS) break
  }
  return tags
}

/** Normalize one stored entry, dropping records that cannot render. */
function normalizeEntry(raw) {
  if (raw === null || typeof raw !== 'object') return undefined
  const question = textOf(raw.question, MAX_QUESTION_CHARS)
  const answer = typeof raw.answer === 'string' ? raw.answer.slice(0, MAX_ANSWER_CHARS) : ''
  if (question === '' || answer === '') return undefined
  const key = questionKey(question)
  if (key === '') return undefined
  const createdAt = typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt) ? raw.createdAt : now()
  const answeredAt = typeof raw.answeredAt === 'number' && Number.isFinite(raw.answeredAt) ? raw.answeredAt : createdAt
  const lastAskedAt = typeof raw.lastAskedAt === 'number' && Number.isFinite(raw.lastAskedAt) ? raw.lastAskedAt : answeredAt
  return {
    id: typeof raw.id === 'string' && raw.id !== '' ? raw.id : randomUUID(),
    question,
    normalized: key,
    answer,
    createdAt,
    answeredAt,
    lastAskedAt,
    updatedAt: typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt) ? raw.updatedAt : lastAskedAt,
    askCount: clampInt(raw.askCount, 0, 100000, 1),
    favorite: raw.favorite === true,
    favoritedAt: typeof raw.favoritedAt === 'number' && Number.isFinite(raw.favoritedAt) ? raw.favoritedAt : null,
    folderId: typeof raw.folderId === 'string' && raw.folderId !== '' ? raw.folderId : null,
    tags: normalizeTags(raw.tags),
    provider: typeof raw.provider === 'string' ? raw.provider.slice(0, 120) : '',
    model: typeof raw.model === 'string' ? raw.model.slice(0, 160) : '',
    contextUsed: raw.contextUsed === true,
    contextSessionId: typeof raw.contextSessionId === 'string' ? raw.contextSessionId : null,
    truncated: raw.truncated === true,
  }
}

/** Normalize one stored folder. */
function normalizeFolder(raw) {
  if (raw === null || typeof raw !== 'object') return undefined
  const folderName = textOf(raw.name, MAX_FOLDER_CHARS)
  if (folderName === '') return undefined
  return {
    id: typeof raw.id === 'string' && raw.id !== '' ? raw.id : randomUUID(),
    name: folderName,
    createdAt: typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt) ? raw.createdAt : now(),
    order: clampInt(raw.order, 0, 1_000_000, 0),
  }
}

/** Normalize the whole stored document. */
function normalizeState(raw) {
  const state = { version: STATE_VERSION, entries: {}, folders: {} }
  if (raw === null || typeof raw !== 'object') return state
  const entries = raw.entries !== null && typeof raw.entries === 'object' ? raw.entries : {}
  for (const entry of Object.values(entries)) {
    const normalized = normalizeEntry(entry)
    if (normalized !== undefined && !Object.hasOwn(state.entries, normalized.id)) state.entries[normalized.id] = normalized
  }
  const folders = raw.folders !== null && typeof raw.folders === 'object' ? raw.folders : {}
  for (const folder of Object.values(folders)) {
    const normalized = normalizeFolder(folder)
    if (normalized !== undefined && !Object.hasOwn(state.folders, normalized.id)) state.folders[normalized.id] = normalized
  }
  return state
}

// ---------------------------------------------------------------------------
// Durable state
// ---------------------------------------------------------------------------

/**
 * Create the state holder: lazy load, in-memory cache, serialized atomic writes.
 * @param warn - logger used for recoverable failures.
 * @returns the store face.
 */
function createStore(warn) {
  let data = null
  let loading = null
  let writes = Promise.resolve()

  /** Read and normalize the document; a missing or broken file starts empty. */
  async function read() {
    const file = statePath()
    let text
    try {
      text = await readFile(file, 'utf8')
    } catch (error) {
      if (error?.code !== 'ENOENT') warn(`could not read ${file}; starting empty`, error)
      return { version: STATE_VERSION, entries: {}, folders: {} }
    }
    try {
      return normalizeState(JSON.parse(text))
    } catch (error) {
      warn(`could not parse ${file}; starting empty`, error)
      return { version: STATE_VERSION, entries: {}, folders: {} }
    }
  }

  /** Load once, sharing one in-flight read. */
  async function ensure() {
    if (data !== null) return data
    if (loading === null) loading = read().then((loaded) => { data = loaded; return data }).finally(() => { loading = null })
    return loading
  }

  /** Persist the current document through one serialized atomic write chain. */
  function persist() {
    if (data === null) return Promise.resolve()
    const snapshot = JSON.stringify(data)
    writes = writes.then(async () => {
      const file = statePath()
      await mkdir(dirname(file), { recursive: true })
      const temporary = `${file}.${process.pid}.${now()}.tmp`
      await writeFile(temporary, snapshot, 'utf8')
      await rename(temporary, file)
    }).catch((error) => {
      warn('could not save state', error)
    })
    return writes
  }

  /** Wait for pending writes (used by tests and by callers that must observe the file). */
  async function flush() {
    await writes
  }

  return {
    ensure,
    persist,
    flush,
    get state() { return data },
  }
}

// ---------------------------------------------------------------------------
// HTTP helpers
// ---------------------------------------------------------------------------

/** One rejected API call. */
class HttpError extends Error {
  /**
   * @param status - HTTP status.
   * @param code - wire error code.
   * @param message - human-readable detail.
   */
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

/** Write one JSON response. */
function sendJson(response, status, value) {
  response.statusCode = status
  response.setHeader('content-type', 'application/json; charset=utf-8')
  response.setHeader('cache-control', 'no-store')
  response.end(JSON.stringify(value))
}

/** Read one JSON request body with a hard size cap. */
async function readJsonBody(request) {
  const chunks = []
  let size = 0
  for await (const chunk of request) {
    size += chunk.length
    if (size > MAX_BODY_BYTES) throw new HttpError(413, 'too-large', 'request body is too large')
    chunks.push(chunk)
  }
  if (size === 0) return {}
  let parsed
  try {
    parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new HttpError(400, 'bad-json', 'request body must be JSON')
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new HttpError(400, 'bad-json', 'request body must be a JSON object')
  }
  return parsed
}

/** Start a Server-Sent Events response. */
function sseStart(response) {
  response.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-store, no-transform',
    'connection': 'keep-alive',
    'x-accel-buffering': 'no',
  })
  response.flushHeaders?.()
}

/** Send one SSE frame. */
function sseSend(response, event, payload) {
  if (response.writableEnded || response.destroyed) return
  response.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`)
}

/** Turn any thrown value into a wire-shaped error. */
function wireError(error) {
  if (error instanceof HttpError) return { code: error.code, message: error.message }
  if (error instanceof Error) {
    const code = typeof error.code === 'string' ? error.code : 'internal'
    return { code, message: error.message }
  }
  return { code: 'internal', message: String(error) }
}

// ---------------------------------------------------------------------------
// Conversation excerpt
// ---------------------------------------------------------------------------

/** Flatten the text blocks of one message. */
function messageText(message) {
  if (message === null || typeof message !== 'object' || !Array.isArray(message.content)) return ''
  const parts = []
  for (const block of message.content) {
    if (block?.type === 'text' && typeof block.text === 'string') parts.push(block.text)
  }
  return parts.join('\n').trim()
}

/**
 * Read a short excerpt of the live conversation the question came from.
 * @param ctx - plugin context.
 * @param sessionId - Session the dialog was opened from.
 * @returns the excerpt text, or null when the Session is not live.
 */
function conversationExcerpt(ctx, sessionId) {
  if (typeof sessionId !== 'string' || sessionId === '') return null
  const sessions = ctx.get('sessions')
  if (sessions === undefined) return null
  let session
  try {
    session = sessions.get(sessionId)
  } catch {
    return null
  }
  if (session === undefined) return null
  let messages
  try {
    messages = session.deriveMessages()
  } catch {
    return null
  }
  if (!Array.isArray(messages) || messages.length === 0) return null
  const picked = []
  for (let index = messages.length - 1; index >= 0 && picked.length < CONTEXT_MESSAGE_LIMIT; index -= 1) {
    const message = messages[index]
    if (message?.role !== 'user' && message?.role !== 'assistant') continue
    const text = messageText(message)
    if (text === '') continue
    picked.unshift({ role: message.role, text: text.slice(0, CONTEXT_MESSAGE_CHARS) })
  }
  if (picked.length === 0) return null
  let excerpt = picked.map((message) => `${message.role === 'user' ? 'User' : 'Assistant'}: ${message.text}`).join('\n\n')
  if (excerpt.length > CONTEXT_TOTAL_CHARS) excerpt = excerpt.slice(excerpt.length - CONTEXT_TOTAL_CHARS)
  return excerpt
}

// ---------------------------------------------------------------------------
// Operations
// ---------------------------------------------------------------------------

/**
 * Build the Client-callable operations over the store.
 * @param ctx - plugin context.
 * @param store - durable state holder.
 * @param warn - logger.
 * @returns the operation table.
 */
function createOperations(ctx, store, warn) {
  /** Clone one entry for the wire. */
  function view(entry) {
    return clone(entry)
  }

  /** Read every entry as an array. */
  function allEntries() {
    return Object.values(store.state.entries)
  }

  /** Find an exact normalized match, preferring the most recently asked entry. */
  function exactMatch(key) {
    let best
    for (const entry of allEntries()) {
      if (entry.normalized !== key) continue
      if (best === undefined || entry.lastAskedAt > best.lastAskedAt) best = entry
    }
    return best
  }

  /** Score stored questions against one key. */
  function similarQuestions(key, excludeId) {
    const scored = []
    const candidates = allEntries()
      .filter((entry) => entry.id !== excludeId)
      .sort((a, b) => b.lastAskedAt - a.lastAskedAt)
      .slice(0, SIMILAR_SCAN_LIMIT)
    for (const entry of candidates) {
      const score = similarity(key, entry.normalized)
      if (score < SIMILAR_THRESHOLD) continue
      scored.push({ entry, score })
    }
    scored.sort((a, b) => b.score - a.score)
    return scored.slice(0, SIMILAR_LIMIT).map(({ entry, score }) => ({
      id: entry.id,
      question: entry.question,
      score: Math.round(score * 1000) / 1000,
      favorite: entry.favorite,
      tags: [...entry.tags],
      lastAskedAt: entry.lastAskedAt,
      askCount: entry.askCount,
    }))
  }

  /** Sort and filter entries for a list request. */
  function selectEntries(payload) {
    const query = typeof payload?.query === 'string' ? searchKey(payload.query.trim()) : ''
    const tag = typeof payload?.tag === 'string' ? searchKey(payload.tag.trim()) : ''
    const favoriteOnly = payload?.favorite === true
    const folder = typeof payload?.folder === 'string' && payload.folder !== '' ? payload.folder : 'all'
    let rows = allEntries()
    if (favoriteOnly) rows = rows.filter((entry) => entry.favorite)
    if (folder !== 'all') {
      rows = rows.filter((entry) => (folder === 'unfiled' ? entry.folderId === null : entry.folderId === folder))
    }
    if (tag !== '') rows = rows.filter((entry) => entry.tags.some((candidate) => searchKey(candidate) === tag))
    if (query !== '') {
      rows = rows.filter((entry) => searchKey(entry.question).includes(query)
        || searchKey(entry.answer).includes(query)
        || entry.tags.some((candidate) => searchKey(candidate).includes(query)))
    }
    rows.sort((a, b) => {
      if (favoriteOnly) return (b.favoritedAt ?? b.lastAskedAt) - (a.favoritedAt ?? a.lastAskedAt)
      return b.lastAskedAt - a.lastAskedAt
    })
    const total = rows.length
    const offset = clampInt(payload?.offset, 0, 100000, 0)
    const limit = clampInt(payload?.limit, 1, 500, 100)
    return { entries: rows.slice(offset, offset + limit).map(view), total }
  }

  /** Build the folder list with favorite counts. */
  function folderView() {
    const favorites = allEntries().filter((entry) => entry.favorite)
    const counts = new Map()
    let unfiled = 0
    for (const entry of favorites) {
      if (entry.folderId === null) unfiled += 1
      else counts.set(entry.folderId, (counts.get(entry.folderId) ?? 0) + 1)
    }
    const folders = Object.values(store.state.folders)
      .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
      .map((folder) => ({ ...clone(folder), count: counts.get(folder.id) ?? 0 }))
    return { folders, unfiled }
  }

  /** Resolve one entry id or fail with 404. */
  function requireEntry(payload) {
    const id = typeof payload?.id === 'string' ? payload.id : ''
    const entry = store.state.entries[id]
    if (entry === undefined) throw new HttpError(404, 'not-found', 'that question is no longer in the history')
    return entry
  }

  /** Resolve one folder id or fail with 404. */
  function requireFolder(payload) {
    const id = typeof payload?.id === 'string' ? payload.id : ''
    const folder = store.state.folders[id]
    if (folder === undefined) throw new HttpError(404, 'not-found', 'that folder no longer exists')
    return folder
  }

  /** Drop the oldest non-favorite entries past the cap. */
  function prune() {
    const rows = allEntries()
    if (rows.length <= MAX_ENTRIES) return
    const removable = rows.filter((entry) => !entry.favorite).sort((a, b) => a.lastAskedAt - b.lastAskedAt)
    let overflow = rows.length - MAX_ENTRIES
    for (const entry of removable) {
      if (overflow <= 0) break
      delete store.state.entries[entry.id]
      overflow -= 1
    }
  }

  /** Resolve the model route: the profile default, read at call time. */
  function resolveRoute() {
    const defaultModel = ctx.get('agentDefaultModel')
    let selection
    try {
      selection = defaultModel?.currentSelection()
    } catch {
      selection = undefined
    }
    if (selection !== undefined && typeof selection.provider === 'string' && selection.provider !== ''
      && typeof selection.model === 'string' && selection.model !== '') {
      return { provider: selection.provider, model: selection.model }
    }
    throw new HttpError(503, 'model-unavailable', 'no default model is configured for this profile')
  }

  /** Friendly description of a cancelled answer. */
  function describeFailure(signal) {
    const reason = signal?.reason
    if (reason?.name === 'TimeoutError') {
      return { code: 'timeout', message: 'the answer timed out; try again or ask a narrower question' }
    }
    return { code: 'aborted', message: 'the answer was interrupted' }
  }

  return {
    /** Compare one question with the stored history without generating anything. */
    async check(payload) {
      const question = textOf(payload?.question, MAX_QUESTION_CHARS)
      if (question === '') throw new HttpError(400, 'empty-question', 'write a question first')
      const key = questionKey(question)
      if (key === '') throw new HttpError(400, 'empty-question', 'write a question first')
      const exact = exactMatch(key)
      return {
        exact: exact === undefined ? null : view(exact),
        similar: similarQuestions(key, exact?.id),
      }
    },

    /** List history or bookmarks. */
    async list(payload) {
      return selectEntries(payload)
    },

    /** Read one entry. */
    async get(payload) {
      return { entry: view(requireEntry(payload)) }
    },

    /** Change favorite, folder, or tags. */
    async update(payload) {
      const entry = requireEntry(payload)
      const before = entry.favorite
      if (typeof payload?.favorite === 'boolean') {
        entry.favorite = payload.favorite
        if (entry.favorite && !before) entry.favoritedAt = now()
        if (!entry.favorite) {
          entry.favoritedAt = null
          entry.folderId = null
        }
      }
      if (payload?.tags !== undefined) entry.tags = normalizeTags(payload.tags)
      if (payload?.folderId !== undefined) {
        if (!entry.favorite) {
          entry.folderId = null
        } else if (payload.folderId === null || payload.folderId === '') {
          entry.folderId = null
        } else {
          if (typeof payload.folderId !== 'string' || store.state.folders[payload.folderId] === undefined) {
            throw new HttpError(400, 'unknown-folder', 'that folder does not exist')
          }
          entry.folderId = payload.folderId
        }
      }
      entry.updatedAt = now()
      await store.persist()
      return { entry: view(entry) }
    },

    /** Remove one entry. */
    async remove(payload) {
      const entry = requireEntry(payload)
      delete store.state.entries[entry.id]
      await store.persist()
      return { removed: true }
    },

    /** Remove every entry that is not a bookmark. */
    async clear(payload) {
      const keepFavorites = payload?.keepFavorites !== false
      let removed = 0
      for (const entry of allEntries()) {
        if (keepFavorites && entry.favorite) continue
        delete store.state.entries[entry.id]
        removed += 1
      }
      await store.persist()
      return { removed }
    },

    /** List, create, rename, or delete bookmark folders. */
    async folders(payload) {
      const action = typeof payload?.action === 'string' ? payload.action : 'list'
      if (action === 'list') return folderView()
      if (action === 'create') {
        const folderName = textOf(payload?.name, MAX_FOLDER_CHARS)
        if (folderName === '') throw new HttpError(400, 'empty-name', 'give the folder a name')
        const duplicate = Object.values(store.state.folders).some((folder) => folder.name.toLowerCase() === folderName.toLowerCase())
        if (duplicate) throw new HttpError(409, 'duplicate-name', 'a folder with that name already exists')
        const order = Object.values(store.state.folders).reduce((max, folder) => Math.max(max, folder.order), 0) + 1
        const folder = { id: randomUUID(), name: folderName, createdAt: now(), order }
        store.state.folders[folder.id] = folder
        await store.persist()
        return { folders: folderView().folders, unfiled: folderView().unfiled, folder: clone(folder) }
      }
      if (action === 'rename') {
        const folder = requireFolder(payload)
        const folderName = textOf(payload?.name, MAX_FOLDER_CHARS)
        if (folderName === '') throw new HttpError(400, 'empty-name', 'give the folder a name')
        const duplicate = Object.values(store.state.folders)
          .some((candidate) => candidate.id !== folder.id && candidate.name.toLowerCase() === folderName.toLowerCase())
        if (duplicate) throw new HttpError(409, 'duplicate-name', 'a folder with that name already exists')
        folder.name = folderName
        await store.persist()
        return { folders: folderView().folders, unfiled: folderView().unfiled, folder: clone(folder) }
      }
      if (action === 'remove') {
        const folder = requireFolder(payload)
        delete store.state.folders[folder.id]
        for (const entry of allEntries()) {
          if (entry.folderId === folder.id) entry.folderId = null
        }
        await store.persist()
        return { folders: folderView().folders, unfiled: folderView().unfiled }
      }
      throw new HttpError(400, 'bad-action', `unknown folder action "${action}"`)
    },

    /**
     * Ask one question over SSE. Validation and model resolution happen before
     * headers, so failures there still answer as ordinary JSON.
     * @param payload - question, session id, context switch, force switch.
     * @param response - SSE response.
     * @param disconnect - client-disconnect signal.
     */
    async ask(payload, response, disconnect) {
      const question = textOf(payload?.question, MAX_QUESTION_CHARS)
      if (question === '') throw new HttpError(400, 'empty-question', 'write a question first')
      const key = questionKey(question)
      if (key === '') throw new HttpError(400, 'empty-question', 'write a question first')
      const force = payload?.force === true
      const useContext = payload?.useContext === true
      const sessionId = typeof payload?.sessionId === 'string' && payload.sessionId !== '' ? payload.sessionId : null
      const route = resolveRoute()
      const llm = ctx.get('llm')
      if (llm === undefined) throw new HttpError(503, 'llm-unavailable', 'the llm service is not mounted in this profile')

      await store.ensure()
      const existing = exactMatch(key)

      if (existing !== undefined && !force) {
        existing.askCount += 1
        existing.lastAskedAt = now()
        await store.persist()
        sseStart(response)
        sseSend(response, 'reuse', view(existing))
        sseSend(response, 'done', { entry: view(existing), reused: true })
        response.end()
        return
      }

      const excerpt = useContext ? conversationExcerpt(ctx, sessionId) : null
      const contextUsed = excerpt !== null
      const system = contextUsed ? `${SYSTEM_PROMPT}\n${CONTEXT_PROMPT.join('\n')}\n${excerpt}` : SYSTEM_PROMPT
      const messages = [{ role: 'user', content: [{ type: 'text', text: question }] }]
      const timeout = AbortSignal.timeout(ASK_TIMEOUT_MS)
      const signal = disconnect === undefined ? timeout : AbortSignal.any([disconnect, timeout])
      // Do not freeze this object: AbortSignal.any registers dependent signals
      // on both inputs, so freezing the options would break cancellation.
      const options = {
        provider: route.provider,
        model: route.model,
        system,
        messages,
        maxTokens: DEFAULT_MAX_TOKENS,
        signal,
      }

      sseStart(response)
      sseSend(response, 'start', { question, contextUsed, provider: route.provider, model: route.model })

      let answer = ''
      let finish
      try {
        for await (const chunk of llm.stream(options)) {
          if (chunk.type === 'text-delta') {
            answer += chunk.text
            sseSend(response, 'delta', { text: chunk.text })
            continue
          }
          if (chunk.type === 'finish') finish = chunk.reason
        }
      } catch (error) {
        if (signal.aborted) {
          sseSend(response, 'error', describeFailure(signal))
        } else {
          warn('model stream failed', error)
          sseSend(response, 'error', { code: 'model-error', message: error instanceof Error ? error.message : String(error) })
        }
        if (!response.writableEnded) response.end()
        return
      }

      if (finish?.kind === 'error') {
        sseSend(response, 'error', { code: 'model-error', message: finish.failure.message })
        if (!response.writableEnded) response.end()
        return
      }
      if (finish?.kind === 'aborted') {
        sseSend(response, 'error', describeFailure(signal))
        if (!response.writableEnded) response.end()
        return
      }

      const trimmed = answer.trim()
      if (trimmed === '') {
        sseSend(response, 'error', { code: 'empty-answer', message: 'the model returned an empty answer; try again' })
        if (!response.writableEnded) response.end()
        return
      }

      const truncated = finish?.kind === 'max-tokens' || trimmed.length > MAX_ANSWER_CHARS
      const storedAnswer = trimmed.slice(0, MAX_ANSWER_CHARS)
      const timestamp = now()
      let entry
      if (existing !== undefined) {
        entry = existing
        entry.answer = storedAnswer
        entry.answeredAt = timestamp
        entry.lastAskedAt = timestamp
        entry.updatedAt = timestamp
        entry.askCount += 1
        entry.provider = route.provider
        entry.model = route.model
        entry.contextUsed = contextUsed
        entry.contextSessionId = contextUsed ? sessionId : null
        entry.truncated = truncated
      } else {
        entry = {
          id: randomUUID(),
          question,
          normalized: key,
          answer: storedAnswer,
          createdAt: timestamp,
          answeredAt: timestamp,
          lastAskedAt: timestamp,
          updatedAt: timestamp,
          askCount: 1,
          favorite: false,
          favoritedAt: null,
          folderId: null,
          tags: [],
          provider: route.provider,
          model: route.model,
          contextUsed,
          contextSessionId: contextUsed ? sessionId : null,
          truncated,
        }
        store.state.entries[entry.id] = entry
      }
      prune()
      await store.persist()
      sseSend(response, 'done', { entry: view(entry), reused: false, regenerated: existing !== undefined })
      response.end()
    },
  }
}

// ---------------------------------------------------------------------------
// Plugin body
// ---------------------------------------------------------------------------

/**
 * Mount the quick-ask API route.
 * @param ctx - plugin context.
 */
export function apply(ctx) {
  const warn = (message, error) => {
    try {
      const detail = error instanceof Error ? `${error.message}` : error === undefined ? '' : String(error)
      ctx.logger?.warn?.(`quick-ask: ${message}${detail === '' ? '' : ` (${detail})`}`)
    } catch {
      // Logging must never break the dialog.
    }
  }

  const store = createStore(warn)
  const operations = createOperations(ctx, store, warn)

  // Warm the store so the first list call does not race the first ask.
  void store.ensure().catch((error) => warn('could not load state', error))

  ctx.inject(['webServer'], (webCtx) => {
    webCtx.effect(() => webCtx.webServer.register({
      kind: 'prefix',
      path: API_PATH,
      auth: 'required',
      handler: async (request, response, peer) => {
        if (!isOwnerRequest(peer, request)) {
          sendJson(response, 403, { ok: false, error: { code: 'forbidden', message: 'owner access required' } })
          return
        }
        if (request.method !== 'POST') {
          response.setHeader('allow', 'POST')
          sendJson(response, 405, { ok: false, error: { code: 'method-error', message: 'POST only' } })
          return
        }
        let method
        try {
          method = new URL(String(request.url), 'http://dsh.internal').pathname.slice(API_PATH.length).replace(/^\//, '')
        } catch {
          method = ''
        }
        const handler = method !== '' && !method.includes('/') && Object.hasOwn(operations, method)
          ? operations[method]
          : undefined
        if (typeof handler !== 'function') {
          sendJson(response, 404, { ok: false, error: { code: 'not-found', message: `unknown method "${method}"` } })
          return
        }

        // `ask` streams its own Server-Sent Events after validation.
        if (method === 'ask') {
          let payload
          try {
            payload = await readJsonBody(request)
          } catch (error) {
            const wire = wireError(error)
            sendJson(response, error instanceof HttpError ? error.status : 400, { ok: false, error: wire })
            return
          }
          const disconnect = new AbortController()
          const onClose = () => {
            if (!response.writableFinished) disconnect.abort(new Error('client disconnected'))
          }
          response.on('close', onClose)
          try {
            await operations.ask(payload, response, disconnect.signal)
          } catch (error) {
            if (!response.headersSent) {
              const wire = wireError(error)
              sendJson(response, error instanceof HttpError ? error.status : 500, { ok: false, error: wire })
              return
            }
            if (!response.writableEnded) {
              sseSend(response, 'error', wireError(error))
              response.end()
            }
          } finally {
            response.off('close', onClose)
          }
          return
        }

        try {
          const payload = await readJsonBody(request)
          await store.ensure()
          const value = await handler(payload)
          sendJson(response, 200, { ok: true, value })
        } catch (error) {
          if (error instanceof HttpError) {
            sendJson(response, error.status, { ok: false, error: wireError(error) })
            return
          }
          warn(`API method "${method}" failed`, error)
          sendJson(response, 500, { ok: false, error: wireError(error) })
        }
      },
    }), 'quick-ask: client API route')
  })
}
