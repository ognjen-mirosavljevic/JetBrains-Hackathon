const MAX_NICKNAME_LENGTH = 20

export function normalizeNickname(value: string): string {
  return Array.from(value.normalize('NFKC').replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim())
    .slice(0, MAX_NICKNAME_LENGTH)
    .join('')
}
