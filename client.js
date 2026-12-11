/**
 * Quick ask — Client half.
 *
 * A sparkle button in the Session header opens a floating dialog pinned to the
 * bottom-right corner. The dialog has three views:
 *
 *   - Ask: one question, a streaming answer, duplicate reuse, and actions.
 *   - History: every stored question, searchable and deletable.
 *   - Bookmarks: favorited answers organized by folder and tags.
 *
 * The header button and the dialog are separate slot entries sharing one
 * module-level store, so the dialog lives in `shell.overlay` (frame-wide) and
 * survives Session switches while the button that opened it can come and go.
 *
 * The panel talks to the Host half over `POST /quick-ask/api/<method>`; `ask`
 * streams Server-Sent Events. All copy is localized through `ctx.locale`.
 */
window.__ModuleLoader__.load({
  id: 'dsh-side-ask',
  factory(require) {
    const React = require('react')
    const { createPortal } = require('react-dom')
    const h = React.createElement

    /** Dictionary namespace. */
    const NS = 'quickAsk'
    /** Host route prefix. */
    const API = 'quick-ask/api'
    /** Remembered preferences. */
    const LS_CONTEXT = 'dsh.quickAsk.useContext'
    const LS_TAB = 'dsh.quickAsk.tab'

    // -----------------------------------------------------------------
    // Copy
    // -----------------------------------------------------------------

    const en = {
      'panel.title': 'Quick ask',
      'panel.subtitle': 'Temporary Q&A · reuses saved answers',
      'panel.close': 'Close',
      'entry.label': 'Quick ask',
      'entry.tooltip': 'Ask a quick question without interrupting the conversation',
      'tabs.ask': 'Ask',
      'tabs.history': 'History',
      'tabs.favorites': 'Bookmarks',
      'ask.placeholder': 'Ask about a name, a mechanism, or a new technology…',
      'ask.send': 'Send',
      'ask.thinking': 'Thinking…',
      'ask.context': 'Use this conversation',
      'ask.contextHint': 'Attach the last few messages as background for ambiguous references.',
      'ask.contextOff': 'No conversation to attach',
      'ask.hint': 'Enter to send · Shift+Enter for a new line',
      'ask.emptyTitle': 'Ask anything small',
      'ask.emptyBody': 'A name, a mechanism, a new technology. The conversation stays where it is.',
      'ask.example1': 'Explain a SIP transaction',
      'ask.example2': 'What is the KV cache in a Transformer?',
      'ask.example3': 'How does MCP differ from function calling?',
      'ask.questionLabel': 'You ask',
      'ask.answerLabel': 'Answer',
      'ask.reused': 'You asked this before, so the saved answer is shown',
      'ask.reusedMeta': 'answered {time} · asked {n} times',
      'ask.regenerate': 'Regenerate',
      'ask.regenerating': 'Regenerating…',
      'ask.similar': 'Similar questions in history — pick one to reuse it',
      'ask.similarScore': '{score}% similar',
      'ask.reuse': 'Reuse saved answer',
      'ask.failed': 'No answer yet',
      'ask.retry': 'Try again',
      'ask.truncated': 'The answer reached the length limit and may be incomplete.',
      'ask.contextUsed': 'Used this conversation as background',
      'ask.copy': 'Copy',
      'ask.copied': 'Copied',
      'ask.favorite': 'Bookmark',
      'ask.unfavorite': 'Remove bookmark',
      'ask.organize': 'Organize',
      'ask.askAgain': 'Ask again',
      'ask.model': '{provider} / {model}',
      'ask.you': 'You',
      'ask.answerTitle': 'Answer',
      'history.search': 'Search questions, answers, or tags',
      'history.empty': 'No history yet. Every question you ask stays here.',
      'history.emptySearch': 'No question matches that search.',
      'history.count': '{n} questions',
      'history.clear': 'Clear unbookmarked',
      'history.clearConfirm': 'Click again to clear',
      'history.cleared': 'Cleared {n} questions',
      'favorites.search': 'Search bookmarks',
      'favorites.empty': 'No bookmarks yet. The star on an answer saves it here.',
      'favorites.emptyFolder': 'This folder is empty.',
      'favorites.emptyBody': 'The star on an answer saves it here, with folders and tags to keep it tidy.',
      'favorites.all': 'All',
      'favorites.unfiled': 'Unfiled',
      'favorites.newFolder': 'New folder',
      'favorites.folderName': 'Folder name',
      'favorites.create': 'Create',
      'favorites.rename': 'Rename',
      'favorites.deleteFolder': 'Delete folder',
      'favorites.deleteFolderConfirm': 'Click again to delete · its answers move to Unfiled',
      'favorites.moveTo': 'Folder',
      'favorites.tags': 'Tags',
      'favorites.addTag': 'Add a tag',
      'favorites.removeTag': 'Remove tag {tag}',
      'favorites.none': 'Unfiled',
      'detail.back': 'Back',
      'detail.askedTimes': 'asked {n} times',
      'detail.lastAsked': 'last asked {time}',
      'detail.contextUsed': 'with conversation',
      'detail.copyFailed': 'Copy failed',
      'common.loading': 'Loading…',
      'common.error': 'Could not load: {message}',
      'common.retry': 'Retry',
      'common.cancel': 'Cancel',
      'common.save': 'Save',
      'common.delete': 'Delete',
      'common.deleteConfirm': 'Click again to delete',
      'common.justNow': 'just now',
      'common.minutesAgo': '{n} min ago',
      'common.hoursAgo': '{n} h ago',
      'common.daysAgo': '{n} d ago',
      'common.questions': '{n}',
      'common.unknown': 'unknown',
    }

    const zh = {
      'panel.title': '速问',
      'panel.subtitle': '临时问答 · 自动复用历史答案',
      'panel.close': '关闭',
      'entry.label': '速问',
      'entry.tooltip': '不打断对话，随手问一句',
      'tabs.ask': '提问',
      'tabs.history': '历史',
      'tabs.favorites': '收藏',
      'ask.placeholder': '问一个名字、原理或新技术…',
      'ask.send': '发送',
      'ask.thinking': '正在想…',
      'ask.context': '结合当前对话',
      'ask.contextHint': '把最近几条消息作为背景，帮助消解模糊指代。',
      'ask.contextOff': '当前没有可结合的对话',
      'ask.hint': 'Enter 发送 · Shift+Enter 换行',
      'ask.emptyTitle': '随手问一句',
      'ask.emptyBody': '解释名字、拆解原理、看看新技术。对话停在原处，不被打断。',
      'ask.example1': '解释一下 SIP 事务',
      'ask.example2': 'Transformer 的 KV cache 是什么',
      'ask.example3': 'MCP 和 function calling 有什么区别',
      'ask.questionLabel': '你问',
      'ask.answerLabel': '回答',
      'ask.reused': '问过这个问题，直接给出历史答案',
      'ask.reusedMeta': '上次回答于 {time} · 问过 {n} 次',
      'ask.regenerate': '重新生成',
      'ask.regenerating': '正在重新生成…',
      'ask.similar': '历史里有相似的问题，点一下直接复用',
      'ask.similarScore': '相似度 {score}%',
      'ask.reuse': '用历史答案',
      'ask.failed': '没有拿到答案',
      'ask.retry': '重试',
      'ask.truncated': '回答达到长度上限，可能不完整。',
      'ask.contextUsed': '已结合当前对话',
      'ask.copy': '复制',
      'ask.copied': '已复制',
      'ask.favorite': '收藏',
      'ask.unfavorite': '取消收藏',
      'ask.organize': '整理',
      'ask.askAgain': '再问一次',
      'ask.model': '{provider} / {model}',
      'ask.you': '你',
      'ask.answerTitle': '回答',
      'history.search': '搜索问题、答案或标签',
      'history.empty': '还没有历史。问过的每个问题都会留在这里。',
      'history.emptySearch': '没有匹配的问题。',
      'history.count': '{n} 个问题',
      'history.clear': '清空未收藏',
      'history.clearConfirm': '再点一次清空',
      'history.cleared': '已清空 {n} 个问题',
      'favorites.search': '搜索收藏',
      'favorites.empty': '还没有收藏。点回答上的星标，问答就会收进来。',
      'favorites.emptyFolder': '这个收藏夹还是空的。',
      'favorites.emptyBody': '回答上的星标会把问答收进来，还可以用收藏夹和标签整理。',
      'favorites.all': '全部',
      'favorites.unfiled': '未分类',
      'favorites.newFolder': '新建收藏夹',
      'favorites.folderName': '收藏夹名称',
      'favorites.create': '创建',
      'favorites.rename': '重命名',
      'favorites.deleteFolder': '删除收藏夹',
      'favorites.deleteFolderConfirm': '再点一次删除 · 里面的问答会移到未分类',
      'favorites.moveTo': '收藏夹',
      'favorites.tags': '标签',
      'favorites.addTag': '添加标签',
      'favorites.removeTag': '移除标签 {tag}',
      'favorites.none': '未分类',
      'detail.back': '返回',
      'detail.askedTimes': '问过 {n} 次',
      'detail.lastAsked': '上次提问 {time}',
      'detail.contextUsed': '含对话背景',
      'detail.copyFailed': '复制失败',
      'common.loading': '加载中…',
      'common.error': '读取失败：{message}',
      'common.retry': '重试',
      'common.cancel': '取消',
      'common.save': '保存',
      'common.delete': '删除',
      'common.deleteConfirm': '再点一次删除',
      'common.justNow': '刚刚',
      'common.minutesAgo': '{n} 分钟前',
      'common.hoursAgo': '{n} 小时前',
      'common.daysAgo': '{n} 天前',
      'common.questions': '{n}',
      'common.unknown': '未知',
    }

    /** Render `{name}` placeholders. */
    function format(template, values) {
      return String(template).replace(/\{(\w+)\}/g, (match, key) => {
        const value = values === undefined ? undefined : values[key]
        return value === undefined ? match : String(value)
      })
    }

    /** Human time for one stored timestamp. */
    function relativeTime(timestamp, t) {
      if (typeof timestamp !== 'number' || !Number.isFinite(timestamp)) return t('common.unknown')
      const delta = Date.now() - timestamp
      if (delta < 60_000) return t('common.justNow')
      if (delta < 3_600_000) return format(t('common.minutesAgo'), { n: Math.floor(delta / 60_000) })
      if (delta < 86_400_000) return format(t('common.hoursAgo'), { n: Math.floor(delta / 3_600_000) })
      if (delta < 7 * 86_400_000) return format(t('common.daysAgo'), { n: Math.floor(delta / 86_400_000) })
      return new Date(timestamp).toLocaleDateString()
    }

    /** Read one boolean preference. */
    function readBool(key, fallback) {
      try {
        const raw = window.localStorage.getItem(key)
        if (raw === null) return fallback
        return raw === '1'
      } catch {
        return fallback
      }
    }

    /** Persist one boolean preference. */
    function writeBool(key, value) {
      try {
        window.localStorage.setItem(key, value ? '1' : '0')
      } catch {
        // A blocked storage area must not break the panel.
      }
    }

    /** Read one string preference. */
    function readString(key, fallback) {
      try {
        return window.localStorage.getItem(key) ?? fallback
      } catch {
        return fallback
      }
    }

    /** Persist one string preference. */
    function writeString(key, value) {
      try {
        window.localStorage.setItem(key, value)
      } catch {
        // Ignore a blocked storage area.
      }
    }

    // -----------------------------------------------------------------
    // Transport
    // -----------------------------------------------------------------

    /** A failed API call carrying the wire code. */
    class ApiError extends Error {
      constructor(code, message) {
        super(message)
        this.code = code
      }
    }

    /**
     * Resolve one API method against the page's own directory, so a GUI served
     * under a reverse-proxy prefix still reaches the Host.
     * @param method - wire method name.
     * @returns the absolute request URL.
     */
    function routeUrl(method) {
      const base = typeof document === 'undefined' ? 'http://dsh.internal/' : document.baseURI
      let url
      try {
        url = new URL(base)
      } catch {
        url = new URL('http://dsh.internal/')
      }
      url.hash = ''
      url.search = ''
      if (!url.pathname.endsWith('/')) url.pathname = `${url.pathname.slice(0, url.pathname.lastIndexOf('/') + 1)}`
      return new URL(`${API}/${method}`, url).href
    }

    /**
     * Call one non-streaming Host method.
     * @param method - wire method name.
     * @param payload - JSON object body.
     * @returns the unwrapped value.
     */
    async function call(method, payload) {
      let response
      try {
        response = await fetch(routeUrl(method), {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload ?? {}),
          credentials: 'same-origin',
        })
      } catch (error) {
        throw new ApiError('network', error instanceof Error ? error.message : String(error))
      }
      const parsed = await response.json().catch(() => null)
      if (!response.ok || parsed === null || parsed.ok !== true) {
        throw new ApiError(parsed?.error?.code ?? 'http', parsed?.error?.message ?? `HTTP ${response.status}`)
      }
      return parsed.value
    }

    /** Parse one SSE frame. */
    function parseFrame(frame) {
      let event = 'message'
      const data = []
      for (const line of frame.split('\n')) {
        if (line.startsWith('event:')) event = line.slice(6).trim()
        else if (line.startsWith('data:')) data.push(line.slice(5).trim())
      }
      if (data.length === 0) return null
      try {
        return { event, data: JSON.parse(data.join('\n')) }
      } catch {
        return null
      }
    }

    /**
     * Ask one question and consume the Server-Sent Events answer.
     * @param payload - question, Session, context switch, force switch.
     * @param handlers - reuse/start/delta/done/error callbacks.
     * @param signal - caller cancellation.
     * @returns fulfillment when the stream closes.
     */
    async function askStream(payload, handlers, signal) {
      let response
      try {
        response = await fetch(routeUrl('ask'), {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
          credentials: 'same-origin',
          signal,
        })
      } catch (error) {
        if (signal?.aborted) return
        throw new ApiError('network', error instanceof Error ? error.message : String(error))
      }
      if (!response.ok) {
        const parsed = await response.json().catch(() => null)
        throw new ApiError(parsed?.error?.code ?? 'http', parsed?.error?.message ?? `HTTP ${response.status}`)
      }
      if (response.body === null) throw new ApiError('stream', 'streaming is unavailable in this browser')
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      for (;;) {
        const { value, done } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        let boundary = buffer.indexOf('\n\n')
        while (boundary !== -1) {
          const frame = buffer.slice(0, boundary)
          buffer = buffer.slice(boundary + 2)
          const parsed = parseFrame(frame)
          if (parsed !== null) {
            if (parsed.event === 'reuse') handlers.onReuse(parsed.data)
            else if (parsed.event === 'start') handlers.onStart(parsed.data)
            else if (parsed.event === 'delta') handlers.onDelta(String(parsed.data?.text ?? ''))
            else if (parsed.event === 'done') handlers.onDone(parsed.data)
            else if (parsed.event === 'error') handlers.onError(parsed.data)
          }
          boundary = buffer.indexOf('\n\n')
        }
      }
    }

    /** Copy text with a hidden-textarea fallback. */
    async function copyText(text) {
      try {
        await navigator.clipboard.writeText(text)
        return true
      } catch {
        try {
          const area = document.createElement('textarea')
          area.value = text
          area.style.position = 'fixed'
          area.style.opacity = '0'
          document.body.appendChild(area)
          area.select()
          const copied = document.execCommand('copy')
          area.remove()
          return copied
        } catch {
          return false
        }
      }
    }

    // -----------------------------------------------------------------
    // Panel store (shared by the header button and the overlay dialog)
    // -----------------------------------------------------------------

    function createPanelStore() {
      let state = {
        open: false,
        sessionId: null,
        tab: readString(LS_TAB, 'ask'),
        draft: null,
        rev: 0,
      }
      const listeners = new Set()
      /** Replace the snapshot and wake every reader. */
      function publish(patch) {
        state = { ...state, ...patch }
        for (const listener of [...listeners]) listener()
      }
      return {
        get: () => state,
        subscribe(listener) {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
        open(sessionId) {
          publish({ open: true, sessionId: sessionId ?? null })
        },
        close() {
          publish({ open: false })
        },
        toggle(sessionId) {
          if (state.open && state.sessionId === (sessionId ?? null)) publish({ open: false })
          else publish({ open: true, sessionId: sessionId ?? null })
        },
        setTab(tab) {
          writeString(LS_TAB, tab)
          publish({ tab })
        },
        draft(question) {
          publish({ draft: { question, nonce: Date.now() }, tab: 'ask', open: true })
        },
        bump() {
          publish({ rev: state.rev + 1 })
        },
      }
    }

    const panel = createPanelStore()

    /** Read the shared panel snapshot. */
    function usePanel() {
      return React.useSyncExternalStore(panel.subscribe, panel.get, panel.get)
    }

    // -----------------------------------------------------------------
    // Hooks
    // -----------------------------------------------------------------

    /** Debounce one changing value. */
    function useDebounced(value, delay) {
      const [debounced, setDebounced] = React.useState(value)
      React.useEffect(() => {
        const timer = setTimeout(() => setDebounced(value), delay)
        return () => clearTimeout(timer)
      }, [value, delay])
      return debounced
    }

    /** Track whether a transient flag is still true (for "Copied" labels). */
    function useTransient(timeout) {
      const [value, setValue] = React.useState(false)
      const timer = React.useRef(null)
      const show = React.useCallback(() => {
        setValue(true)
        if (timer.current !== null) clearTimeout(timer.current)
        timer.current = setTimeout(() => setValue(false), timeout)
      }, [timeout])
      React.useEffect(() => () => { if (timer.current !== null) clearTimeout(timer.current) }, [])
      return [value, show]
    }

    // -----------------------------------------------------------------
    // Styles
    // -----------------------------------------------------------------

    const CSS = `
      .dqa-btnReset { border: 0; background: transparent; font: inherit; color: inherit; padding: 0; cursor: pointer; }
      .dqa-root { position: fixed; inset: 0; z-index: 60; pointer-events: none; }
      .dqa-root[data-open="false"] { display: none; }
      .dqa-panel {
        position: absolute; right: 20px; bottom: 20px;
        width: 462px; height: min(680px, calc(100vh - 40px));
        display: flex; flex-direction: column; overflow: hidden;
        background: var(--dsw-alias-bg-layer-1, #ffffff);
        background-image: linear-gradient(var(--dsw-alias-bg-overlay, rgba(255,255,255,0.94)), var(--dsw-alias-bg-overlay, rgba(255,255,255,0.94)));
        color: var(--dsw-alias-label-primary, #1f2329);
        border: 0.5px solid var(--dsw-alias-border-l2, rgba(0,0,0,0.14));
        border-radius: var(--dsw-radius-lg, 14px);
        box-shadow: 0 18px 48px rgba(15, 23, 42, 0.18), 0 2px 8px rgba(15, 23, 42, 0.08);
        pointer-events: auto; animation: dqa-rise 160ms ease-out;
        font-family: inherit; box-sizing: border-box;
      }
      @keyframes dqa-rise { from { opacity: 0; transform: translateY(8px) scale(0.99); } to { opacity: 1; transform: none; } }
      @media (prefers-reduced-motion: reduce) { .dqa-panel { animation: none; } }
      @media (max-width: 560px) {
        .dqa-panel { right: 8px; left: 8px; bottom: 8px; width: auto; height: min(720px, calc(100vh - 16px)); }
      }
      .dqa-head { display: flex; align-items: center; gap: 10px; padding: 14px 12px 8px 16px; flex: none; }
      .dqa-headIcon {
        width: 30px; height: 30px; border-radius: 9px; flex: none;
        display: flex; align-items: center; justify-content: center;
        color: #ffffff; background: linear-gradient(135deg, #2f8fe0, #0d4f86);
      }
      .dqa-headText { flex: 1; min-width: 0; }
      .dqa-title { font-size: 14px; line-height: 20px; font-weight: 600; }
      .dqa-sub { margin-top: 1px; font-size: 11px; line-height: 15px; color: var(--dsw-alias-label-secondary, #646a73); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .dqa-iconBtn {
        width: 28px; height: 28px; border-radius: 7px; flex: none;
        display: inline-flex; align-items: center; justify-content: center;
        color: var(--dsw-alias-label-secondary, #646a73);
        border: 0; background: transparent; cursor: pointer;
      }
      .dqa-iconBtn:hover { background: var(--dsw-alias-bg-layer-2, rgba(0,0,0,0.05)); color: var(--dsw-alias-label-primary, #1f2329); }
      .dqa-iconBtn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #2f6fed); outline-offset: 1px; }
      .dqa-tabs { display: flex; gap: 4px; padding: 0 14px 10px; flex: none; }
      .dqa-tabBtn {
        flex: 1; height: 30px; border-radius: 8px; border: 0; cursor: pointer;
        background: transparent; color: var(--dsw-alias-label-secondary, #646a73);
        font: inherit; font-size: 12px; display: inline-flex; align-items: center; justify-content: center; gap: 5px;
      }
      .dqa-tabBtn:hover { background: var(--dsw-alias-bg-layer-2, rgba(0,0,0,0.04)); }
      .dqa-tabBtn[aria-selected="true"] { background: var(--dsw-alias-bg-layer-2, rgba(0,0,0,0.06)); color: var(--dsw-alias-label-primary, #1f2329); font-weight: 500; }
      .dqa-tabBtn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #2f6fed); outline-offset: -1px; }
      .dqa-tabCount { font-size: 10.5px; color: var(--dsw-alias-label-secondary, #646a73); }
      .dqa-body { flex: 1; min-height: 0; display: flex; border-top: 0.5px solid var(--dsw-alias-border-l1, rgba(0,0,0,0.08)); }
      .dqa-tab { flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column; }
      .dqa-tab[hidden] { display: none !important; }
      .dqa-ask { display: flex; flex-direction: column; }
      .dqa-thread { flex: 1; min-height: 0; overflow-y: auto; padding: 14px 16px 8px; }
      .dqa-thread::-webkit-scrollbar, .dqa-scroll::-webkit-scrollbar { width: 8px; }
      .dqa-thread::-webkit-scrollbar-thumb, .dqa-scroll::-webkit-scrollbar-thumb { background: var(--dsw-alias-border-l2, rgba(0,0,0,0.14)); border-radius: 4px; }
      .dqa-qBubble { background: var(--dsw-alias-bg-layer-2, rgba(0,0,0,0.05)); border-radius: 11px; padding: 8px 12px 9px; margin-bottom: 12px; }
      .dqa-qLabel { display: block; font-size: 10px; line-height: 14px; letter-spacing: 0.04em; text-transform: uppercase; color: var(--dsw-alias-label-secondary, #646a73); margin-bottom: 2px; }
      .dqa-qText { font-size: 13px; line-height: 20px; white-space: pre-wrap; overflow-wrap: anywhere; }
      .dqa-answer { font-size: 13px; line-height: 1.66; }
      .dqa-answerHead { display: flex; align-items: center; gap: 7px; color: var(--dsw-alias-label-secondary, #646a73); font-size: 11px; line-height: 16px; margin-bottom: 5px; min-width: 0; }
      .dqa-answerHeadText { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .dqa-headSpacer { flex: 1; }
      .dqa-headAction { width: 22px; height: 22px; flex: none; border: 0; border-radius: 5px; background: transparent; color: var(--dsw-alias-label-secondary, #646a73); cursor: pointer; display: inline-flex; align-items: center; justify-content: center; }
      .dqa-headAction:hover { background: var(--dsw-alias-bg-layer-2, rgba(0,0,0,0.05)); color: var(--dsw-alias-label-primary, #1f2329); }
      .dqa-headAction[data-on="true"] { color: var(--dsw-alias-state-warn-primary, #b7791f); }
      .dqa-headAction[data-copied="true"] { color: var(--dsw-alias-state-success-primary, #1a7f37); }
      .dqa-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--dsw-alias-brand-primary, #2f6fed); flex: none; animation: dqa-blink 1s ease-in-out infinite; }
      @keyframes dqa-blink { 0%, 100% { opacity: 0.25; } 50% { opacity: 1; } }
      .dqa-stream { font-size: 13px; line-height: 1.66; white-space: pre-wrap; overflow-wrap: anywhere; }
      .dqa-caret { display: inline-block; width: 7px; height: 14px; margin-left: 2px; vertical-align: -2px; background: var(--dsw-alias-brand-primary, #2f6fed); animation: dqa-caret 1s steps(1) infinite; }
      @keyframes dqa-caret { 50% { opacity: 0; } }
      .dqa-md { overflow-wrap: anywhere; }
      .dqa-md p { margin: 0 0 8px; }
      .dqa-md p:last-child { margin-bottom: 0; }
      .dqa-md h1, .dqa-md h2, .dqa-md h3, .dqa-md h4 { margin: 12px 0 6px; line-height: 1.4; font-weight: 600; }
      .dqa-md h1 { font-size: 15px; } .dqa-md h2 { font-size: 14px; } .dqa-md h3, .dqa-md h4 { font-size: 13px; }
      .dqa-md ul, .dqa-md ol { margin: 4px 0 8px; padding-left: 20px; }
      .dqa-md li { margin: 2px 0; }
      .dqa-md blockquote { margin: 8px 0; padding: 2px 10px; border-left: 2px solid var(--dsw-alias-border-l2, rgba(0,0,0,0.16)); color: var(--dsw-alias-label-secondary, #646a73); }
      .dqa-md hr { border: 0; border-top: 0.5px solid var(--dsw-alias-border-l1, rgba(0,0,0,0.1)); margin: 10px 0; }
      .dqa-md a { color: var(--dsw-alias-brand-primary, #2f6fed); text-decoration: none; }
      .dqa-md a:hover { text-decoration: underline; }
      .dqa-inlineCode {
        font-family: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, monospace);
        font-size: 0.91em; padding: 1px 4px; border-radius: 4px;
        background: var(--dsw-alias-bg-layer-2, rgba(0,0,0,0.06));
        border: 0.5px solid var(--dsw-alias-border-l1, rgba(0,0,0,0.07));
      }
      .dqa-code { margin: 8px 0 10px; border-radius: 9px; overflow: hidden; border: 0.5px solid var(--dsw-alias-border-l2, rgba(0,0,0,0.12)); background: var(--dsw-alias-bg-layer-2, rgba(0,0,0,0.04)); }
      .dqa-codeHead { display: flex; align-items: center; gap: 8px; padding: 4px 6px 4px 10px; color: var(--dsw-alias-label-secondary, #646a73); font-size: 10.5px; border-bottom: 0.5px solid var(--dsw-alias-border-l1, rgba(0,0,0,0.08)); }
      .dqa-codeLang { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .dqa-codeCopy { border: 0; background: transparent; color: inherit; font: inherit; cursor: pointer; padding: 2px 6px; border-radius: 5px; }
      .dqa-codeCopy:hover { background: var(--dsw-alias-bg-layer-1, rgba(0,0,0,0.05)); color: var(--dsw-alias-label-primary, #1f2329); }
      .dqa-code pre { margin: 0; padding: 10px 12px; overflow-x: auto; }
      .dqa-code code { font-family: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, monospace); font-size: 11.5px; line-height: 1.6; white-space: pre; }
      .dqa-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 2px; margin-top: 8px; }
      .dqa-action {
        display: inline-flex; align-items: center; gap: 4px; height: 26px; padding: 0 7px;
        border: 0; border-radius: 6px; background: transparent; cursor: pointer;
        color: var(--dsw-alias-label-secondary, #646a73); font: inherit; font-size: 11px;
      }
      .dqa-action:hover { background: var(--dsw-alias-bg-layer-2, rgba(0,0,0,0.05)); color: var(--dsw-alias-label-primary, #1f2329); }
      .dqa-action:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #2f6fed); outline-offset: 1px; }
      .dqa-action[data-on="true"] { color: var(--dsw-alias-state-warn-primary, #b7791f); }
      .dqa-action[data-danger="true"] { color: var(--dsw-alias-state-error-primary, #c0392b); }
      .dqa-action:disabled { opacity: 0.45; cursor: default; }
      .dqa-reuse {
        display: flex; align-items: flex-start; gap: 8px; margin: 0 0 10px;
        padding: 8px 10px; border-radius: 9px; font-size: 11.5px; line-height: 17px;
        color: var(--dsw-alias-label-secondary, #646a73);
        background: color-mix(in srgb, var(--dsw-alias-brand-primary, #2f6fed) 7%, transparent);
        border: 0.5px solid color-mix(in srgb, var(--dsw-alias-brand-primary, #2f6fed) 22%, transparent);
      }
      .dqa-reuseIcon { flex: none; margin-top: 1px; color: var(--dsw-alias-brand-primary, #2f6fed); }
      .dqa-reuseText { flex: 1; min-width: 0; }
      .dqa-linkBtn { border: 0; background: transparent; color: var(--dsw-alias-brand-primary, #2f6fed); font: inherit; font-size: 11.5px; cursor: pointer; padding: 0; white-space: nowrap; }
      .dqa-linkBtn:hover { text-decoration: underline; }
      .dqa-composer { flex: none; padding: 10px 14px 11px; border-top: 0.5px solid var(--dsw-alias-border-l1, rgba(0,0,0,0.08)); }
      .dqa-hintCard { display: flex; align-items: flex-start; gap: 7px; margin-bottom: 8px; padding: 7px 9px; border-radius: 8px; font-size: 11.5px; line-height: 16px; color: var(--dsw-alias-label-secondary, #646a73); background: var(--dsw-alias-bg-layer-2, rgba(0,0,0,0.04)); }
      .dqa-hintText { flex: 1; min-width: 0; }
      .dqa-suggest { margin-bottom: 8px; }
      .dqa-suggestTitle { font-size: 10.5px; color: var(--dsw-alias-label-secondary, #646a73); margin-bottom: 3px; }
      .dqa-suggestList { display: flex; flex-direction: column; gap: 1px; }
      .dqa-suggestItem { text-align: start; border: 0; background: transparent; font: inherit; font-size: 11.5px; line-height: 17px; color: var(--dsw-alias-label-primary, #1f2329); padding: 4px 6px; border-radius: 6px; cursor: pointer; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .dqa-suggestItem:hover { background: var(--dsw-alias-bg-layer-2, rgba(0,0,0,0.05)); }
      .dqa-suggestMeta { color: var(--dsw-alias-label-secondary, #646a73); font-size: 10.5px; margin-left: 6px; }
      .dqa-inputWrap { display: flex; align-items: flex-end; gap: 8px; padding: 8px 8px 8px 11px; border-radius: 11px; background: var(--dsw-alias-bg-layer-2, rgba(0,0,0,0.04)); border: 0.5px solid var(--dsw-alias-border-l2, rgba(0,0,0,0.13)); }
      .dqa-inputWrap:focus-within { border-color: var(--dsw-alias-brand-primary, #2f6fed); box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-brand-primary, #2f6fed) 12%, transparent); }
      .dqa-input { flex: 1; min-width: 0; resize: none; border: 0; outline: none; background: transparent; color: var(--dsw-alias-label-primary, #1f2329); font: inherit; font-size: 13px; line-height: 20px; min-height: 20px; max-height: 132px; padding: 0; }
      .dqa-input::placeholder { color: var(--dsw-alias-label-secondary, #646a73); opacity: 0.8; }
      .dqa-send { width: 28px; height: 28px; border-radius: 50%; flex: none; border: 0; display: inline-flex; align-items: center; justify-content: center; color: #ffffff; background: var(--dsw-alias-brand-primary, #2f6fed); cursor: pointer; }
      .dqa-send:disabled { opacity: 0.35; cursor: default; }
      .dqa-send:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #2f6fed); outline-offset: 2px; }
      .dqa-controls { display: flex; align-items: center; gap: 6px; margin-top: 7px; font-size: 10.5px; color: var(--dsw-alias-label-secondary, #646a73); }
      .dqa-context { display: inline-flex; align-items: center; gap: 5px; padding: 2px 6px 2px 4px; border-radius: 6px; cursor: pointer; user-select: none; }
      .dqa-context:hover { background: var(--dsw-alias-bg-layer-2, rgba(0,0,0,0.04)); }
      .dqa-context input { width: 12px; height: 12px; margin: 0; accent-color: var(--dsw-alias-brand-primary, #2f6fed); cursor: pointer; }
      .dqa-context[data-disabled="true"] { opacity: 0.5; cursor: default; }
      .dqa-controlsHint { margin-left: auto; white-space: nowrap; }
      .dqa-empty { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding: 24px 22px 20px; }
      .dqa-emptyIcon { width: 40px; height: 40px; border-radius: 12px; display: flex; align-items: center; justify-content: center; color: #ffffff; background: linear-gradient(135deg, #2f8fe0, #0d4f86); margin-bottom: 10px; }
      .dqa-emptyTitle { font-size: 13px; font-weight: 600; margin-bottom: 4px; }
      .dqa-emptyBody { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary, #646a73); max-width: 300px; }
      .dqa-examples { display: flex; flex-direction: column; gap: 5px; width: 100%; max-width: 320px; margin-top: 12px; }
      .dqa-example { border: 0.5px solid var(--dsw-alias-border-l2, rgba(0,0,0,0.12)); background: transparent; color: var(--dsw-alias-label-secondary, #646a73); font: inherit; font-size: 11.5px; line-height: 16px; text-align: start; padding: 6px 10px; border-radius: 8px; cursor: pointer; }
      .dqa-example:hover { color: var(--dsw-alias-label-primary, #1f2329); border-color: var(--dsw-alias-brand-primary, #2f6fed); }
      .dqa-errorBox { margin-top: 10px; padding: 9px 11px; border-radius: 9px; font-size: 12px; line-height: 18px; color: var(--dsw-alias-state-error-primary, #c0392b); background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #c0392b) 8%, transparent); border: 0.5px solid color-mix(in srgb, var(--dsw-alias-state-error-primary, #c0392b) 22%, transparent); }
      .dqa-errorTitle { font-weight: 600; margin-bottom: 2px; }
      .dqa-errorActions { margin-top: 6px; display: flex; gap: 10px; }
      .dqa-listWrap { display: flex; flex-direction: column; flex: 1; min-height: 0; height: 100%; }
      .dqa-search { display: flex; align-items: center; gap: 7px; margin: 10px 14px 4px; padding: 0 10px; height: 32px; flex: none; border-radius: 9px; background: var(--dsw-alias-bg-layer-2, rgba(0,0,0,0.04)); border: 0.5px solid var(--dsw-alias-border-l2, rgba(0,0,0,0.12)); color: var(--dsw-alias-label-secondary, #646a73); }
      .dqa-search:focus-within { border-color: var(--dsw-alias-brand-primary, #2f6fed); }
      .dqa-search input { flex: 1; min-width: 0; border: 0; outline: none; background: transparent; color: var(--dsw-alias-label-primary, #1f2329); font: inherit; font-size: 12px; }
      .dqa-search input::placeholder { color: var(--dsw-alias-label-secondary, #646a73); opacity: 0.8; }
      .dqa-listHead { display: flex; align-items: center; gap: 8px; padding: 6px 16px 2px; font-size: 10.5px; color: var(--dsw-alias-label-secondary, #646a73); flex: none; }
      .dqa-scroll { flex: 1; min-height: 0; overflow-y: auto; padding: 4px 8px 10px; }
      .dqa-row { display: flex; align-items: flex-start; gap: 2px; border-radius: 8px; }
      .dqa-row:hover { background: var(--dsw-alias-bg-layer-2, rgba(0,0,0,0.04)); }
      .dqa-rowHit { flex: 1; min-width: 0; border: 0; background: transparent; text-align: start; font: inherit; color: inherit; cursor: pointer; padding: 7px 8px; border-radius: 8px; }
      .dqa-rowHit:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #2f6fed); outline-offset: -2px; }
      .dqa-rowQ { font-size: 12.5px; line-height: 18px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
      .dqa-rowMeta { display: flex; align-items: center; flex-wrap: wrap; gap: 5px; margin-top: 3px; font-size: 10.5px; color: var(--dsw-alias-label-secondary, #646a73); min-width: 0; }
      .dqa-rowFolder { color: var(--dsw-alias-brand-primary, #2f6fed); }
      .dqa-star { width: 26px; height: 26px; margin-top: 4px; flex: none; border: 0; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-secondary, #646a73); cursor: pointer; display: inline-flex; align-items: center; justify-content: center; }
      .dqa-star:hover { background: var(--dsw-alias-bg-layer-1, rgba(0,0,0,0.05)); }
      .dqa-star[data-on="true"] { color: var(--dsw-alias-state-warn-primary, #b7791f); }
      .dqa-tag { display: inline-flex; align-items: center; gap: 3px; height: 18px; padding: 0 6px; border-radius: 5px; background: var(--dsw-alias-bg-layer-2, rgba(0,0,0,0.05)); color: var(--dsw-alias-label-secondary, #646a73); font-size: 10px; white-space: nowrap; max-width: 160px; overflow: hidden; text-overflow: ellipsis; }
      .dqa-tagRemove { border: 0; background: transparent; color: inherit; font: inherit; font-size: 11px; line-height: 1; cursor: pointer; padding: 0 0 0 1px; opacity: 0.65; }
      .dqa-tagRemove:hover { opacity: 1; color: var(--dsw-alias-state-error-primary, #c0392b); }
      .dqa-folderBar { display: flex; flex-wrap: wrap; gap: 3px; padding: 8px 14px 0; flex: none; }
      .dqa-folderChip { height: 24px; padding: 0 8px; border: 0; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-secondary, #646a73); font: inherit; font-size: 11px; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; }
      .dqa-folderChip:hover { background: var(--dsw-alias-bg-layer-2, rgba(0,0,0,0.04)); }
      .dqa-folderChip[aria-pressed="true"] { background: var(--dsw-alias-bg-layer-2, rgba(0,0,0,0.06)); color: var(--dsw-alias-label-primary, #1f2329); font-weight: 500; }
      .dqa-folderCount { font-size: 9.5px; color: var(--dsw-alias-label-secondary, #646a73); font-weight: 400; }
      .dqa-folderManage { display: flex; align-items: center; gap: 4px; padding: 2px 14px 0; }
      .dqa-inlineForm { display: flex; align-items: center; gap: 5px; padding: 5px 14px 2px; flex: none; }
      .dqa-inlineInput { flex: 1; min-width: 0; height: 26px; padding: 0 8px; border-radius: 7px; border: 0.5px solid var(--dsw-alias-border-l2, rgba(0,0,0,0.14)); background: var(--dsw-alias-bg-layer-2, rgba(0,0,0,0.03)); color: var(--dsw-alias-label-primary, #1f2329); font: inherit; font-size: 11.5px; outline: none; }
      .dqa-inlineInput:focus { border-color: var(--dsw-alias-brand-primary, #2f6fed); }
      .dqa-smallBtn { height: 24px; padding: 0 8px; border-radius: 6px; border: 0.5px solid var(--dsw-alias-border-l2, rgba(0,0,0,0.13)); background: transparent; color: var(--dsw-alias-label-primary, #1f2329); font: inherit; font-size: 11px; cursor: pointer; white-space: nowrap; }
      .dqa-smallBtn:hover { background: var(--dsw-alias-bg-layer-2, rgba(0,0,0,0.04)); }
      .dqa-smallBtn[data-primary="true"] { background: var(--dsw-alias-brand-primary, #2f6fed); border-color: transparent; color: #ffffff; }
      .dqa-smallBtn[data-danger="true"] { color: var(--dsw-alias-state-error-primary, #c0392b); }
      .dqa-smallBtn:disabled { opacity: 0.45; cursor: default; }
      .dqa-detailHead { display: flex; align-items: center; gap: 3px; padding: 8px 10px 2px; flex: none; }
      .dqa-detailHeadSpacer { flex: 1; }
      .dqa-detailScroll { flex: 1; min-height: 0; overflow-y: auto; padding: 2px 16px 18px; }
      .dqa-detailQ { font-size: 14px; line-height: 21px; font-weight: 600; margin: 6px 0 4px; overflow-wrap: anywhere; }
      .dqa-detailMeta { display: flex; align-items: center; flex-wrap: wrap; gap: 5px 8px; font-size: 10.5px; color: var(--dsw-alias-label-secondary, #646a73); margin-bottom: 10px; }
      .dqa-organize { margin-top: 12px; padding-top: 10px; border-top: 0.5px solid var(--dsw-alias-border-l1, rgba(0,0,0,0.08)); }
      .dqa-field { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
      .dqa-fieldLabel { width: 54px; flex: none; font-size: 11px; color: var(--dsw-alias-label-secondary, #646a73); }
      .dqa-select { flex: 1; min-width: 0; height: 28px; padding: 0 6px; border-radius: 7px; border: 0.5px solid var(--dsw-alias-border-l2, rgba(0,0,0,0.14)); background: var(--dsw-alias-bg-layer-2, rgba(0,0,0,0.03)); color: var(--dsw-alias-label-primary, #1f2329); font: inherit; font-size: 11.5px; outline: none; }
      .dqa-select:focus { border-color: var(--dsw-alias-brand-primary, #2f6fed); }
      .dqa-tagEditor { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; flex: 1; min-width: 0; }
      .dqa-tagInput { width: 110px; height: 24px; padding: 0 7px; border-radius: 6px; border: 0.5px solid var(--dsw-alias-border-l2, rgba(0,0,0,0.14)); background: transparent; color: var(--dsw-alias-label-primary, #1f2329); font: inherit; font-size: 11px; outline: none; }
      .dqa-tagInput:focus { border-color: var(--dsw-alias-brand-primary, #2f6fed); }
      .dqa-note { font-size: 10.5px; line-height: 16px; color: var(--dsw-alias-label-secondary, #646a73); }
      .dqa-notice { margin: 4px 14px; padding: 6px 9px; border-radius: 7px; font-size: 11px; line-height: 16px; color: var(--dsw-alias-state-success-primary, #1a7f37); background: color-mix(in srgb, var(--dsw-alias-state-success-primary, #1a7f37) 8%, transparent); }
      .dqa-entry { position: relative; width: 28px; height: 28px; border: 0; border-radius: 7px; background: transparent; color: var(--dsw-alias-label-secondary, #646a73); cursor: pointer; display: inline-flex; align-items: center; justify-content: center; }
      .dqa-entry:hover { background: var(--dsw-alias-bg-layer-2, rgba(0,0,0,0.05)); color: var(--dsw-alias-label-primary, #1f2329); }
      .dqa-entry[data-open="true"] { background: var(--dsw-alias-bg-layer-2, rgba(0,0,0,0.07)); color: var(--dsw-alias-brand-primary, #2f6fed); }
      .dqa-entry:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #2f6fed); outline-offset: 1px; }
      .dqa-visuallyHidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
    `

    /** One copy of the stylesheet per mounted root component. */
    function Styles() {
      return h('style', { 'data-dsh-quick-ask': '' }, CSS)
    }

    // -----------------------------------------------------------------
    // Icons
    // -----------------------------------------------------------------

    /** Sparkle glyph used by the entry and the empty state. */
    function SparkleIcon({ size = 16 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true,
      },
      h('path', { d: 'M11 3.5l1.6 4.9 4.9 1.6-4.9 1.6L11 16.5l-1.6-4.9L4.5 10l4.9-1.6L11 3.5z' }),
      h('path', { d: 'M17.8 15.2l.7 2.1 2.1.7-2.1.7-.7 2.1-.7-2.1-2.1-.7 2.1-.7.7-2.1z' }))
    }

    /** Close glyph. */
    function CloseIcon() {
      return h('svg', { width: 15, height: 15, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', 'aria-hidden': true },
        h('path', { d: 'M3.5 3.5l9 9M12.5 3.5l-9 9' }))
    }

    /** Star glyph, filled when bookmarked. */
    function StarIcon({ filled = false, size = 14 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24',
        fill: filled ? 'currentColor' : 'none', stroke: 'currentColor', strokeWidth: 1.7,
        strokeLinejoin: 'round', strokeLinecap: 'round', 'aria-hidden': true,
      }, h('path', { d: 'M12 3.6l2.5 5.1 5.6.8-4.1 4 1 5.6-5-2.6-5 2.6 1-5.6-4.1-4 5.6-.8L12 3.6z' }))
    }

    /** Copy glyph. */
    function CopyIcon() {
      return h('svg', { width: 13, height: 13, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinejoin: 'round', 'aria-hidden': true },
        h('rect', { x: 5.2, y: 5.2, width: 8, height: 8, rx: 1.6 }),
        h('path', { d: 'M10.8 5.2V3.9a1.5 1.5 0 0 0-1.5-1.5H3.9a1.5 1.5 0 0 0-1.5 1.5v5.4a1.5 1.5 0 0 0 1.5 1.5h1.3' }))
    }

    /** Trash glyph. */
    function TrashIcon() {
      return h('svg', { width: 13, height: 13, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        h('path', { d: 'M3 4.5h10M6.2 4.5V3.2a1 1 0 0 1 1-1h1.6a1 1 0 0 1 1 1v1.3M4.2 4.5l.6 8a1 1 0 0 0 1 .9h4.4a1 1 0 0 0 1-.9l.6-8' }))
    }

    /** Back chevron. */
    function BackIcon() {
      return h('svg', { width: 15, height: 15, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        h('path', { d: 'M9.8 3.6L5.4 8l4.4 4.4' }))
    }

    /** Send arrow. */
    function SendIcon() {
      return h('svg', { width: 15, height: 15, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        h('path', { d: 'M8 12.8V3.6M4.1 7.5L8 3.6l3.9 3.9' }))
    }

    /** Pencil glyph. */
    function PencilIcon() {
      return h('svg', { width: 13, height: 13, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinejoin: 'round', 'aria-hidden': true },
        h('path', { d: 'M11.4 2.6l2 2-8 8-2.7.7.7-2.7 8-8z' }))
    }

    /** Plus glyph. */
    function PlusIcon() {
      return h('svg', { width: 13, height: 13, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', 'aria-hidden': true },
        h('path', { d: 'M8 3.2v9.6M3.2 8h9.6' }))
    }

    /** Search glyph. */
    function SearchIcon() {
      return h('svg', { width: 13, height: 13, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', 'aria-hidden': true },
        h('circle', { cx: 7.2, cy: 7.2, r: 4.3 }), h('path', { d: 'M10.4 10.4l3 3' }))
    }

    /** Folder glyph. */
    function FolderIcon() {
      return h('svg', { width: 13, height: 13, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinejoin: 'round', 'aria-hidden': true },
        h('path', { d: 'M1.9 4.4a1.2 1.2 0 0 1 1.2-1.2h2.8l1.4 1.6h5a1.2 1.2 0 0 1 1.2 1.2v5.5a1.2 1.2 0 0 1-1.2 1.2H3.1a1.2 1.2 0 0 1-1.2-1.2V4.4z' }))
    }

    // -----------------------------------------------------------------
    // Markdown
    // -----------------------------------------------------------------

    /** One streaming code block with its own copy control. */
    function CodeBlock({ code, lang, t }) {
      const [copied, showCopied] = useTransient(1600)
      const copy = () => {
        void copyText(code).then((ok) => { if (ok) showCopied() })
      }
      return h('div', { className: 'dqa-code' },
        h('div', { className: 'dqa-codeHead' },
          h('span', { className: 'dqa-codeLang' }, lang || 'code'),
          h('button', { type: 'button', className: 'dqa-codeCopy', onClick: copy }, copied ? t('ask.copied') : t('ask.copy'))),
        h('pre', null, h('code', null, code)))
    }

    /** Render one line of inline Markdown. */
    function inlineNodes(text, keyBase) {
      const nodes = []
      const pattern = /(`[^`\n]+`|\*\*[^*\n]+\*\*|\*[^*\n]+\*|\[[^\]\n]+\]\([^)\s]+\))/g
      let last = 0
      let match
      let index = 0
      while ((match = pattern.exec(text)) !== null) {
        if (match.index > last) nodes.push(text.slice(last, match.index))
        const token = match[0]
        const key = `${keyBase}-${index}`
        index += 1
        if (token.startsWith('`')) {
          nodes.push(h('code', { key, className: 'dqa-inlineCode' }, token.slice(1, -1)))
        } else if (token.startsWith('**')) {
          nodes.push(h('strong', { key }, token.slice(2, -2)))
        } else if (token.startsWith('*')) {
          nodes.push(h('em', { key }, token.slice(1, -1)))
        } else {
          const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token)
          if (link !== null && /^(https?:|mailto:)/i.test(link[2])) {
            nodes.push(h('a', { key, href: link[2], target: '_blank', rel: 'noreferrer noopener' }, link[1]))
          } else {
            nodes.push(token)
          }
        }
        last = pattern.lastIndex
      }
      if (last < text.length) nodes.push(text.slice(last))
      return nodes
    }

    /**
     * Render a compact Markdown subset: headings, lists, quotes, rules, fenced
     * code, and inline code/bold/italic/links. Everything becomes React nodes,
     * so provider output never reaches innerHTML.
     * @param text - Markdown source.
     * @param t - copy translator.
     * @returns React nodes.
     */
    function renderMarkdown(text, t) {
      const lines = String(text ?? '').replace(/\r\n?/g, '\n').split('\n')
      const blocks = []
      let cursor = 0
      let key = 0
      const nextKey = () => `dqa-md-${key++}`
      while (cursor < lines.length) {
        const line = lines[cursor]
        if (line.trim() === '') { cursor += 1; continue }
        const fence = /^```([\w.+#-]*)\s*$/.exec(line)
        if (fence !== null) {
          const lang = fence[1] ?? ''
          const body = []
          cursor += 1
          while (cursor < lines.length && !/^```\s*$/.test(lines[cursor])) { body.push(lines[cursor]); cursor += 1 }
          if (cursor < lines.length) cursor += 1
          blocks.push(h(CodeBlock, { key: nextKey(), code: body.join('\n'), lang, t }))
          continue
        }
        const heading = /^(#{1,4})\s+(.*)$/.exec(line)
        if (heading !== null) {
          const level = heading[1].length
          blocks.push(h(`h${level}`, { key: nextKey() }, inlineNodes(heading[2], nextKey())))
          cursor += 1
          continue
        }
        if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
          blocks.push(h('hr', { key: nextKey() }))
          cursor += 1
          continue
        }
        if (/^\s*[-*+]\s+/.test(line)) {
          const items = []
          while (cursor < lines.length && /^\s*[-*+]\s+/.test(lines[cursor])) {
            items.push(lines[cursor].replace(/^\s*[-*+]\s+/, ''))
            cursor += 1
          }
          blocks.push(h('ul', { key: nextKey() }, items.map((item, index) => h('li', { key: index }, inlineNodes(item, nextKey())))))
          continue
        }
        if (/^\s*\d+[.)]\s+/.test(line)) {
          const items = []
          while (cursor < lines.length && /^\s*\d+[.)]\s+/.test(lines[cursor])) {
            items.push(lines[cursor].replace(/^\s*\d+[.)]\s+/, ''))
            cursor += 1
          }
          blocks.push(h('ol', { key: nextKey() }, items.map((item, index) => h('li', { key: index }, inlineNodes(item, nextKey())))))
          continue
        }
        if (/^\s*>\s?/.test(line)) {
          const quote = []
          while (cursor < lines.length && /^\s*>\s?/.test(lines[cursor])) {
            quote.push(lines[cursor].replace(/^\s*>\s?/, ''))
            cursor += 1
          }
          blocks.push(h('blockquote', { key: nextKey() }, quote.map((text, index) => h('p', { key: index }, inlineNodes(text, nextKey())))))
          continue
        }
        const paragraph = []
        while (cursor < lines.length
          && lines[cursor].trim() !== ''
          && !/^(?:#{1,4}\s|```|\s*[-*+]\s+|\s*\d+[.)]\s+|\s*>\s?)/.test(lines[cursor])
          && !/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(lines[cursor])) {
          paragraph.push(lines[cursor])
          cursor += 1
        }
        const children = []
        paragraph.forEach((raw, index) => {
          children.push(...inlineNodes(raw, nextKey()))
          if (index < paragraph.length - 1) children.push(h('br', { key: nextKey() }))
        })
        blocks.push(h('p', { key: nextKey() }, children))
      }
      return blocks
    }

    // -----------------------------------------------------------------
    // Small shared pieces
    // -----------------------------------------------------------------

    /** One tag pill with an optional remove control. */
    function TagPill({ t, tag, onRemove }) {
      return h('span', { className: 'dqa-tag', title: tag },
        tag,
        onRemove === undefined ? null : h('button', {
          type: 'button',
          className: 'dqa-tagRemove',
          'aria-label': format(t('favorites.removeTag'), { tag }),
          onClick: onRemove,
        }, '×'))
    }

    /** The star control used in rows and details. */
    function FavoriteButton({ t, entry, onPatch, className = 'dqa-action' }) {
      return h('button', {
        type: 'button',
        className,
        'data-on': entry.favorite ? 'true' : 'false',
        'aria-pressed': entry.favorite ? 'true' : 'false',
        title: entry.favorite ? t('ask.unfavorite') : t('ask.favorite'),
        onClick: () => { void onPatch({ favorite: !entry.favorite }) },
      }, h(StarIcon, { filled: entry.favorite }), h('span', null, entry.favorite ? t('ask.unfavorite') : t('ask.favorite')))
    }

    /** The copy control. */
    function CopyButton({ t, text, className = 'dqa-action' }) {
      const [copied, showCopied] = useTransient(1600)
      return h('button', {
        type: 'button',
        className,
        onClick: () => { void copyText(text).then((ok) => { if (ok) showCopied() }) },
      }, h(CopyIcon), h('span', null, copied ? t('ask.copied') : t('ask.copy')))
    }

    /** Icon-only copy control for a dense header row. */
    function HeadCopy({ t, text }) {
      const [copied, showCopied] = useTransient(1600)
      return h('button', {
        type: 'button',
        className: 'dqa-headAction',
        'data-copied': copied ? 'true' : 'false',
        title: copied ? t('ask.copied') : t('ask.copy'),
        'aria-label': t('ask.copy'),
        onClick: () => { void copyText(text).then((ok) => { if (ok) showCopied() }) },
      }, h(CopyIcon))
    }

    /** Folder + tag editor shown once an entry is bookmarked. */
    function OrganizePanel({ t, entry, folders, onPatch }) {
      const [draft, setDraft] = React.useState('')
      const [busy, setBusy] = React.useState(false)
      const addTag = async () => {
        const tag = draft.trim()
        if (tag === '' || busy) return
        setBusy(true)
        await onPatch({ tags: [...entry.tags, tag] })
        setDraft('')
        setBusy(false)
      }
      const removeTag = async (tag) => {
        if (busy) return
        setBusy(true)
        await onPatch({ tags: entry.tags.filter((candidate) => candidate !== tag) })
        setBusy(false)
      }
      return h('div', { className: 'dqa-organize' },
        h('div', { className: 'dqa-field' },
          h('span', { className: 'dqa-fieldLabel' }, t('favorites.moveTo')),
          h('select', {
            className: 'dqa-select',
            value: entry.folderId ?? '',
            disabled: busy,
            onChange: (event) => { void onPatch({ folderId: event.target.value === '' ? null : event.target.value }) },
          },
          h('option', { value: '' }, t('favorites.none')),
          folders.map((folder) => h('option', { key: folder.id, value: folder.id }, folder.name)))),
        h('div', { className: 'dqa-field', style: { alignItems: 'flex-start' } },
          h('span', { className: 'dqa-fieldLabel', style: { paddingTop: '3px' } }, t('favorites.tags')),
          h('div', { className: 'dqa-tagEditor' },
            entry.tags.map((tag) => h(TagPill, {
              key: tag,
              t,
              tag,
              onRemove: busy ? undefined : () => { void removeTag(tag) },
            })),
            h('input', {
              className: 'dqa-tagInput',
              value: draft,
              placeholder: t('favorites.addTag'),
              disabled: busy,
              onChange: (event) => setDraft(event.target.value),
              onKeyDown: (event) => {
                if (event.key === 'Enter') { event.preventDefault(); void addTag() }
              },
            }))))
    }

    /** One compact list row. */
    function EntryRow({ t, entry, folders, showFolder, onOpen, onPatch }) {
      const folderName = entry.folderId === null
        ? null
        : (folders.find((folder) => folder.id === entry.folderId)?.name ?? null)
      return h('div', { className: 'dqa-row' },
        h('button', { type: 'button', className: 'dqa-rowHit', onClick: () => onOpen(entry) },
          h('div', { className: 'dqa-rowQ' }, entry.question),
          h('div', { className: 'dqa-rowMeta' },
            h('span', null, relativeTime(entry.lastAskedAt, t)),
            showFolder && folderName !== null ? h('span', { className: 'dqa-rowFolder' }, folderName) : null,
            entry.tags.map((tag) => h(TagPill, { key: tag, t, tag })),
            entry.askCount > 1 ? h('span', null, format(t('detail.askedTimes'), { n: entry.askCount })) : null)),
        h('button', {
          type: 'button',
          className: 'dqa-star',
          'data-on': entry.favorite ? 'true' : 'false',
          'aria-pressed': entry.favorite ? 'true' : 'false',
          'aria-label': entry.favorite ? t('ask.unfavorite') : t('ask.favorite'),
          title: entry.favorite ? t('ask.unfavorite') : t('ask.favorite'),
          onClick: () => { void onPatch(entry, { favorite: !entry.favorite }) },
        }, h(StarIcon, { filled: entry.favorite })))
    }

    /** One empty state block. */
    function EmptyState({ t, icon, title, body, children }) {
      return h('div', { className: 'dqa-empty' },
        h('div', { className: 'dqa-emptyIcon' }, icon),
        h('div', { className: 'dqa-emptyTitle' }, title),
        body === undefined || body === null || body === '' ? null : h('div', { className: 'dqa-emptyBody' }, body),
        children)
    }

    // -----------------------------------------------------------------
    // Entry detail
    // -----------------------------------------------------------------

    /** Full answer view used by History and Bookmarks. */
    function EntryDetail({ t, entry, folders, onBack, onChange, onDelete, onAskAgain }) {
      const [confirm, setConfirm] = React.useState(false)
      const [busy, setBusy] = React.useState(false)
      const [notice, setNotice] = React.useState(null)
      const patch = async (payload) => {
        if (busy) return
        setBusy(true)
        try {
          const result = await call('update', { id: entry.id, ...payload })
          onChange(result.entry)
          panel.bump()
        } catch (error) {
          setNotice(error instanceof Error ? error.message : String(error))
        } finally {
          setBusy(false)
        }
      }
      React.useEffect(() => {
        setConfirm(false)
        setNotice(null)
      }, [entry.id])
      return h('div', { className: 'dqa-listWrap' },
        h('div', { className: 'dqa-detailHead' },
          h('button', { type: 'button', className: 'dqa-iconBtn', onClick: onBack, title: t('detail.back'), 'aria-label': t('detail.back') }, h(BackIcon)),
          h('span', { className: 'dqa-detailHeadSpacer' }),
          h('button', {
            type: 'button', className: 'dqa-iconBtn',
            'data-on': entry.favorite ? 'true' : 'false',
            title: entry.favorite ? t('ask.unfavorite') : t('ask.favorite'),
            'aria-label': entry.favorite ? t('ask.unfavorite') : t('ask.favorite'),
            style: entry.favorite ? { color: 'var(--dsw-alias-state-warn-primary, #b7791f)' } : undefined,
            disabled: busy,
            onClick: () => { void patch({ favorite: !entry.favorite }) },
          }, h(StarIcon, { filled: entry.favorite, size: 15 })),
          h('button', {
            type: 'button', className: 'dqa-iconBtn',
            title: confirm ? t('common.deleteConfirm') : t('common.delete'),
            'aria-label': t('common.delete'),
            style: { color: confirm ? 'var(--dsw-alias-state-error-primary, #c0392b)' : undefined },
            disabled: busy,
            onClick: () => {
              if (!confirm) { setConfirm(true); return }
              void onDelete(entry)
            },
          }, h(TrashIcon))),
        h('div', { className: 'dqa-detailScroll' },
          h('div', { className: 'dqa-detailQ' }, entry.question),
          h('div', { className: 'dqa-detailMeta' },
            h('span', null, relativeTime(entry.answeredAt, t)),
            h('span', null, format(t('detail.askedTimes'), { n: entry.askCount })),
            entry.contextUsed ? h('span', null, t('detail.contextUsed')) : null,
            entry.tags.map((tag) => h(TagPill, { key: tag, t, tag }))),
          h('div', { className: 'dqa-md' }, renderMarkdown(entry.answer, t)),
          entry.truncated ? h('div', { className: 'dqa-note', style: { marginTop: '6px' } }, t('ask.truncated')) : null,
          notice === null ? null : h('div', { className: 'dqa-note', style: { color: 'var(--dsw-alias-state-error-primary, #c0392b)', marginTop: '8px' } }, notice),
          h('div', { className: 'dqa-actions' },
            h(CopyButton, { t, text: entry.answer }),
            h('button', { type: 'button', className: 'dqa-action', onClick: () => onAskAgain(entry.question) }, t('ask.askAgain'))),
          entry.favorite ? h(OrganizePanel, { t, entry, folders, onPatch: patch }) : null,
          confirm ? h('div', { className: 'dqa-note', style: { marginTop: '10px', color: 'var(--dsw-alias-state-error-primary, #c0392b)' } },
            h('button', { type: 'button', className: 'dqa-smallBtn', 'data-danger': 'true', disabled: busy, onClick: () => { void onDelete(entry) } }, t('common.delete')),
            ' ',
            h('button', { type: 'button', className: 'dqa-smallBtn', disabled: busy, onClick: () => setConfirm(false) }, t('common.cancel'))) : null))
    }

    // -----------------------------------------------------------------
    // Ask
    // -----------------------------------------------------------------

    /** Ask view: one question, one streaming answer, duplicate reuse. */
    function AskTab({ t, active, open, sessionId, useContext, setUseContext, state }) {
      const [question, setQuestion] = React.useState('')
      const [phase, setPhase] = React.useState('idle')
      const [entry, setEntry] = React.useState(null)
      const [reused, setReused] = React.useState(false)
      const [streamText, setStreamText] = React.useState('')
      const [error, setError] = React.useState(null)
      const [match, setMatch] = React.useState(null)
      const [folders, setFolders] = React.useState([])
      const [patchError, setPatchError] = React.useState(null)
      const [regenerating, setRegenerating] = React.useState(false)
      const abortRef = React.useRef(null)
      const inputRef = React.useRef(null)
      const threadRef = React.useRef(null)
      const draftRef = React.useRef(0)
      const checkRef = React.useRef(0)
      const shownRef = React.useRef(null)

      const asking = phase === 'asking'
      const debouncedQuestion = useDebounced(question.trim(), 420)

      // Adopt a question pushed from a History/Bookmarks detail view.
      React.useEffect(() => {
        if (state.draft === null || state.draft.nonce === draftRef.current) return
        draftRef.current = state.draft.nonce
        setQuestion(state.draft.question)
        setEntry(null)
        setMatch(null)
        setError(null)
        setStreamText('')
        setPhase('idle')
        requestAnimationFrame(() => inputRef.current?.focus())
      }, [state.draft])

      // Focus the input when the dialog becomes visible.
      React.useEffect(() => {
        if (open && active) requestAnimationFrame(() => inputRef.current?.focus())
      }, [open, active])

      // Look for an exact or similar stored question while the user types.
      React.useEffect(() => {
        if (asking || debouncedQuestion.length < 4) {
          setMatch(null)
          return undefined
        }
        const token = checkRef.current + 1
        checkRef.current = token
        let live = true
        const timer = setTimeout(() => {
          call('check', { question: debouncedQuestion })
            .then((result) => {
              if (!live || checkRef.current !== token) return
              setMatch({ exact: result.exact ?? null, similar: Array.isArray(result.similar) ? result.similar : [] })
            })
            .catch(() => {})
        }, 40)
        return () => { live = false; clearTimeout(timer) }
      }, [debouncedQuestion, asking])

      // Keep the live answer in view while it streams, then jump to the top
      // once per new answer so it is read from its question. Metadata edits on
      // the same entry never move the reader.
      React.useEffect(() => {
        const element = threadRef.current
        if (element === null) return
        if (phase === 'asking') {
          element.scrollTop = element.scrollHeight
        } else if (entry !== null && shownRef.current !== entry.id) {
          shownRef.current = entry.id
          element.scrollTop = 0
        }
      }, [streamText, entry, phase])

      // Grow the textarea with its content.
      React.useEffect(() => {
        const element = inputRef.current
        if (element === null) return
        element.style.height = '0px'
        element.style.height = `${Math.min(element.scrollHeight, 132)}px`
      }, [question, open])

      // Abort an in-flight request when the view unmounts.
      React.useEffect(() => () => { abortRef.current?.abort() }, [])

      // Refresh folders when bookmarks change elsewhere.
      React.useEffect(() => {
        if (!active) return undefined
        let live = true
        call('folders', { action: 'list' })
          .then((result) => { if (live) setFolders(result.folders) })
          .catch(() => {})
        return () => { live = false }
      }, [active, state.rev])

      /** Run one ask, force-regenerating or reusing as the Host decides. */
      const submit = async (force, override) => {
        const text = (override ?? question).trim()
        if (text === '' || asking) return
        abortRef.current?.abort()
        const controller = new AbortController()
        abortRef.current = controller
        setQuestion(text)
        setPhase('asking')
        setEntry(null)
        setReused(false)
        setError(null)
        setPatchError(null)
        setStreamText('')
        setMatch(null)
        setRegenerating(force === true)
        shownRef.current = null
        let accumulated = ''
        let settled = false
        try {
          await askStream({ question: text, sessionId, useContext, force: force === true }, {
            onStart: () => {},
            onReuse: (value) => {
              settled = true
              setEntry(value)
              setReused(true)
              setPhase('done')
            },
            onDelta: (delta) => {
              accumulated += delta
              setStreamText(accumulated)
            },
            onDone: (value) => {
              settled = true
              setEntry(value.entry)
              setReused(value.reused === true)
              setStreamText('')
              setPhase('done')
              panel.bump()
            },
            onError: (value) => {
              settled = true
              setError({ message: value?.message ?? t('ask.failed'), code: value?.code ?? 'error' })
              setPhase('error')
            },
          }, controller.signal)
          if (!settled && !controller.signal.aborted) {
            setError({ message: t('ask.failed'), code: 'empty' })
            setPhase('error')
          }
        } catch (caught) {
          if (controller.signal.aborted) return
          setError({ message: caught instanceof Error ? caught.message : String(caught), code: 'network' })
          setPhase('error')
        } finally {
          if (abortRef.current === controller) abortRef.current = null
          setRegenerating(false)
        }
      }

      /** Patch the shown entry; the answer stays visible on failure. */
      const patchEntry = async (patch) => {
        if (entry === null) return
        try {
          const result = await call('update', { id: entry.id, ...patch })
          setEntry(result.entry)
          setPatchError(null)
          panel.bump()
        } catch (caught) {
          setPatchError(caught instanceof Error ? caught.message : String(caught))
        }
      }

      const exactHint = match?.exact !== null && match?.exact !== undefined && (entry === null || entry.id !== match.exact.id)
        ? match.exact
        : null
      const similar = match?.similar ?? []
      const showSuggestions = exactHint === null && similar.length > 0 && !asking

      const suggestionButtons = similar.map((candidate) => h('button', {
        key: candidate.id,
        type: 'button',
        className: 'dqa-suggestItem',
        title: candidate.question,
        onClick: () => { void submit(false, candidate.question) },
      },
      candidate.question,
      h('span', { className: 'dqa-suggestMeta' }, format(t('ask.similarScore'), {
        score: Math.round((candidate.score ?? 0) * 100),
      }))))

      return h('div', { className: 'dqa-tab dqa-ask', hidden: !active },
        h('div', { className: 'dqa-thread', ref: threadRef },
          question === '' && entry === null && !asking && phase !== 'error'
            ? h(EmptyState, {
              t,
              icon: h(SparkleIcon, { size: 20 }),
              title: t('ask.emptyTitle'),
              body: t('ask.emptyBody'),
            },
            h('div', { className: 'dqa-examples' },
              [t('ask.example1'), t('ask.example2'), t('ask.example3')].map((example) => h('button', {
                key: example,
                type: 'button',
                className: 'dqa-example',
                onClick: () => { setQuestion(example); requestAnimationFrame(() => inputRef.current?.focus()) },
              }, example))))
            : null,
          question === '' ? null : h('div', { className: 'dqa-qBubble' },
            h('span', { className: 'dqa-qLabel' }, t('ask.questionLabel')),
            h('div', { className: 'dqa-qText' }, question)),
          asking ? h('div', { className: 'dqa-answer' },
            h('div', { className: 'dqa-answerHead' },
              h('span', { className: 'dqa-dot' }),
              h('span', { className: 'dqa-answerHeadText' }, regenerating ? t('ask.regenerating') : t('ask.thinking'))),
            h('div', { className: 'dqa-stream' }, streamText, h('span', { className: 'dqa-caret' }))) : null,
          entry !== null && !asking ? h('div', { className: 'dqa-answer' },
            reused ? h('div', { className: 'dqa-reuse' },
              h('span', { className: 'dqa-reuseIcon' }, h(SparkleIcon, { size: 13 })),
              h('div', { className: 'dqa-reuseText' },
                h('div', null, t('ask.reused')),
                h('div', { style: { marginTop: '2px' } }, format(t('ask.reusedMeta'), {
                  time: relativeTime(entry.answeredAt, t),
                  n: entry.askCount,
                }))),
              h('button', { type: 'button', className: 'dqa-linkBtn', disabled: asking, onClick: () => { void submit(true) } }, t('ask.regenerate'))) : null,
            h('div', { className: 'dqa-answerHead' },
              h('span', { className: 'dqa-answerHeadText' },
                t('ask.answerLabel'),
                entry.provider !== '' ? ` · ${format(t('ask.model'), { provider: entry.provider, model: entry.model })}` : '',
                entry.contextUsed ? ` · ${t('ask.contextUsed')}` : ''),
              h('span', { className: 'dqa-headSpacer' }),
              h('button', {
                type: 'button',
                className: 'dqa-headAction',
                'data-on': entry.favorite ? 'true' : 'false',
                title: entry.favorite ? t('ask.unfavorite') : t('ask.favorite'),
                'aria-label': entry.favorite ? t('ask.unfavorite') : t('ask.favorite'),
                'aria-pressed': entry.favorite ? 'true' : 'false',
                onClick: () => { void patchEntry({ favorite: !entry.favorite }) },
              }, h(StarIcon, { filled: entry.favorite, size: 13 })),
              h(HeadCopy, { t, text: entry.answer })),
            h('div', { className: 'dqa-md' }, renderMarkdown(entry.answer, t)),
            entry.truncated ? h('div', { className: 'dqa-note', style: { marginTop: '6px' } }, t('ask.truncated')) : null,
            h('div', { className: 'dqa-actions' },
              h(FavoriteButton, { t, entry, onPatch: patchEntry }),
              h(CopyButton, { t, text: entry.answer }),
              h('button', {
                type: 'button', className: 'dqa-action', disabled: asking,
                onClick: () => { void submit(true) },
              }, h(RegenerateDot), t('ask.regenerate'))),
            entry.favorite ? h(OrganizePanel, { t, entry, folders, onPatch: patchEntry }) : null,
            patchError === null ? null : h('div', { className: 'dqa-note', style: { color: 'var(--dsw-alias-state-error-primary, #c0392b)', marginTop: '6px' } }, patchError)) : null,
          phase === 'error' ? h('div', { className: 'dqa-errorBox' },
            h('div', { className: 'dqa-errorTitle' }, t('ask.failed')),
            h('div', null, error?.message ?? ''),
            h('div', { className: 'dqa-errorActions' },
              h('button', { type: 'button', className: 'dqa-linkBtn', onClick: () => { void submit(false) } }, t('ask.retry')))) : null),
        h('div', { className: 'dqa-composer' },
          exactHint === null ? null : h('div', { className: 'dqa-hintCard' },
            h('div', { className: 'dqa-hintText' }, t('ask.reused')),
            h('button', { type: 'button', className: 'dqa-linkBtn', onClick: () => { void submit(false, exactHint.question) } }, t('ask.reuse'))),
          showSuggestions ? h('div', { className: 'dqa-suggest' },
            h('div', { className: 'dqa-suggestTitle' }, t('ask.similar')),
            h('div', { className: 'dqa-suggestList' }, suggestionButtons)) : null,
          h('div', { className: 'dqa-inputWrap' },
            h('textarea', {
              ref: inputRef,
              className: 'dqa-input',
              rows: 1,
              value: question,
              placeholder: t('ask.placeholder'),
              'aria-label': t('ask.placeholder'),
              disabled: asking,
              onChange: (event) => setQuestion(event.target.value),
              onKeyDown: (event) => {
                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent?.isComposing) {
                  event.preventDefault()
                  void submit(false)
                }
              },
            }),
            h('button', {
              type: 'button',
              className: 'dqa-send',
              title: t('ask.send'),
              'aria-label': t('ask.send'),
              disabled: asking || question.trim() === '',
              onClick: () => { void submit(false) },
            }, h(SendIcon))),
          h('div', { className: 'dqa-controls' },
            h('label', {
              className: 'dqa-context',
              'data-disabled': sessionId === null ? 'true' : 'false',
              title: sessionId === null ? t('ask.contextOff') : t('ask.contextHint'),
            },
            h('input', {
              type: 'checkbox',
              checked: useContext && sessionId !== null,
              disabled: sessionId === null || asking,
              onChange: (event) => setUseContext(event.target.checked),
            }),
            h('span', null, sessionId === null ? t('ask.contextOff') : t('ask.context'))),
            h('span', { className: 'dqa-controlsHint' }, t('ask.hint')))))
    }

    /** Tiny circular arrow used by the regenerate action. */
    function RegenerateDot() {
      return h('svg', { width: 12, height: 12, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        h('path', { d: 'M13 8a5 5 0 1 1-1.6-3.7' }),
        h('path', { d: 'M12.6 1.9v3.2H9.4' }))
    }

    // -----------------------------------------------------------------
    // History
    // -----------------------------------------------------------------

    /** History view: search and revisit every stored question. */
    function HistoryTab({ t, active, state }) {
      const [query, setQuery] = React.useState('')
      const [rows, setRows] = React.useState([])
      const [total, setTotal] = React.useState(0)
      const [loading, setLoading] = React.useState(true)
      const [error, setError] = React.useState(null)
      const [selected, setSelected] = React.useState(null)
      const [folders, setFolders] = React.useState([])
      const [confirmClear, setConfirmClear] = React.useState(false)
      const [notice, setNotice] = React.useState(null)
      const debouncedQuery = useDebounced(query, 220)

      const load = React.useCallback(async () => {
        setLoading(true)
        try {
          const result = await call('list', { query: debouncedQuery, limit: 200 })
          setRows(result.entries)
          setTotal(result.total)
          setError(null)
        } catch (caught) {
          setError(caught instanceof Error ? caught.message : String(caught))
        } finally {
          setLoading(false)
        }
      }, [debouncedQuery])

      React.useEffect(() => {
        if (!active) return
        void load()
      }, [active, load, state.rev])

      React.useEffect(() => {
        if (!active) return undefined
        let live = true
        call('folders', { action: 'list' })
          .then((result) => { if (live) setFolders(result.folders) })
          .catch(() => {})
        return () => { live = false }
      }, [active, state.rev])

      React.useEffect(() => {
        if (selected === null) return
        const fresh = rows.find((row) => row.id === selected.id)
        if (fresh !== undefined && fresh !== selected) setSelected(fresh)
      }, [rows, selected])

      const patchRow = async (target, patch) => {
        try {
          const result = await call('update', { id: target.id, ...patch })
          setRows((current) => current.map((row) => (row.id === result.entry.id ? result.entry : row)))
          if (selected !== null && selected.id === result.entry.id) setSelected(result.entry)
          panel.bump()
        } catch (caught) {
          setNotice(caught instanceof Error ? caught.message : String(caught))
        }
      }

      const remove = async (target) => {
        try {
          await call('remove', { id: target.id })
          setSelected(null)
          panel.bump()
          await load()
        } catch (caught) {
          setNotice(caught instanceof Error ? caught.message : String(caught))
        }
      }

      const clear = async () => {
        if (!confirmClear) { setConfirmClear(true); return }
        try {
          const result = await call('clear', { keepFavorites: true })
          setConfirmClear(false)
          setNotice(format(t('history.cleared'), { n: result.removed }))
          panel.bump()
          await load()
        } catch (caught) {
          setNotice(caught instanceof Error ? caught.message : String(caught))
        }
      }

      if (selected !== null) {
        return h('div', { className: 'dqa-tab', hidden: !active },
          h(EntryDetail, {
            t,
            entry: selected,
            folders,
            onBack: () => setSelected(null),
            onChange: (next) => setSelected(next),
            onDelete: remove,
            onAskAgain: (question) => { panel.draft(question) },
          }))
      }

      return h('div', { className: 'dqa-tab', hidden: !active },
        h('div', { className: 'dqa-listWrap' },
          h('div', { className: 'dqa-search' },
            h(SearchIcon),
            h('input', {
              value: query,
              placeholder: t('history.search'),
              'aria-label': t('history.search'),
              onChange: (event) => setQuery(event.target.value),
            })),
          h('div', { className: 'dqa-listHead' },
            h('span', null, loading ? t('common.loading') : format(t('history.count'), { n: total })),
            h('span', { style: { flex: 1 } }),
            h('button', {
              type: 'button',
              className: 'dqa-linkBtn',
              'data-danger': 'true',
              style: confirmClear ? { color: 'var(--dsw-alias-state-error-primary, #c0392b)' } : undefined,
              disabled: total === 0,
              onClick: () => { void clear() },
            }, confirmClear ? t('history.clearConfirm') : t('history.clear'))),
          notice === null ? null : h('div', { className: 'dqa-notice' }, notice),
          error === null ? null : h('div', { className: 'dqa-note', style: { padding: '8px 16px', color: 'var(--dsw-alias-state-error-primary, #c0392b)' } }, format(t('common.error'), { message: error })),
          h('div', { className: 'dqa-scroll' },
            rows.length === 0
              ? h(EmptyState, {
                t,
                icon: h(SearchIcon),
                title: debouncedQuery === '' ? t('history.empty') : t('history.emptySearch'),
              })
              : rows.map((row) => h(EntryRow, {
                key: row.id,
                t,
                entry: row,
                folders,
                showFolder: true,
                onOpen: (target) => setSelected(target),
                onPatch: patchRow,
              })))))
    }

    // -----------------------------------------------------------------
    // Bookmarks
    // -----------------------------------------------------------------

    /** Bookmarks view: folders, tags, and search. */
    function FavoritesTab({ t, active, state }) {
      const [query, setQuery] = React.useState('')
      const [folder, setFolder] = React.useState('all')
      const [rows, setRows] = React.useState([])
      const [folders, setFolders] = React.useState([])
      const [unfiled, setUnfiled] = React.useState(0)
      const [loading, setLoading] = React.useState(true)
      const [error, setError] = React.useState(null)
      const [selected, setSelected] = React.useState(null)
      const [creating, setCreating] = React.useState(false)
      const [draftName, setDraftName] = React.useState('')
      const [renaming, setRenaming] = React.useState(false)
      const [confirmFolderDelete, setConfirmFolderDelete] = React.useState(false)
      const [notice, setNotice] = React.useState(null)
      const debouncedQuery = useDebounced(query, 220)

      const load = React.useCallback(async () => {
        setLoading(true)
        try {
          const [list, folderState] = await Promise.all([
            call('list', { favorite: true, folder, query: debouncedQuery, limit: 500 }),
            call('folders', { action: 'list' }),
          ])
          setRows(list.entries)
          setFolders(folderState.folders)
          setUnfiled(folderState.unfiled)
          setError(null)
        } catch (caught) {
          setError(caught instanceof Error ? caught.message : String(caught))
        } finally {
          setLoading(false)
        }
      }, [folder, debouncedQuery])

      React.useEffect(() => {
        if (!active) return
        void load()
      }, [active, load, state.rev])

      React.useEffect(() => {
        if (selected === null) return
        const fresh = rows.find((row) => row.id === selected.id)
        if (fresh !== undefined && fresh !== selected) setSelected(fresh)
      }, [rows, selected])

      // A deleted folder leaves the selection dangling.
      React.useEffect(() => {
        if (folder === 'all' || folder === 'unfiled') return
        if (!folders.some((candidate) => candidate.id === folder)) setFolder('all')
      }, [folders, folder])

      const createFolder = async () => {
        const name = draftName.trim()
        if (name === '') return
        try {
          const result = await call('folders', { action: 'create', name })
          setDraftName('')
          setCreating(false)
          setFolders(result.folders)
          setFolder(result.folder.id)
          setNotice(null)
          panel.bump()
        } catch (caught) {
          setNotice(caught instanceof Error ? caught.message : String(caught))
        }
      }

      const renameFolder = async () => {
        const name = draftName.trim()
        if (name === '' || folder === 'all' || folder === 'unfiled') return
        try {
          const result = await call('folders', { action: 'rename', id: folder, name })
          setDraftName('')
          setRenaming(false)
          setFolders(result.folders)
          setNotice(null)
          panel.bump()
        } catch (caught) {
          setNotice(caught instanceof Error ? caught.message : String(caught))
        }
      }

      const deleteFolder = async () => {
        if (folder === 'all' || folder === 'unfiled') return
        if (!confirmFolderDelete) { setConfirmFolderDelete(true); return }
        try {
          const result = await call('folders', { action: 'remove', id: folder })
          setFolders(result.folders)
          setUnfiled(result.unfiled)
          setConfirmFolderDelete(false)
          setFolder('all')
          panel.bump()
        } catch (caught) {
          setNotice(caught instanceof Error ? caught.message : String(caught))
        }
      }

      const patchRow = async (target, patch) => {
        try {
          const result = await call('update', { id: target.id, ...patch })
          setRows((current) => current.map((row) => (row.id === result.entry.id ? result.entry : row)))
          if (selected !== null && selected.id === result.entry.id) setSelected(result.entry)
          panel.bump()
        } catch (caught) {
          setNotice(caught instanceof Error ? caught.message : String(caught))
        }
      }

      const remove = async (target) => {
        try {
          await call('remove', { id: target.id, })
          setSelected(null)
          panel.bump()
          await load()
        } catch (caught) {
          setNotice(caught instanceof Error ? caught.message : String(caught))
        }
      }

      const activeFolder = folder === 'all' || folder === 'unfiled'
        ? null
        : (folders.find((candidate) => candidate.id === folder) ?? null)

      if (selected !== null) {
        return h('div', { className: 'dqa-tab', hidden: !active },
          h(EntryDetail, {
            t,
            entry: selected,
            folders,
            onBack: () => setSelected(null),
            onChange: (next) => setSelected(next),
            onDelete: remove,
            onAskAgain: (question) => { panel.draft(question) },
          }))
      }

      const totalFavorites = unfiled + folders.reduce((sum, candidate) => sum + candidate.count, 0)
      return h('div', { className: 'dqa-tab', hidden: !active },
        h('div', { className: 'dqa-listWrap' },
          h('div', { className: 'dqa-folderBar' },
            h('button', {
              type: 'button', className: 'dqa-folderChip', 'aria-pressed': folder === 'all' ? 'true' : 'false',
              onClick: () => { setFolder('all'); setConfirmFolderDelete(false); setRenaming(false) },
            }, t('favorites.all'), h('span', { className: 'dqa-folderCount' }, totalFavorites)),
            h('button', {
              type: 'button', className: 'dqa-folderChip', 'aria-pressed': folder === 'unfiled' ? 'true' : 'false',
              onClick: () => { setFolder('unfiled'); setConfirmFolderDelete(false); setRenaming(false) },
            }, t('favorites.unfiled'), h('span', { className: 'dqa-folderCount' }, unfiled)),
            folders.map((candidate) => h('button', {
              key: candidate.id,
              type: 'button',
              className: 'dqa-folderChip',
              'aria-pressed': folder === candidate.id ? 'true' : 'false',
              onClick: () => { setFolder(candidate.id); setConfirmFolderDelete(false); setRenaming(false) },
            }, h(FolderIcon), candidate.name, h('span', { className: 'dqa-folderCount' }, candidate.count))),
            h('button', {
              type: 'button', className: 'dqa-folderChip', title: t('favorites.newFolder'), 'aria-label': t('favorites.newFolder'),
              onClick: () => { setCreating((value) => !value); setRenaming(false); setDraftName('') },
            }, h(PlusIcon))),
          creating ? h('div', { className: 'dqa-inlineForm' },
            h('input', {
              className: 'dqa-inlineInput',
              autoFocus: true,
              value: draftName,
              placeholder: t('favorites.folderName'),
              onChange: (event) => setDraftName(event.target.value),
              onKeyDown: (event) => {
                if (event.key === 'Enter') { event.preventDefault(); void createFolder() }
                if (event.key === 'Escape') { setCreating(false); setDraftName('') }
              },
            }),
            h('button', { type: 'button', className: 'dqa-smallBtn', 'data-primary': 'true', onClick: () => { void createFolder() } }, t('favorites.create')),
            h('button', { type: 'button', className: 'dqa-smallBtn', onClick: () => { setCreating(false); setDraftName('') } }, t('common.cancel'))) : null,
          renaming && activeFolder !== null ? h('div', { className: 'dqa-inlineForm' },
            h('input', {
              className: 'dqa-inlineInput',
              autoFocus: true,
              value: draftName,
              placeholder: t('favorites.folderName'),
              onChange: (event) => setDraftName(event.target.value),
              onKeyDown: (event) => {
                if (event.key === 'Enter') { event.preventDefault(); void renameFolder() }
                if (event.key === 'Escape') { setRenaming(false); setDraftName('') }
              },
            }),
            h('button', { type: 'button', className: 'dqa-smallBtn', 'data-primary': 'true', onClick: () => { void renameFolder() } }, t('common.save')),
            h('button', { type: 'button', className: 'dqa-smallBtn', onClick: () => { setRenaming(false); setDraftName('') } }, t('common.cancel'))) : null,
          activeFolder !== null && !renaming ? h('div', { className: 'dqa-folderManage' },
            h('button', {
              type: 'button', className: 'dqa-iconBtn', title: t('favorites.rename'), 'aria-label': t('favorites.rename'),
              onClick: () => { setRenaming(true); setDraftName(activeFolder.name) },
            }, h(PencilIcon)),
            h('button', {
              type: 'button', className: 'dqa-iconBtn',
              title: confirmFolderDelete ? t('favorites.deleteFolderConfirm') : t('favorites.deleteFolder'),
              'aria-label': t('favorites.deleteFolder'),
              style: confirmFolderDelete ? { color: 'var(--dsw-alias-state-error-primary, #c0392b)' } : undefined,
              onClick: () => { void deleteFolder() },
            }, h(TrashIcon)),
            confirmFolderDelete ? h('span', { className: 'dqa-note' }, t('favorites.deleteFolderConfirm')) : null) : null,
          h('div', { className: 'dqa-search' },
            h(SearchIcon),
            h('input', {
              value: query,
              placeholder: t('favorites.search'),
              'aria-label': t('favorites.search'),
              onChange: (event) => setQuery(event.target.value),
            })),
          notice === null ? null : h('div', { className: 'dqa-notice' }, notice),
          error === null ? null : h('div', { className: 'dqa-note', style: { padding: '8px 16px', color: 'var(--dsw-alias-state-error-primary, #c0392b)' } }, format(t('common.error'), { message: error })),
          h('div', { className: 'dqa-scroll' },
            rows.length === 0
              ? h(EmptyState, {
                t,
                icon: h(StarIcon, { size: 18 }),
                title: debouncedQuery === '' && activeFolder === null ? t('favorites.empty') : t('favorites.emptyFolder'),
                body: debouncedQuery === '' && activeFolder === null ? t('favorites.emptyBody') : undefined,
              })
              : rows.map((row) => h(EntryRow, {
                key: row.id,
                t,
                entry: row,
                folders,
                showFolder: true,
                onOpen: (target) => setSelected(target),
                onPatch: patchRow,
              })))))
    }

    // -----------------------------------------------------------------
    // Dialog shell
    // -----------------------------------------------------------------

    /** The floating dialog. Mounted after its first open and then hidden. */
    function Dialog({ t, state, visible }) {
      const [useContext, setUseContext] = React.useState(() => readBool(LS_CONTEXT, true))
      const updateContext = (value) => {
        writeBool(LS_CONTEXT, value)
        setUseContext(value)
      }
      const close = () => panel.close()
      return h('div', {
        className: 'dqa-panel',
        role: 'dialog',
        'aria-label': t('panel.title'),
        'aria-hidden': visible ? 'false' : 'true',
        onKeyDown: (event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            event.stopPropagation()
            panel.close()
          }
        },
      },
        h('div', { className: 'dqa-head' },
          h('div', { className: 'dqa-headIcon' }, h(SparkleIcon, { size: 17 })),
          h('div', { className: 'dqa-headText' },
            h('div', { className: 'dqa-title' }, t('panel.title')),
            h('div', { className: 'dqa-sub' }, t('panel.subtitle'))),
          h('button', { type: 'button', className: 'dqa-iconBtn', onClick: close, title: t('panel.close'), 'aria-label': t('panel.close') }, h(CloseIcon))),
        h('div', { className: 'dqa-tabs', role: 'tablist' },
          [['ask', t('tabs.ask')], ['history', t('tabs.history')], ['favorites', t('tabs.favorites')]].map(([id, label]) => h('button', {
            key: id,
            type: 'button',
            role: 'tab',
            className: 'dqa-tabBtn',
            'aria-selected': state.tab === id ? 'true' : 'false',
            onClick: () => panel.setTab(id),
          }, label))),
        h('div', { className: 'dqa-body' },
          h(AskTab, {
            key: `ask:${state.sessionId ?? 'none'}`,
            t,
            active: state.tab === 'ask',
            open: visible,
            sessionId: state.sessionId,
            useContext,
            setUseContext: updateContext,
            state,
          }),
          h(HistoryTab, { key: 'history', t, active: state.tab === 'history', state }),
          h(FavoritesTab, { key: 'favorites', t, active: state.tab === 'favorites', state })))
    }

    /** Frame-wide host that keeps the dialog alive across Session switches. */
    function Overlay(props) {
      const t = typeof props.t === 'function' ? props.t : (key) => key
      const state = usePanel()
      const [mounted, setMounted] = React.useState(state.open)
      React.useEffect(() => {
        if (state.open) setMounted(true)
      }, [state.open])
      if (!mounted || typeof document === 'undefined') return null
      return createPortal(h('div', { className: 'dqa-root', 'data-open': state.open ? 'true' : 'false' },
        h(Styles),
        h(Dialog, { t, state, visible: state.open })), document.body)
    }

    /** Session header entry that opens the dialog for this Session. */
    function HeaderEntry(props) {
      const t = typeof props.t === 'function' ? props.t : (key) => key
      const state = usePanel()
      const sessionId = props.sessionId ?? null
      const open = state.open && state.sessionId === sessionId
      return h(React.Fragment, null,
        h(Styles),
        h('button', {
          type: 'button',
          className: 'dqa-entry',
          'data-dqa-entry': sessionId ?? '',
          'data-open': open ? 'true' : 'false',
          'aria-pressed': open ? 'true' : 'false',
          title: t('entry.tooltip'),
          'aria-label': t('entry.label'),
          onClick: () => panel.toggle(sessionId),
        }, h(SparkleIcon, { size: 15 })))
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, 'zh', zh), 'quick-ask: zh copy')
        ctx.effect(() => ctx.locale.register(NS, 'en', en), 'quick-ask: en copy')
        // Other shipped locales read English until a translation exists.
        for (const other of ['de', 'es', 'fr', 'ja', 'pt', 'ru']) {
          ctx.effect(() => ctx.locale.register(NS, other, en), `quick-ask: ${other} copy`)
        }

        const t = ctx.locale.bind(NS)

        ctx.slots.inject('conversation.session.header.utilities', () => ctx.slots.register({
          name: 'conversation.session.header.utilities',
          id: 'quick-ask',
          order: 13,
          label: () => t('entry.label'),
          locale: NS,
        }, HeaderEntry))

        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: 'quick-ask.dialog',
          order: 30,
          label: () => t('panel.title'),
          locale: NS,
        }, Overlay))
      },
    }
  },
})
