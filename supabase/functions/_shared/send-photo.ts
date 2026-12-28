// Telegram normally downloads a photo from the URL we pass. When it can't ("failed to get HTTP URL
// content", seen 2026-12-28 on event NYj6), the event was live but its post was lost without a
// trace. So: on such an error, download the image here and upload the file itself.
//
// Only a clear refusal from Telegram triggers the second try. After a network error the first post
// may have gone out, and a repeat would be a duplicate.

type Fields = Record<string, string | number | boolean>
export type TelegramResult = {
  ok: boolean
  description?: string
  result?: { message_id: number; chat: { id: number } }
}

const URL_FETCH_ERROR = /HTTP URL content|web page content|HTTP URL specified|WEBPAGE_|IMAGE_PROCESS_FAILED/i
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024 // Telegram's limit for sendPhoto uploads

export async function sendPhoto(
  token: string,
  photoUrl: string,
  fields: Fields,
  fetchFn: typeof fetch = fetch,
): Promise<TelegramResult> {
  const endpoint = `https://api.telegram.org/bot${token}/sendPhoto`
  const first: TelegramResult = await (await fetchFn(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...fields, photo: photoUrl }),
  })).json()
  if (first.ok || !URL_FETCH_ERROR.test(first.description ?? '')) return first

  console.warn(`Telegram could not load ${photoUrl} (${first.description}), uploading the file`)
  let image: Blob
  try {
    const res = await fetchFn(photoUrl, { signal: AbortSignal.timeout(15000) })
    if (!res.ok) return { ok: false, description: `${first.description}; image download: HTTP ${res.status}` }
    image = await res.blob()
  } catch (error) {
    return { ok: false, description: `${first.description}; image download: ${error}` }
  }
  if (!image.type.startsWith('image/') || image.size > MAX_UPLOAD_BYTES) {
    return { ok: false, description: `${first.description}; not uploadable: ${image.type}, ${image.size} bytes` }
  }

  const form = new FormData()
  for (const [key, value] of Object.entries(fields)) form.append(key, String(value))
  form.append('photo', image, `photo.${image.type.split('/')[1] === 'jpeg' ? 'jpg' : image.type.split('/')[1]}`)
  return await (await fetchFn(endpoint, { method: 'POST', body: form })).json()
}

// Tells the admin group that an announcement is missing. Never throws: it runs on the error path.
export async function reportLostPost(
  token: string,
  adminChatId: string | undefined,
  threadId: number,
  where: string,
  event: { short_id: string; title: string },
  reason: string | undefined,
  fetchFn: typeof fetch = fetch,
): Promise<void> {
  if (!adminChatId) return
  try {
    await fetchFn(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: adminChatId,
        ...(threadId ? { message_thread_id: threadId } : {}),
        text: [
          `⚠️ Not posted in the ${where}: ${event.title}`,
          `The event itself is live: https://citreasurehunt.com/events/${event.short_id}`,
          `Telegram said: ${reason ?? 'unknown error'}`,
        ].join('\n'),
        link_preview_options: { is_disabled: true },
      }),
    })
  } catch (error) {
    console.error('Admin alert failed:', error)
  }
}
