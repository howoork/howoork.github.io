/**
 * Copies plain text through the browser clipboard API.
 * The caller is responsible for showing a localized success or error message.
 */
export async function copyTextToClipboard(text: string): Promise<void> {
  if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
    throw new Error('Копирование недоступно в этом браузере.')
  }

  await navigator.clipboard.writeText(text)
}
