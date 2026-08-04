// web-ui/src/utils/streamChat.js
//
// 公共 SSE 消费工具：封装 fetch + ReadableStream 解析、指数退避自动重连、
// 以及 client_msg_id 去重（重连时复用同一 id，交由后端去重用户消息）。
//
// 与后端 routes/ai.py 的约定保持一致：
//  - 后端每隔 SSE_KEEPALIVE_INTERVAL 秒发送 `: ping` 注释行保活，本工具忽略。
//  - 正常结束发送 data: {"done": true}，本工具据此【不重连】。
//  - 若后端判定为重复连接，会发送 data: {"ignored": true, "done": true}，同样视为结束。
//  - 其余 data: {...} 事件统一经 onEvent 回调下发
//    （content / action / action_result / action_data / error）。
//
// 重连策略：异常断连（未收到 done 即流结束 / 网络错误）时，按
// [1s, 2s, 4s, 8s, 16s, 30s, 30s ...] 指数退避重连，重连时复用同一 client_msg_id，
// 由后端保证用户消息不重复追加。正常 done 结束或用户主动中断（signal）不重连。

const API_URL = '/api';

/**
 * 生成符合 UUID v4 的客户端消息 id（用于重连去重）。
 * @returns {string}
 */
function genClientMsgId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // 退化实现（旧浏览器 / 非安全上下文）
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * 读取本地存储中的鉴权 token。
 * @returns {string}
 */
function getToken() {
  try {
    return localStorage.getItem('token') || '';
  } catch (e) {
    return '';
  }
}

/**
 * 可中断的 sleep；若 signal 触发则提前结束。
 * @param {number} ms
 * @param {AbortSignal|null} signal
 * @returns {Promise<void>}
 */
function sleep(ms, signal) {
  return new Promise((resolve) => {
    const t = setTimeout(resolve, ms);
    if (signal) {
      const onAbort = () => {
        clearTimeout(t);
        resolve();
      };
      signal.addEventListener('abort', onAbort, { once: true });
    }
  });
}

/**
 * 解析 SSE 缓冲：以 `\n\n` 切分事件，忽略 `:` 注释行（如 `: ping`），
 * 将 `data:` 行（可多行）拼接为字符串。
 * @param {string} buffer
 * @returns {{ items: Array<{data: string, comment: boolean}>, rest: string }}
 */
function parseSseBuffer(buffer) {
  const chunks = buffer.split('\n\n');
  const rest = chunks.pop() || ''; // 末尾可能是一个未完成的事件，留待下次
  const items = [];
  for (const chunk of chunks) {
    let data = '';
    let comment = false;
    for (const line of chunk.split('\n')) {
      if (line.startsWith(':')) {
        comment = true;
        continue;
      }
      if (line.startsWith('data:')) {
        let payload = line.slice(5);
        if (payload.startsWith(' ')) payload = payload.slice(1);
        data += payload;
      }
    }
    items.push({ data, comment });
  }
  return { items, rest };
}

/**
 * 消费单次 HTTP 响应的 SSE 流。
 * @returns {Promise<boolean>} 是否收到 done / ignored（正常结束）
 */
async function consumeStream(response, { onEvent, isStopped, controller }) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let done = false;

  try {
    while (true) {
      if (isStopped()) {
        controller.abort();
        break;
      }
      const { value, done: streamDown } = await reader.read();
      if (streamDown) break;
      if (value) {
        buffer += decoder.decode(value, { stream: true });
        const { items, rest } = parseSseBuffer(buffer);
        buffer = rest;
        for (const ev of items) {
          if (ev.comment || !ev.data) continue;
          try {
            const data = JSON.parse(ev.data);
            if (data.done || data.ignored) done = true;
            if (typeof onEvent === 'function') onEvent(data);
          } catch (e) {
            // 忽略无法解析为非 JSON 的内容
          }
          if (done) break;
        }
        if (done) break;
      }
    }
  } catch (e) {
    // 读取过程中连接被中断（网络错误）：若尚未收到 done，则向上抛出交由重连逻辑处理
    if (!done) throw e;
  }

  // 冲刷残留缓冲（理论上 SSE 以 \n\n 收尾，这里作为兜底）
  if (buffer.trim()) {
    const { items } = parseSseBuffer(buffer + '\n\n');
    for (const ev of items) {
      if (ev.comment || !ev.data) continue;
      try {
        const data = JSON.parse(ev.data);
        if (data.done || data.ignored) done = true;
        if (typeof onEvent === 'function') onEvent(data);
      } catch (e) {
        // ignore
      }
    }
  }
  return done;
}

/**
 * 发送一条对话消息并以 SSE 消费流式响应，支持异常断线指数退避自动重连。
 *
 * @param {Object} opts
 * @param {string} opts.url                聊天接口地址（已含会话 id）
 * @param {string} opts.message            用户消息文本
 * @param {number|null} [opts.serverId]    目标服务器 id（本机传 null）
 * @param {string|null} [opts.clientMsgId] 客户端消息 id；不传则自动生成并通过 onClientMsgId 回传
 * @param {string|null} [opts.token]       Bearer token；缺省读 localStorage
 * @param {AbortSignal|null} [opts.signal] 外部中断信号（如“停止”按钮）；触发后停止重连
 * @param {number} [opts.maxRetries]       异常断线后的最大重连次数（默认 8）
 * @param {(id: string) => void} [opts.onClientMsgId]  生成 client_msg_id 后回调
 * @param {(attempt: number) => void} [opts.onAttempt] 每次发起连接前回调；attempt>=1 为重连，组件可借此重置临时渲染状态
 * @param {(data: Object) => void} [opts.onEvent]      每个 SSE data 事件回调
 * @param {() => void} [opts.onDone]       正常结束（收到 done）回调
 * @param {(err: Error) => void} [opts.onFinalError]   放弃重连或不可重试错误回调
 * @returns {Promise<void>}
 */
export async function streamChat(opts) {
  const {
    url,
    message,
    serverId = null,
    clientMsgId = null,
    token = null,
    signal = null,
    maxRetries = 8,
    onClientMsgId = null,
    onAttempt = null,
    onEvent = null,
    onDone = null,
    onFinalError = null,
  } = opts || {};

  const sid = clientMsgId || genClientMsgId();
  if (typeof onClientMsgId === 'function') {
    try { onClientMsgId(sid); } catch (e) { /* ignore */ }
  }

  const authToken = token || getToken();
  let stopped = false;
  let externalAbortHandler = null;
  let finalErr = null;
  let attempt = 0;

  const cleanupExternal = () => {
    if (signal && externalAbortHandler) {
      signal.removeEventListener('abort', externalAbortHandler);
      externalAbortHandler = null;
    }
  };

  if (signal) {
    if (signal.aborted) {
      stopped = true;
    } else {
      externalAbortHandler = () => { stopped = true; };
      signal.addEventListener('abort', externalAbortHandler);
    }
  }

  try {
    while (attempt <= maxRetries) {
      if (stopped) break;

      if (typeof onAttempt === 'function') {
        try { onAttempt(attempt); } catch (e) { /* ignore */ }
      }

      // 每次尝试使用独立的 AbortController，便于及时中断当前 fetch
      const controller = new AbortController();
      const onAbort = () => { stopped = true; controller.abort(); };
      if (signal) signal.addEventListener('abort', onAbort, { once: true });

      let response;
      try {
        response = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${authToken}`,
          },
          body: JSON.stringify({
            message,
            server_id: serverId,
            client_msg_id: sid,
          }),
          signal: controller.signal,
        });
      } catch (err) {
        if (signal) signal.removeEventListener('abort', onAbort);
        if (stopped) break;
        // 网络层错误（连接中断 / 超时）：指数退避后重连
        finalErr = err;
        attempt += 1;
        if (attempt > maxRetries) break;
        await sleep(Math.min(30000, 1000 * Math.pow(2, attempt - 1)), signal);
        continue;
      }
      if (signal) signal.removeEventListener('abort', onAbort);

      if (!response.ok) {
        // HTTP 错误（4xx/5xx）不重试，直接上报
        let detail = '';
        try { detail = await response.text(); } catch (e) { /* ignore */ }
        finalErr = new Error(`HTTP ${response.status}: ${detail}`);
        break;
      }

      let gotDone = false;
      try {
        gotDone = await consumeStream(response, {
          onEvent,
          isStopped: () => stopped,
          controller,
        });
      } catch (err) {
        if (stopped) break;
        finalErr = err;
        // 读取异常（连接中断）：指数退避后重连
        attempt += 1;
        if (attempt > maxRetries) break;
        await sleep(Math.min(30000, 1000 * Math.pow(2, attempt - 1)), signal);
        continue;
      }

      if (gotDone) {
        if (typeof onDone === 'function') onDone();
        return;
      }

      // 流在未收到 done 的情况下结束（异常断连）→ 重连
      if (stopped) break;
      attempt += 1;
      if (attempt > maxRetries) break;
      await sleep(Math.min(30000, 1000 * Math.pow(2, attempt - 1)), signal);
    }
  } finally {
    cleanupExternal();
  }

  if (stopped) {
    // 用户主动中断，不算错误
    return;
  }
  if (finalErr) {
    if (typeof onFinalError === 'function') onFinalError(finalErr);
  } else {
    if (typeof onFinalError === 'function') onFinalError(new Error('对话流异常结束'));
  }
}

export default streamChat;
